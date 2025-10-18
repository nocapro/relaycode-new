import { useTransactionStore, selectTransactionsByStatus } from '../stores/transaction.store';
import { LoggerService } from './logger.service';
import { PersistenceService } from './persistence.service';

const approveAll = async () => {
    LoggerService.info('Starting bulk approval process...');
    const pendingTransactions = selectTransactionsByStatus('PENDING')(useTransactionStore.getState());

    if (pendingTransactions.length === 0) {
        LoggerService.info('No pending transactions to approve.');
        return;
    }

    const { updateTransaction } = useTransactionStore.getState().actions;

    LoggerService.debug(`Found ${pendingTransactions.length} pending transactions to approve.`);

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
        } catch (error) {
            const errorMessage = error instanceof Error ? error.message : String(error);
            LoggerService.error(`Failed to approve transaction ${tx.id}: ${errorMessage}`);
            updateTransaction(tx.id, { status: 'FAILED', error: errorMessage });
        }
    }

    LoggerService.info(`Bulk approval complete. ${pendingTransactions.length} transactions processed.`);
};

export const DashboardService = {
    approveAll,
};