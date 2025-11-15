import { useMemo } from 'react';
import { useInput, type Key } from 'ink';
import { useHistoryStore } from '../stores/history.store';
import { useAppStore } from '../stores/app.store';
import { useNotificationStore } from '../stores/notification.store';
import { useTransactionStore } from '../stores/transaction.store';
import { useDetailStore } from '../stores/detail.store';
import { useCopyStore } from '../stores/copy.store';
import type { TransactionStatus } from '../types/domain.types';
import { EditorService } from '../services/editor.service';
import { TransactionService } from '../services/transaction.service';
import { PersistenceService } from '../services/persistence.service';
import { getVisibleItemPaths } from '../stores/navigation.utils';
import { HISTORY_VIEW_MODES, HISTORY_ITEM_PATH_SEGMENTS } from '../constants/history.constants';
import { UI_CONFIG } from '../config/ui.config';
import { useViewport } from './useViewport';
import { formatUserError } from '../utils/errors';

export const useTransactionHistoryScreen = () => {
    const store = useHistoryStore();
    const { mode, selectedItemPath, expandedIds, filterQuery, selectedForAction, loadingPaths, actions, skipReverts } = store;
    const { showTransactionDetailScreen } = useAppStore(s => s.actions);
    const transactions = useTransactionStore(s => s.transactions);

    const visibleItemPaths = useMemo(
        () => getVisibleItemPaths(transactions, expandedIds, skipReverts),
        [transactions, expandedIds, skipReverts],
    );
    const selectedIndex = visibleItemPaths.indexOf(selectedItemPath);

    const { viewOffset, viewportHeight } = useViewport({
        selectedIndex,
        itemCount: visibleItemPaths.length,
        layoutConfig: UI_CONFIG.layout.history,
    });

    const openCopyMode = () => {
        const transactionsToCopy = transactions.filter(tx => selectedForAction.has(tx.id));

        if (transactionsToCopy.length === 0) return;
        useCopyStore.getState().actions.openForHistory(transactionsToCopy);
    };

    const toggleSkipReverts = () => {
        actions.toggleSkipReverts();
    };

    const handleFilterInput = (_input: string, key: Key): void => {
        if (key.escape) actions.setMode(HISTORY_VIEW_MODES.LIST);
        if (key.return) actions.applyFilter();
    };

    const handleBulkActionsInput = (input: string, key: Key): void => {
        if (key.escape) { //
            actions.setMode(HISTORY_VIEW_MODES.LIST);
            return;
        }

        const selectedTransactionIds = Array.from(selectedForAction);
        if (selectedTransactionIds.length === 0) return;

        if (input === '1') {
            // Revert Selected Transactions
            handleRevertSelected(selectedTransactionIds);
            actions.setMode(HISTORY_VIEW_MODES.LIST);
        } else if (input === '2') {
            // Mark as 'Git Committed'
            handleMarkAsGitCommitted(selectedTransactionIds);
            actions.setMode(HISTORY_VIEW_MODES.LIST);
        } else if (input === '3') {
            // Delete Selected Transactions
            handleDeleteSelected(selectedTransactionIds);
            actions.setMode(HISTORY_VIEW_MODES.LIST);
        }
    };

    const handleRevertSelected = async (transactionIds: string[]) => {
        const { show } = useNotificationStore.getState().actions;

        let successCount = 0;
        let failureCount = 0;
        const errors: string[] = [];
        const successes: string[] = [];

        for (const txId of transactionIds) {
            try {
                const result = await TransactionService.revertTransaction(txId);
                if (result.success) {
                    successCount++;
                    successes.push(`Transaction ${txId.substring(0, 8)} reverted successfully`);
                } else {
                    failureCount++;
                    errors.push(`Transaction ${txId.substring(0, 8)}: ${formatUserError(result.error)}`);
                }
            } catch (error) {
                failureCount++;
                errors.push(`Transaction ${txId.substring(0, 8)}: ${formatUserError(error)}`);
            }
        }

        // Show summary notification
        if (successCount > 0) {
            const message = successes.join('\n');
            show({
                type: 'success',
                title: 'Bulk Revert Complete',
                message: `${successCount} transaction(s) reverted successfully${failureCount > 0 ? ` (${failureCount} failed)` : ''}.\n\n${message}`,
                duration: Math.min(10, 3 + successCount * 0.5), // Show longer for more successes
            });
        }

        if (failureCount > 0) {
            show({
                type: 'error',
                title: 'Bulk Revert Failures',
                message: `${failureCount} transaction(s) failed to revert:\n\n${errors.join('\n')}`,
                duration: Math.min(15, 5 + failureCount * 1), // Show longer for more errors
            });
        }

        // Clear selections and refresh data
        actions.toggleSelection(); // This will clear selection if something is selected
        useTransactionStore.getState().actions.loadTransactions();
    };

    const handleMarkAsGitCommitted = async (transactionIds: string[]) => {
        const { show } = useNotificationStore.getState().actions;

        let successCount = 0;
        let failureCount = 0;
        const errors: string[] = [];
        const successes: string[] = [];

        for (const txId of transactionIds) {
            try {
                await PersistenceService.updateStateFileStatus(txId, 'COMMITTED');
                successCount++;
                successes.push(`Transaction ${txId.substring(0, 8)} marked as committed`);
            } catch (error) {
                failureCount++;
                errors.push(`Transaction ${txId.substring(0, 8)}: ${formatUserError(error)}`);
            }
        }

        // Show summary notification
        if (successCount > 0) {
            const message = successes.join('\n');
            show({
                type: 'success',
                title: 'Mark as Committed',
                message: `${successCount} transaction(s) marked as committed successfully${failureCount > 0 ? ` (${failureCount} failed)` : ''}.\n\n${message}`,
                duration: Math.min(8, 2 + successCount * 0.3),
            });
        }

        if (failureCount > 0) {
            show({
                type: 'error',
                title: 'Mark as Committed Failures',
                message: `${failureCount} transaction(s) failed to mark as committed:\n\n${errors.join('\n')}`,
                duration: Math.min(12, 4 + failureCount * 0.8),
            });
        }

        // Clear selections and refresh data
        actions.toggleSelection(); // This will clear selection if something is selected
        useTransactionStore.getState().actions.loadTransactions();
    };

    const handleDeleteSelected = async (transactionIds: string[]) => {
        const { show } = useNotificationStore.getState().actions;

        // Show confirmation dialog for destructive action
        const confirmed = await new Promise<boolean>((resolve) => {
            // This would typically show a confirmation dialog
            // For now, we'll assume confirmation for testing
            resolve(true);
        });

        if (!confirmed) {
            show({
                type: 'info',
                title: 'Delete Cancelled',
                message: 'Delete operation was cancelled by the user.',
                duration: 3,
            });
            return;
        }

        let successCount = 0;
        let failureCount = 0;
        const errors: string[] = [];
        const successes: string[] = [];

        for (const txId of transactionIds) {
            try {
                await PersistenceService.deletePendingState(txId);
                successCount++;
                successes.push(`Transaction ${txId.substring(0, 8)} deleted`);
            } catch (error) {
                failureCount++;
                errors.push(`Transaction ${txId.substring(0, 8)}: ${formatUserError(error)}`);
            }
        }

        // Show summary notification
        if (successCount > 0) {
            const message = successes.join('\n');
            show({
                type: 'success',
                title: 'Delete Complete',
                message: `${successCount} transaction(s) deleted successfully${failureCount > 0 ? ` (${failureCount} failed)` : ''}.\n\n${message}`,
                duration: Math.min(8, 2 + successCount * 0.3),
            });
        }

        if (failureCount > 0) {
            show({
                type: 'error',
                title: 'Delete Failures',
                message: `${failureCount} transaction(s) failed to delete:\n\n${errors.join('\n')}`,
                duration: Math.min(12, 4 + failureCount * 0.8),
            });
        }

        // Clear selections and refresh data
        actions.toggleSelection(); // This will clear selection if something is selected
        useTransactionStore.getState().actions.loadTransactions();
    };

    const handleListInput = (input: string, key: Key): void => {
        if (key.upArrow) actions.navigateUp();
        if (key.downArrow) actions.navigateDown();
        if (key.rightArrow) actions.expandOrDrillDown();
        if (key.leftArrow) actions.collapseOrBubbleUp();
        if (key.pageUp) actions.navigatePageUp(viewportHeight);
        if (key.pageDown) actions.navigatePageDown(viewportHeight);
        if (input === ' ') actions.toggleSelection();
        if (key.return) {
            const txId = selectedItemPath.split('/')[0];
            if (txId && !selectedItemPath.includes('/')) { //
                useDetailStore.getState().actions.load(txId);
                showTransactionDetailScreen();
            }
        }
        if (input.toLowerCase() === 'o') {
            const txId = selectedItemPath.split('/')[0];
            const tx = transactions.find(t => t.id === txId);
            if (!tx) return;

            if (selectedItemPath.includes(HISTORY_ITEM_PATH_SEGMENTS.FILE)) {
                const fileId = selectedItemPath.split('/')[2];
                const file = tx.files?.find(f => f.id === fileId);
                if (file) EditorService.openFileInEditor(file.path);
            } else {
                const yamlPath = EditorService.getTransactionYamlPath(tx.hash);
                EditorService.openFileInEditor(yamlPath);
            }
        }

        if (input.toLowerCase() === 'f') actions.setMode(HISTORY_VIEW_MODES.FILTER);
        if (input.toLowerCase() === 'c' && selectedForAction.size > 0) openCopyMode();
        if (input.toLowerCase() === 'b' && selectedForAction.size > 0) actions.setMode(HISTORY_VIEW_MODES.BULK_ACTIONS);
    };

    useInput((input: string, key: Key) => { //
        if (mode === HISTORY_VIEW_MODES.FILTER) {
            handleFilterInput(input, key);
            return;
        }
        if (mode === HISTORY_VIEW_MODES.BULK_ACTIONS) {
            handleBulkActionsInput(input, key);
            return;
        }
        handleListInput(input, key);
    });

    const itemsInView = visibleItemPaths.slice(viewOffset, viewOffset + viewportHeight);
    const txIdsInView = useMemo(() => new Set(itemsInView.map(p => p.split('/')[0])), [itemsInView]);
    const transactionsInView = useMemo(
        () => transactions.filter(tx => txIdsInView.has(tx.id)),
        [transactions, txIdsInView],
    );
    const pathsInViewSet = useMemo(() => new Set(itemsInView), [itemsInView]);

    const filterStatusText = filterQuery ? filterQuery : '(none)';
    const startItem = Math.min(viewOffset + 1, visibleItemPaths.length);
    const endItem = Math.min(viewOffset + itemsInView.length, visibleItemPaths.length);
    const showingStatusText = `Showing ${startItem}-${endItem} of ${visibleItemPaths.length} items`;
    
    const hasSelection = selectedForAction.size > 0;

    const statsStatus = useMemo(() => {
        const stats = transactions.reduce((acc, tx) => {
            acc[tx.status] = (acc[tx.status] || 0) + 1;
            return acc;
        }, {} as Record<TransactionStatus, number>);

        const parts = [];
        if (stats.COMMITTED) parts.push(`${stats.COMMITTED} Cmt`);
        if (stats.HANDOFF) parts.push(`${stats.HANDOFF} H/O`);
        if (stats.REVERTED) parts.push(`${stats.REVERTED} Rev`);
        if (stats.APPLIED) parts.push(`${stats.APPLIED} App`);
        if (stats.PENDING) parts.push(`${stats.PENDING} Pend`);
        if (stats.FAILED) parts.push(`${stats.FAILED} Fail`);

        // Add revert filter status
        if (skipReverts) {
            parts.push('Skip Rev');
        }

        return parts.length > 0 ? `Stats: ${parts.join(', ')}` : '';
    }, [transactions, skipReverts]);

    return {
        mode,
        filterQuery,
        selectedForAction,
        selectedItemPath,
        expandedIds,
        actions,
        transactions,
        viewOffset,
        itemsInView,
        loadingPaths,
        transactionsInView,
        pathsInViewSet,
        filterStatus: filterStatusText,
        showingStatus: showingStatusText,
        statsStatus,
        hasSelection,
        visibleItemPaths,
        toggleSkipReverts,
    };
};