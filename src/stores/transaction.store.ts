import { create } from 'zustand';
import { TransactionService } from '../services/transaction.service';
import { PersistenceService } from '../services/persistence.service';
import { useReviewStore } from './review.store';
import { useViewStore } from './view.store';
import { useDashboardStore } from './dashboard.store';
import type { Transaction, TransactionStatus } from '../types/domain.types';

export type { Transaction };

interface TransactionState {
    transactions: Transaction[];
    actions: {
        loadTransactions: () => Promise<void>;
        enrichRecentTransactions: () => Promise<void>;
        updateTransactionStatus: (id: string, status: TransactionStatus) => void;
        updateTransaction: (id: string, updates: Partial<Transaction>) => void;
        addTransaction: (transaction: Transaction) => void;
        clearTransactions: () => void;
    };
}

export const useTransactionStore = create<TransactionState>((set) => ({
    transactions: [],
    actions: {
        loadTransactions: async () => {
            const transactions = await TransactionService.getAllTransactions();
            set({ transactions });

            // Process any pending transactions that haven't been applied yet
            const pendingTransactions = transactions.filter(tx => tx.status === 'PENDING');
            for (const tx of pendingTransactions) {
                const hasBeenProcessed = await PersistenceService.hasBeenProcessed(tx.id);
                if (!hasBeenProcessed) {
                    console.log(`Auto-processing unprocessed pending transaction: ${tx.id}`);
                    // Load and start processing in the background
                    useReviewStore.getState().actions.load(tx.id);
                    useReviewStore.getState().actions.startProcessing(tx.id);
                }
            }

            // Enrich recent transactions in background for better dashboard display
            TransactionService.enrichRecentTransactions(transactions).then(enriched => {
                set(state => ({
                    transactions: state.transactions.length === enriched.length ? enriched : state.transactions,
                }));
            }).catch(() => {
                // Silently fail enrichment - startup was successful with placeholders
            });
        },
        enrichRecentTransactions: async () => {
            const currentState = useTransactionStore.getState();
            TransactionService.enrichRecentTransactions(currentState.transactions).then(enriched => {
                set({ transactions: enriched });
            }).catch(() => {
                // Silently fail enrichment
            });
        },
        updateTransactionStatus: (id, status) => {
            set(state => ({
                transactions: state.transactions.map(tx =>
                    tx.id === id ? { ...tx, status, timestamp: Date.now() } : tx,
                ),
            }));
        },
        updateTransaction: (id, updates) => {
            set(state => ({
                transactions: state.transactions.map(tx =>
                    tx.id === id ? { ...tx, ...updates } : tx,
                ),
            }));
        },
        addTransaction: (transaction) => {
            set(state => ({
                transactions: [transaction, ...state.transactions],
            }));
            useDashboardStore.getState().actions.setSelectedIndex(0);
        },
        clearTransactions: () => set({ transactions: [] }),
    },
}));

// --- Selectors ---

/** Selects transactions by their status. */
export const selectTransactionsByStatus = (status: TransactionStatus) => (state: TransactionState) =>
    state.transactions.filter(tx => tx.status === status);

/** Selects the transaction currently targeted by the view store. */
export const selectSelectedTransaction = (state: TransactionState): Transaction | undefined => {
    const { selectedTransactionId } = useViewStore.getState();
    return state.transactions.find(t => t.id === selectedTransactionId);
};
