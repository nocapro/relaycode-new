import { useTransactionStore } from '../stores/transaction.store';
import { useNotificationStore } from '../stores/notification.store';
import { useAppStore } from '../stores/app.store';
import { useConfigStore } from '../stores/config.store';
import { useReviewStore } from '../stores/review.store';
import { LoggerService } from './logger.service';
import clipboardy from 'clipboardy';
import { getSystemPrompt } from './prompt.service';
import { parseLLMResponse } from 'relaycode-core';
import { TransactionService } from './transaction.service';
import { getErrorMessage } from '../utils/errors';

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
        LoggerService.error(`Failed to process clipboard content: ${errorMessage}`);
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Patch Error',
            message: `Failed to process patch from clipboard: ${errorMessage}`,
            duration: 5,
        });
    }
};

/**
 * Processes the clipboard content to find and apply a relaycode patch.
 */
const processClipboardContent = async () => {
    LoggerService.info('Manual paste detected. Processing clipboard content...');

    try {
        const clipboardContent = await clipboardy.read();
        const parsedResponse = parseLLMResponse(clipboardContent);

        if (!parsedResponse) {
            LoggerService.debug('No valid patch detected in clipboard content.');
            useNotificationStore.getState().actions.show({
                type: 'info',
                title: 'Clipboard Ignored',
                message: 'Pasted content was not a valid patch.',
                duration: 3,
            });
            return;
        }

        if (parsedResponse.operations.length === 0) {
            LoggerService.warn('Parsed response has no operations to process.');
            useNotificationStore.getState().actions.show({
                type: 'warning',
                title: 'Empty Patch',
                message: 'The patch has no file operations to apply.',
                duration: 3,
            });
            return;
        }

        LoggerService.debug('Valid patch detected in clipboard. Checking for duplicates.');

        // Check if transaction with this UUID already exists
        const existingTransactions = useTransactionStore.getState().transactions;
        const existingTransaction = existingTransactions.find(tx => tx.id === parsedResponse.control.uuid);

        if (existingTransaction) {
            LoggerService.info(`Duplicate transaction detected: ${parsedResponse.control.uuid}`);
            useNotificationStore.getState().actions.show({
                type: 'warning',
                title: 'Duplicate Transaction',
                message: `This transaction already exists (${existingTransaction.id.substring(0, 8)}...). Opening existing transaction.`,
                duration: 4,
            });

            // Open the existing transaction instead of creating a new one
            useReviewStore.getState().actions.load(existingTransaction.id);
            useAppStore.getState().actions.showReviewScreen();
            return;
        }

        const newTransaction = await TransactionService.createTransactionFromParsedResponse(parsedResponse);

        // Add to store so it exists for the review process
        useTransactionStore.getState().actions.addTransaction(newTransaction);

        // Immediately start the review process, which shows the processing screen
        LoggerService.debug(`Starting apply process for new transaction ${newTransaction.id}`);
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

export const ClipboardService = {
    processClipboardContent,
    copySystemPrompt,
};