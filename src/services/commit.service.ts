import type { Transaction } from '../types/domain.types';
import { sleep } from '../utils';
import { useTransactionStore } from '../stores/transaction.store';
import { LoggerService } from './logger.service';
import { ShellService } from './shell.service';
import { GitError, formatUserError } from '../utils/errors';

const generateCommitMessage = (transactions: Transaction[]): string => {
    LoggerService.info(`Generating commit message for ${transactions.length} transactions.`);
    if (transactions.length === 0) {
        LoggerService.warn('generateCommitMessage called with 0 transactions.');
        return '';
    }
    // Using a more complex aggregation for better demo, based on the readme
    const title = 'feat: implement new dashboard and clipboard logic';
    const bodyPoints = [
        '- Adds error handling to the core transaction module to prevent uncaught exceptions during snapshot restoration.',
        '- Refactors the clipboard watcher for better performance and cross-platform compatibility, resolving issue #42.',
    ];

    if (transactions.length === 1 && transactions[0]) {
        LoggerService.debug('Using single transaction message for commit.');
        return transactions[0].message;
    }

    LoggerService.debug('Using aggregated message for commit.');
    return `${title}\n\n${bodyPoints.join('\n\n')}`;
};

const getGitCommitCommand = (commitMessage: string): string => {
    const subject = commitMessage.split('\n')[0] || '';
    // Use git commit with -m flag for proper message handling
    return `git commit -m "${subject.replace(/"/g, '\\"')}"`;
};

const commit = async (transactionsToCommit: Transaction[], forceFailure?: boolean): Promise<void> => {
    LoggerService.info(`Committing ${transactionsToCommit.length} transactions to git...`);
    const { updateTransactionStatus } = useTransactionStore.getState().actions;
    const txIds = transactionsToCommit.map(tx => tx.id);

    // Validate Git repository
    try {
        const gitCheck = await ShellService.executeShellCommand('git rev-parse --is-inside-work-tree');
        if (gitCheck.exitCode !== 0) {
            throw new GitError(
                'Not in a Git repository. Please initialize Git or navigate to a Git repository.',
                'gitRepositoryCheck',
                'git rev-parse --is-inside-work-tree',
            );
        }
    } catch (error) {
        throw new GitError(
            `Git repository validation failed: ${formatUserError(error)}`,
            'gitRepositoryCheck',
            'git rev-parse --is-inside-work-tree',
            error instanceof Error ? error : undefined,
        );
    }

    // Phase 1: Mark as 'COMMITTING'
    txIds.forEach(id => {
        updateTransactionStatus(id, 'COMMITTING');
    });

    await sleep(500);

    if (forceFailure) {
        LoggerService.error('Mock git error: commit failed due to pre-commit hook failure.');
        // Revert status back to APPLIED on failure to allow retry
        txIds.forEach(id => updateTransactionStatus(id, 'APPLIED'));
        throw new GitError(
            'Mock git error: commit failed due to pre-commit hook failure.',
            'mockFailure',
            'git commit',
        );
    }

    try {
        // Step 1: Add all files
        LoggerService.debug('Running git add...');
        const addResult = await ShellService.executeShellCommand('git add .');

        if (addResult.exitCode !== 0) {
            // Revert status on failure
            txIds.forEach(id => updateTransactionStatus(id, 'APPLIED'));

            const errorMessage = addResult.stderr || 'Unknown error during git add';
            throw new GitError(
                `Git add failed: ${errorMessage}`,
                'gitAdd',
                'git add .',
                undefined,
                addResult.exitCode,
            );
        }

        LoggerService.debug('Git add completed successfully');

        // Step 2: Commit changes
        const commitMessage = generateCommitMessage(transactionsToCommit);
        const commitCommand = getGitCommitCommand(commitMessage);

        LoggerService.debug(`Running git commit with message: ${commitMessage.substring(0, 50)}...`);
        const commitResult = await ShellService.executeShellCommand(commitCommand);

        if (commitResult.exitCode !== 0) {
            // Revert status on failure
            txIds.forEach(id => updateTransactionStatus(id, 'APPLIED'));

            const errorMessage = commitResult.stderr || 'Unknown error during git commit';
            throw new GitError(
                `Git commit failed: ${errorMessage}`,
                'gitCommit',
                commitCommand,
                undefined,
                commitResult.exitCode,
            );
        }

        LoggerService.info('Git operations completed successfully');
        LoggerService.debug(`Git commit output: ${commitResult.stdout}`);

        // Phase 2: Mark as 'COMMITTED'
        txIds.forEach(id => {
            updateTransactionStatus(id, 'COMMITTED');
        });

        LoggerService.info('Commit successful.');
    } catch (error) {
        // Ensure status is reverted on any error
        txIds.forEach(id => updateTransactionStatus(id, 'APPLIED'));

        // Re-throw with proper error handling
        if (error instanceof GitError) {
            throw error;
        }

        throw new GitError(
            `Unexpected error during Git operations: ${formatUserError(error)}`,
            'gitOperations',
            'git add . && git commit',
            error instanceof Error ? error : undefined,
        );
    }
};

export const CommitService = {
    generateCommitMessage,
    getGitCommitCommand,
    commit,
};