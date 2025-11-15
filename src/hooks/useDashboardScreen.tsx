import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useInput } from 'ink';
import { useDashboardStore } from '../stores/dashboard.store';
import { useAppStore } from '../stores/app.store';
import { useCommitStore } from '../stores/commit.store';
import { useTransactionStore } from '../stores/transaction.store';
import { useReviewStore } from '../stores/review.store';
import { useDetailStore } from '../stores/detail.store';
import { useHistoryStore } from '../stores/history.store';
import { GitService } from '../services/git.service';
import { LoggerService } from '../services/logger.service';
import type { LayoutConfig } from './useLayout';
import { DASHBOARD_STATUS } from '../constants/dashboard.constants';
import { useViewport } from './useViewport';
import { useListNavigator } from './useListNavigator';
import * as path from 'path';

export const useDashboardScreen = ({ layoutConfig }: { layoutConfig: LayoutConfig }) => {
    const {
        status,
        selectedTransactionIndex,
        expandedTransactionId,
    } = useDashboardStore();
    const allTransactions = useTransactionStore(s => s.transactions);

    // Git status state
    const [gitInfo, setGitInfo] = useState<string>('');
    const [gitStatus, setGitStatus] = useState<{
        isGitRepo: boolean;
        branch: string | null;
        isClean: boolean;
        hasUncommitted: boolean;
        hasUntracked: boolean;
    }>({
        isGitRepo: false,
        branch: null,
        isClean: true,
        hasUncommitted: false,
        hasUntracked: false,
    });
    const [gitError, setGitError] = useState<string | null>(null);

    // Filter transactions to show only those from the last 15 minutes
    const transactions = useMemo(() => {
        const fifteenMinutesAgo = Date.now() - (15 * 60 * 1000);
        return allTransactions.filter(tx => tx.timestamp > fifteenMinutesAgo);
    }, [allTransactions]);
    const [newTransactionIds, setNewTransactionIds] = useState(new Set<string>());
    const prevTransactionIds = useRef(new Set(transactions.map(t => t.id)));

    // Async function to fetch Git repository information
    const fetchGitInfo = useCallback(async () => {
        try {
            setGitError(null);

            // Check if this is a Git repository
            const isGitRepo = await GitService.isGitRepository();
            if (!isGitRepo) {
                setGitStatus({
                    isGitRepo: false,
                    branch: null,
                    isClean: true,
                    hasUncommitted: false,
                    hasUntracked: false,
                });
                setGitInfo('');
                return;
            }

            // Get current branch
            const branch = await GitService.getCurrentBranch();

            // Get Git status
            const status = await GitService.getGitStatus();

            const newGitStatus = {
                isGitRepo: true,
                branch,
                isClean: status.isClean,
                hasUncommitted: status.hasUncommitted,
                hasUntracked: status.hasUntracked,
            };

            setGitStatus(newGitStatus);

            // Generate status indicator
            let statusIndicator = '';
            if (!status.isClean) {
                if (status.hasUntracked && status.hasUncommitted) {
                    statusIndicator = ' ⚠️';
                } else if (status.hasUntracked) {
                    statusIndicator = ' ❓';
                } else if (status.hasUncommitted) {
                    statusIndicator = ' ✏️';
                }
            }

            setGitInfo(branch ? ` · ${branch}${statusIndicator}` : ' · GIT');

        } catch (error) {
            LoggerService.error(`Failed to fetch Git information: ${error}`);
            setGitError(String(error));
            setGitStatus({
                isGitRepo: false,
                branch: null,
                isClean: true,
                hasUncommitted: false,
                hasUntracked: false,
            });
            setGitInfo(' · GIT');
        }
    }, []);

    // Initialize Git info on mount and refresh periodically
    useEffect(() => {
        fetchGitInfo();

        // Refresh Git status every 10 seconds
        const interval = setInterval(fetchGitInfo, 10000);
        return () => clearInterval(interval);
    }, [fetchGitInfo]);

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

    // Generate context info with async Git information
    const contextInfo = useMemo(() => {
        const getShortCwd = (): string => {
            const cwd = process.cwd();
            const parentDir = path.basename(path.dirname(cwd));
            const currentDir = path.basename(cwd);
            return `.../${parentDir}/${currentDir}`;
        };

        const shortCwd = getShortCwd();
        return `[${shortCwd}${gitInfo}]`;
    }, [gitInfo]);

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
        gitStatus,
        gitError,
        refreshGitStatus: fetchGitInfo,
    };
};