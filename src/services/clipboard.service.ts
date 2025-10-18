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

let watcherInterval: NodeJS.Timeout | null = null;
let lastContent = '';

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
        LoggerService.info('Clipboard watcher stopped.');
    }
};

const startWatcher = () => {
    if (watcherInterval) {
        return; // Already running
    }
    const { config } = useConfigStore.getState();
    const pollInterval = config?.watcher.clipboardPollInterval ?? 2000;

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

    // check immediately, then start interval
    checkClipboard().catch(() => { /* ignore */ });
    watcherInterval = setInterval(checkClipboard, pollInterval);
    LoggerService.info(`Clipboard watcher started (polling every ${pollInterval}ms).`);
};


export const ClipboardService = {
    processClipboardContent,
    processCurrentClipboard,
    copySystemPrompt,
    startWatcher,
    stopWatcher,
};