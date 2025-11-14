import { useTransactionStore, selectTransactionsByStatus } from '../stores/transaction.store';
import { useConfigStore } from '../stores/config.store';
import { useNotificationStore } from '../stores/notification.store';
import { LoggerService } from './logger.service';
import { PersistenceService } from './persistence.service';
import { CommitService } from './commit.service';
import { GitService } from './git.service';
import { GitError, formatUserError, getGitErrorMessage } from '../utils/errors';

const approveAll = async () => {
    LoggerService.info('Starting bulk approval process...');
    const pendingTransactions = selectTransactionsByStatus('PENDING')(useTransactionStore.getState());

    if (pendingTransactions.length === 0) {
        LoggerService.info('No pending transactions to approve.');
        return;
    }

    const { updateTransaction } = useTransactionStore.getState().actions;
    const config = useConfigStore.getState().config;
    const autoCommitEnabled = config?.git?.autoCommit;

    LoggerService.debug(`Found ${pendingTransactions.length} pending transactions to approve. Auto-commit: ${autoCommitEnabled}`);

    // Set all to IN-PROGRESS for responsive UI
    pendingTransactions.forEach(tx => {
        updateTransaction(tx.id, { status: 'IN-PROGRESS' });
    });

    // Process each transaction
    for (const tx of pendingTransactions) {
        try {
            await PersistenceService.commitState(tx.id);
            updateTransaction(tx.id, { status: 'APPLIED', timestamp: Date.now() });
            LoggerService.info(`Transaction ${tx.hash} approved and committed.`);

            // Auto-commit individual transaction if enabled
            if (autoCommitEnabled) {
                try {
                    const gitValidation = await GitService.validateGitRepository();
                    if (!gitValidation.isValid) {
                        LoggerService.warn(`Auto-commit skipped for transaction ${tx.hash}: Git repository validation failed. Issues: ${gitValidation.issues.join(', ')}`);
                    } else {
                        LoggerService.info(`Auto-committing transaction ${tx.hash}...`);
                        await CommitService.commit([tx]);
                        LoggerService.info(`Transaction ${tx.hash} auto-committed successfully.`);
                    }
                } catch (error) {
                    LoggerService.error(`Auto-commit failed for transaction ${tx.hash}: ${formatUserError(error)}`);
                    // Don't fail the approval, just log the commit failure
                    // Use enhanced Git error handling if it's a GitError
                    if (error instanceof GitError) {
                      const gitErrorInfo = getGitErrorMessage(error);
                      useNotificationStore.getState().actions.show({
                        type: gitErrorInfo.type,
                        title: gitErrorInfo.title,
                        message: `Auto-commit failed for transaction ${tx.hash}: ${gitErrorInfo.message}`,
                      });
                    } else {
                      useNotificationStore.getState().actions.show({
                        type: 'warning',
                        title: 'Auto-commit Failed',
                        message: `Auto-commit failed for transaction ${tx.hash}: ${formatUserError(error)}`,
                      });
                    }
                }
            }
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            LoggerService.error(`Failed to approve transaction ${tx.id}: ${errorMessage}`);
            updateTransaction(tx.id, { status: 'FAILED', error: errorMessage });
        }
    }

    // If auto-commit is enabled and we have applied transactions, try to commit all at once
    if (autoCommitEnabled && pendingTransactions.length > 0) {
        try {
            const gitValidation = await GitService.validateGitRepository();
            if (!gitValidation.isValid) {
                LoggerService.warn(`Bulk auto-commit skipped: Git repository validation failed. Issues: ${gitValidation.issues.join(', ')}`);
            } else {
                const appliedTransactions = selectTransactionsByStatus('APPLIED')(useTransactionStore.getState())
                    .filter(tx => pendingTransactions.some(pending => pending.id === tx.id));

                if (appliedTransactions.length > 0) {
                    LoggerService.info(`Bulk auto-committing ${appliedTransactions.length} transactions...`);
                    await CommitService.commit(appliedTransactions);
                    LoggerService.info('Bulk auto-commit successful.');
                    useNotificationStore.getState().actions.show({
                        type: 'success',
                        title: 'Auto-commit Successful',
                        message: `Successfully auto-committed ${appliedTransactions.length} transactions.`,
                    });
                }
            }
        } catch (error) {
            LoggerService.error(`Bulk auto-commit failed: ${formatUserError(error)}`);
            // Use enhanced Git error handling if it's a GitError
            if (error instanceof GitError) {
              const gitErrorInfo = getGitErrorMessage(error);
              useNotificationStore.getState().actions.show({
                type: gitErrorInfo.type,
                title: gitErrorInfo.title,
                message: `Bulk auto-commit failed: ${gitErrorInfo.message}`,
              });
            } else {
              useNotificationStore.getState().actions.show({
                type: 'error',
                title: 'Auto-commit Failed',
                message: `Bulk auto-commit failed: ${formatUserError(error)}`,
              });
            }
        }
    }

    LoggerService.info(`Bulk approval complete. ${pendingTransactions.length} transactions processed.`);
};

export const DashboardService = {
    approveAll,
};