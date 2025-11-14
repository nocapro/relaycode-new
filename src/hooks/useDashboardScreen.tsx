import { useState, useEffect, useRef, useMemo } from 'react';
import { useInput } from 'ink';
import { useDashboardStore } from '../stores/dashboard.store';
import { useAppStore } from '../stores/app.store';
import { useCommitStore } from '../stores/commit.store';
import { useTransactionStore } from '../stores/transaction.store';
import { useReviewStore } from '../stores/review.store';
import { useDetailStore } from '../stores/detail.store';
import { useHistoryStore } from '../stores/history.store';
import type { LayoutConfig } from './useLayout';
import { DASHBOARD_STATUS } from '../constants/dashboard.constants';
import { useViewport } from './useViewport';
import { useListNavigator } from './useListNavigator';
import path from 'node:path';

export const useDashboardScreen = ({ layoutConfig }: { layoutConfig: LayoutConfig }) => {
    const {
        status,
        selectedTransactionIndex,
        expandedTransactionId,
    } = useDashboardStore();
    const allTransactions = useTransactionStore(s => s.transactions);

    // Filter transactions to show only those from the last 15 minutes
    const transactions = useMemo(() => {
        const fifteenMinutesAgo = Date.now() - (15 * 60 * 1000);
        return allTransactions.filter(tx => tx.timestamp > fifteenMinutesAgo);
    }, [allTransactions]);
    const [newTransactionIds, setNewTransactionIds] = useState(new Set<string>());
    const prevTransactionIds = useRef(new Set(transactions.map(t => t.id)));

    const pendingTransactions = useMemo(() =>
        transactions.filter(tx => tx.status === 'PENDING'), [transactions]);
    const appliedTransactions = useMemo(() =>
        transactions.filter(tx => tx.status === 'APPLIED'), [transactions]);

    const { viewOffset, viewportHeight } = useViewport({
        selectedIndex: selectedTransactionIndex,
        itemCount: transactions.length,
        layoutConfig,
    });

    useEffect(() => {
        const currentIds = new Set(transactions.map(t => t.id));
        const newIds = new Set<string>();

        for (const id of currentIds) {
            if (!prevTransactionIds.current.has(id)) {
                newIds.add(id);
            }
        }

        if (newIds.size > 0) {
            setNewTransactionIds(current => new Set([...current, ...newIds]));
            newIds.forEach(id => {
                setTimeout(() => {
                    setNewTransactionIds(current => {
                        const next = new Set(current);
                        next.delete(id);
                        return next;
                    });
                }, 1000);
            });
        }

        prevTransactionIds.current = currentIds;
    }, [transactions]);

    const {
        startApproveAll,
        confirmAction,
        cancelAction,
        toggleExpand,
    } = useDashboardStore(s => s.actions);
    const appActions = useAppStore(s => s.actions);
    const commitActions = useCommitStore(s => s.actions);

    const pendingApprovals = pendingTransactions.length;
    const pendingCommits = appliedTransactions.length;

    const isModal = status === DASHBOARD_STATUS.CONFIRM_APPROVE;
    const isProcessing = status === DASHBOARD_STATUS.APPROVING;

    const viewDetails = () => {
        const selectedTx = transactions[selectedTransactionIndex];
        if (!selectedTx) return;

        if (selectedTx.status === 'PENDING') {
            useReviewStore.getState().actions.load(selectedTx.id);
            appActions.showReviewScreen();
        } else {
            useDetailStore.getState().actions.load(selectedTx.id);
            appActions.showTransactionDetailScreen();
        }
    };

    useInput((_input, key) => {
        if (key.return) confirmAction();
        if (key.escape) cancelAction();
    }, { isActive: isModal });

    useListNavigator({
        itemCount: transactions.length,
        viewportHeight,
        selectedIndex: selectedTransactionIndex,
        onIndexChange: (index) => {
            useDashboardStore.getState().actions.setSelectedIndex(index);
            useDashboardStore.getState().actions.setExpandedTransactionId(null);
        },
        isActive: !isModal && !isProcessing,
        onKey: (input, key) => {
            if (key.leftArrow) {
                if (expandedTransactionId) toggleExpand();
                return;
            }
            if (key.rightArrow) {
                if (transactions[selectedTransactionIndex]) {
                    if (!expandedTransactionId) toggleExpand();
                    else viewDetails();
                }
                return;
            }
            if (key.return) viewDetails();
            if (input.toLowerCase() === 'a' && pendingApprovals > 0) startApproveAll();
            if (input.toLowerCase() === 'c' && pendingCommits > 0) {
                commitActions.prepareCommitScreen();
                appActions.showGitCommitScreen();
            }
            if (input.toLowerCase() === 'l') {
                useHistoryStore.getState().actions.load();
                appActions.showTransactionHistoryScreen();
            }
        },
    });

    const transactionsToConfirm = status === DASHBOARD_STATUS.CONFIRM_APPROVE ? pendingTransactions : [];

    const contextInfo = useMemo(() => {
        const getShortCwd = (): string => {
            const cwd = process.cwd();
            const parentDir = path.basename(path.dirname(cwd));
            const currentDir = path.basename(cwd);
            return `.../${parentDir}/${currentDir}`;
        };

        const shortCwd = getShortCwd();

        // Enhanced Git information display
        let gitInfo = '';
        try {
            const fs = require('fs');
            const path = require('path');
            const gitDir = path.join(process.cwd(), '.git');

            if (fs.existsSync(gitDir)) {
                // Synchronous Git status check for performance
                const { execSync } = require('child_process');

                try {
                    // Get current branch
                    const branch = execSync('git rev-parse --abbrev-ref HEAD', {
                        encoding: 'utf8',
                        stdio: 'pipe'
                    }).trim();

                    // Get repository status
                    const status = execSync('git status --porcelain', {
                        encoding: 'utf8',
                        stdio: 'pipe'
                    });

                    // Determine status indicators
                    let statusIndicator = '';
                    if (status.trim()) {
                        const lines = status.split('\n').filter(line => line.trim());
                        const hasUntracked = lines.some(line => line.startsWith('??'));
                        const hasModified = lines.some(line =>
                            line.startsWith('M') || line.startsWith('A') || line.startsWith('D') || line.startsWith('R')
                        );

                        if (hasUntracked && hasModified) {
                            statusIndicator = ' ⚠️';
                        } else if (hasUntracked) {
                            statusIndicator = ' ❓';
                        } else if (hasModified) {
                            statusIndicator = ' ✏️';
                        }
                    }

                    gitInfo = ` · ${branch}${statusIndicator}`;
                } catch (gitError) {
                    // Fallback to simple Git indicator if commands fail
                    gitInfo = ' · GIT';
                }
            }
        } catch (error) {
            // Ignore errors and fall back to simple cwd display
        }

        return `[${shortCwd}${gitInfo}]`;
    }, []);

    return {
        status,
        transactions,
        selectedTransactionIndex,
        expandedTransactionId,
        pendingApprovals,
        pendingCommits,
        isModal,
        isProcessing,
        newTransactionIds,
        viewOffset,
        viewportHeight,
        transactionsToConfirm,
        contextInfo,
    };
};