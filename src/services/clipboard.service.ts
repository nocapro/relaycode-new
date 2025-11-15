import { useTransactionStore } from '../stores/transaction.store';
import { useNotificationStore } from '../stores/notification.store';
import { useConfigStore } from '../stores/config.store';
import { useReviewStore } from '../stores/review.store';
import { LoggerService } from './logger.service';
import clipboardy from 'clipboardy';
import { getSystemPrompt } from './prompt.service';
import { parseLLMResponse } from 'relaycode-core';
import { TransactionService } from './transaction.service';
import { getErrorMessage } from '../utils/errors';

let watcherInterval: ReturnType<typeof setInterval> | null = null;
let lastContent = '';
let isWatcherActive = false;

const copySystemPrompt = async (projectId?: string | null) => {
    try {
        const { config } = useConfigStore.getState();
        if (!config) throw new Error('Configuration not loaded. Cannot generate system prompt.');

        const id = projectId || config.projectId;
        if (!id) throw new Error('Project ID not available to generate system prompt.');
        const prompt = getSystemPrompt(id, config);
        await clipboardy.write(prompt);
        LoggerService.info('System prompt copied to clipboard.');
        useNotificationStore.getState().actions.show({
            type: 'success',
            title: 'Clipboard Updated',
            message: 'System prompt has been copied to your clipboard.',
            duration: 2,
        });
    } catch (error) {
        const errorMessage = getErrorMessage(error);
        LoggerService.error(`Failed to copy system prompt: ${errorMessage}`);
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Clipboard Error',
            message: `Failed to copy system prompt: ${errorMessage}`,
            duration: 5,
        });
    }
};

const processCurrentClipboard = async () => {
    try {
        const content = await clipboardy.read();
        if (content && content.trim() !== '') {
            // User might want to re-process same content, so we don't check lastContent.
            await processClipboardContent(content);
        } else {
            LoggerService.debug('Manual clipboard processing triggered, but clipboard is empty.');
            useNotificationStore.getState().actions.show({
                type: 'info',
                title: 'Clipboard Empty',
                message: 'No content found in clipboard.',
                duration: 2,
            });
        }
    } catch (error) {
        const errorMessage = getErrorMessage(error);
        LoggerService.error(`Failed to read from clipboard on manual trigger: ${errorMessage}`);
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Clipboard Error',
            message: `Failed to read from clipboard: ${errorMessage}`,
            duration: 5,
        });
    }
};

/**
 * Processes clipboard content to find and apply a relaycode patch.
 * This is designed to be called by the watcher.
 */
const processClipboardContent = async (clipboardContent: string) => {
    LoggerService.debug('Processing clipboard content...');

    try {
        const parsedResponse = parseLLMResponse(clipboardContent);

        if (!parsedResponse) {
            LoggerService.debug('Clipboard content is not a valid relaycode patch. Ignoring.');
            return;
        }

        const { config } = useConfigStore.getState();
        if (config && parsedResponse.control.projectId !== config.projectId) {
            LoggerService.debug(`Ignoring patch for different project (expected '${config.projectId}', got '${parsedResponse.control.projectId}').`);
            return;
        }

        const { transactions } = useTransactionStore.getState();
        const existing = transactions.find(tx => tx.id === parsedResponse.control.uuid);
        if (existing) {
            LoggerService.debug(`Ignoring duplicate transaction: ${parsedResponse.control.uuid}`);
            return;
        }

        if (parsedResponse.operations.length === 0) {
            LoggerService.warn('Parsed response has no operations to process. Ignoring.');
            useNotificationStore.getState().actions.show({
                type: 'warning',
                title: 'Empty Patch',
                message: 'The patch has no file operations to apply.',
                duration: 3,
            });
            return;
        }

        LoggerService.info(`New patch detected: ${parsedResponse.control.uuid}`);
        useNotificationStore.getState().actions.show({
            type: 'info',
            title: 'New Patch Detected',
            message: 'A new patch from clipboard is being processed.',
            duration: 2,
        });

        const newTransaction = await TransactionService.createTransactionFromParsedResponse(parsedResponse);

        useTransactionStore.getState().actions.addTransaction(newTransaction);
        useReviewStore.getState().actions.startProcessing(newTransaction.id);

    } catch (error) {
        const errorMessage = getErrorMessage(error);
        LoggerService.error(`Failed to process clipboard content: ${errorMessage}`);
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Patch Error',
            message: `Failed to process patch from clipboard: ${errorMessage}`,
            duration: 5,
        });
    }
};

const stopWatcher = () => {
    if (watcherInterval) {
        clearInterval(watcherInterval);
        watcherInterval = null;
        isWatcherActive = false;
        lastContent = ''; // Reset content tracking
        LoggerService.info('Clipboard watcher stopped.');
    }
};

const startWatcher = () => {
    if (watcherInterval) {
        return; // Already running
    }

    const { config } = useConfigStore.getState();
    if (!config) {
        LoggerService.warn('Cannot start clipboard watcher: configuration not loaded.');
        return;
    }

    // Test clipboard access before starting
    testClipboardAccess().then(hasAccess => {
        if (!hasAccess) {
            // testClipboardAccess already shows the detailed notification with instructions
            LoggerService.error('Cannot start clipboard watcher: clipboard access denied or unavailable.');
            return;
        }

        const pollInterval = config?.watcher?.clipboardPollInterval ?? 2000;

        const checkClipboard = async () => {
            try {
                const content = await clipboardy.read();
                if (content && content.trim() !== '' && content !== lastContent) {
                    lastContent = content;
                    await processClipboardContent(content);
                }
            } catch (error) {
                // This can be noisy if another app has clipboard locked.
                // We'll log it as a debug message to avoid spamming the user.
                LoggerService.debug(`Could not read from clipboard: ${getErrorMessage(error)}`);
            }
        };

        try {
            // Check immediately, then start interval
            checkClipboard().catch(() => { /* ignore */ });
            watcherInterval = setInterval(checkClipboard, pollInterval);
            isWatcherActive = true;
            LoggerService.info(`Clipboard watcher started (polling every ${pollInterval}ms).`);
        } catch (error) {
            LoggerService.error(`Failed to start clipboard watcher: ${getErrorMessage(error)}`);
        }
    }).catch(error => {
        LoggerService.error(`Failed to test clipboard access: ${getErrorMessage(error)}`);
    });
};

const testClipboardAccess = async (): Promise<boolean> => {
    try {
        await clipboardy.read();
        return true;
    } catch (error) {
        const errorMessage = getErrorMessage(error);
        LoggerService.error(`Clipboard access test failed: ${errorMessage}`);

        // Provide platform-specific installation instructions
        let installCommand = '';
        let platformInstructions = '';

        if (process.platform === 'linux') {
            // Check if we can detect the package manager
            try {
                const { execSync } = require('child_process');
                try {
                    execSync('which apt', { stdio: 'ignore' });
                    installCommand = 'sudo apt install xsel';
                    platformInstructions = 'On Debian/Ubuntu systems:';
                } catch {
                    try {
                        execSync('which yum', { stdio: 'ignore' });
                        installCommand = 'sudo yum install xsel';
                        platformInstructions = 'On RHEL/CentOS systems:';
                    } catch {
                        try {
                            execSync('which dnf', { stdio: 'ignore' });
                            installCommand = 'sudo dnf install xsel';
                            platformInstructions = 'On Fedora systems:';
                        } catch {
                            try {
                                execSync('which pacman', { stdio: 'ignore' });
                                installCommand = 'sudo pacman -S xsel';
                                platformInstructions = 'On Arch Linux systems:';
                            } catch {
                                installCommand = 'sudo apt install xsel';
                                platformInstructions = 'Try installing xsel with your package manager:';
                            }
                        }
                    }
                }
            } catch {
                installCommand = 'sudo apt install xsel';
                platformInstructions = 'On Linux systems:';
            }
        } else if (process.platform === 'win32') {
            platformInstructions = 'On Windows systems:';
            installCommand = 'Install Windows Terminal or ensure clipboard access is not blocked by security software';
        } else if (process.platform === 'darwin') {
            platformInstructions = 'On macOS systems:';
            installCommand = 'The clipboard should work automatically. Check if any security software is blocking clipboard access.';
        }

        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Clipboard Setup Required',
            message: `Clipboard access requires additional setup.\n\n${platformInstructions}\n${installCommand}\n\nAfter installation, restart the application.`,
            duration: 10, // Longer duration for setup instructions
        });

        return false;
    }
};

export const ClipboardService = {
    processClipboardContent,
    processCurrentClipboard,
    copySystemPrompt,
    startWatcher,
    stopWatcher,
    isWatcherActive: () => isWatcherActive,
    testClipboardAccess,
};