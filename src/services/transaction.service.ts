import { PersistenceService } from './persistence.service';
import type { Transaction, FileItem, FileChangeType, TransactionStatus } from '../types/domain.types';
import {
    type StateFile,
    type FileOperation,
    type FileSnapshot,
    normalizeGitCommitMsg,
    applyOperations as applyOperationsCore,
    calculateLineChanges as calculateLineChangesCore,
    type ParsedLLMResponse,
} from 'relaycode-core';
import { createHash } from 'crypto';
import { FileSystemService } from './fs.service';
import { v4 as uuidv4 } from 'uuid';
import { TransactionError, FileSystemError, PersistenceError, formatUserError } from '../utils/errors';

// Helper function to generate unified diff manually
function generateUnifiedDiff(original: string, modified: string, filePath: string): string {
    const originalLines = original.split('\n');
    const modifiedLines = modified.split('\n');

    // Simple diff generation - find first and last differences
    let firstDiff = -1;
    let lastDiff = -1;

    // Find first difference
    const maxLines = Math.max(originalLines.length, modifiedLines.length);
    for (let i = 0; i < maxLines; i++) {
        const origLine = originalLines[i] || '';
        const modLine = modifiedLines[i] || '';

        if (origLine !== modLine) {
            firstDiff = i;
            break;
        }
    }

    // If no differences found, return empty diff
    if (firstDiff === -1) {
        return `--- a/${filePath}\n+++ b/${filePath}\n@@ -${originalLines.length},${originalLines.length} +${modifiedLines.length},${modifiedLines.length} @@\n`;
    }

    // Find last difference
    for (let i = maxLines - 1; i >= 0; i--) {
        const origLine = originalLines[i] || '';
        const modLine = modifiedLines[i] || '';

        if (origLine !== modLine) {
            lastDiff = i;
            break;
        }
    }

    // Create context around the changes
    const context = 3;
    const start = Math.max(0, firstDiff - context);
    const end = Math.min(maxLines - 1, lastDiff + context);

    // Generate the diff header
    const origStart = start + 1;
    const origLen = end - start + 1;
    const modStart = start + 1;
    const modLen = end - start + 1;

    let diff = `--- a/${filePath}\n+++ b/${filePath}\n@@ -${origStart},${origLen} +${modStart},${modLen} @@\n`;

    // Add the diff content
    for (let i = start; i <= end; i++) {
        const origLine = i < originalLines.length ? originalLines[i] : '';
        const modLine = i < modifiedLines.length ? modifiedLines[i] : '';

        if (i < originalLines.length && i < modifiedLines.length && origLine === modLine) {
            diff += ` ${origLine}\n`;
        } else {
            if (i < originalLines.length) {
                diff += `-${origLine}\n`;
            }
            if (i < modifiedLines.length) {
                diff += `+${modLine}\n`;
            }
        }
    }

    return diff;
}

// Helper function to generate real diffs for different patch strategies
function generateDiffForOperation(
    op: FileOperation,
    originalContent: string | null,
    newContent: string | null,
): string {
    if (op.type === 'write' && op.patchStrategy === 'standard-diff') {
        // For standard-diff strategy, use the operation content directly
        return op.content;
    }

    if (op.type === 'write' && op.patchStrategy === 'search-replace') {
        // For search-replace strategy, generate a simple diff
        if (originalContent !== null && newContent !== null) {
            // Generate a simple unified diff manually
            return generateUnifiedDiff(originalContent, newContent, op.path);
        }
        // Fallback to showing the replacement content
        return `--- a/${op.path}\n+++ b/${op.path}\n@@ -1 +1 @@\n(Search-replace operation: content replaced)`;
    }

    if (op.type === 'write' && op.patchStrategy === 'replace') {
        // For replace strategy, show the full file content as a diff
        if (newContent !== null) {
            const lines = newContent.split('\n');
            let diff = `--- a/${op.path}\n+++ b/${op.path}\n@@ -0,0 +1,${lines.length} @@\n`;
            lines.forEach(line => {
                diff += `+${line}\n`;
            });
            return diff;
        }
        return `--- a/${op.path}\n+++ b/${op.path}\n(Replace operation: file content replaced)`;
    }

    if (op.type === 'delete') {
        // For delete operations, show the deleted content
        if (originalContent !== null) {
            const lines = originalContent.split('\n');
            let diff = `--- a/${op.path}\n+++ b/${op.path}\n@@ -1,${lines.length} +0,0 @@\n`;
            lines.forEach(line => {
                diff += `-${line}\n`;
            });
            return diff;
        }
        return `--- a/${op.path}\n+++ b/${op.path}\n(Delete operation)`;
    }

    if (op.type === 'rename') {
        // For rename operations, indicate the rename
        return `--- a/${op.from}\n+++ b/${op.to}\n(Rename operation: ${op.from} → ${op.to})`;
    }

    // Fallback for unknown operations
    return `--- a/${op.path || ''}\n+++ b/${op.path || ''}\n(Operation type: ${op.type})`;
}

function getFileChangeType(
    op: FileOperation,
    oldContent: string | null,
): FileChangeType {
    if (op.type === 'rename') return 'REN';
    if (op.type === 'delete') return 'DEL';
    if (oldContent === null) return 'ADD';
    return 'MOD';
}

function mapKonroStatusToTuiStatus(konroStatus: string): TransactionStatus {
    switch (konroStatus) {
        case 'committed': return 'APPLIED';
        case 'undone': return 'REJECTED';
        case 'pending': return 'PENDING';
        default: return 'FAILED'; // Should not happen for loaded tx, but good fallback
    }
}

// Utility functions for revert operations
function isRevertTransaction(stateFile: StateFile): boolean {
    return stateFile.reasoning.some(r => r.startsWith('Reverting transaction'));
}

function getRevertedTransactionUuid(stateFile: StateFile): string | null {
    for (const r of stateFile.reasoning) {
        const match = r.match(/^Reverting transaction ([\w-]+)\./);
        if (match && match[1]) {
            return match[1];
        }
    }
    return null;
}

// Generate inverse operations to revert a transaction back to its snapshot state
function generateInverseOperations(stateFile: StateFile): FileOperation[] {
    const inverse_operations: FileOperation[] = [];

    // Get a set of all file paths that existed *after* the transaction.
    const finalPaths = new Set<string>(Object.keys(stateFile.snapshot));

    // Track paths that are affected by operations
    for (const op of stateFile.operations) {
        if (op.type === 'rename') {
            finalPaths.delete(op.from);
            finalPaths.add(op.to);
        } else if (op.type === 'write' && !finalPaths.has(op.path)) {
            finalPaths.add(op.path); // A new file was created
        } else if (op.type === 'delete') {
            finalPaths.delete(op.path);
        }
    }

    // Any path that exists now but didn't in the snapshot (or was null) must be deleted.
    for (const finalPath of Array.from(finalPaths)) {
        if (!stateFile.snapshot.hasOwnProperty(finalPath) || stateFile.snapshot[finalPath] === null) {
            inverse_operations.push({ type: 'delete', path: finalPath });
        }
    }

    // Any path that was in the snapshot must be restored to its original content.
    for (const [snapshotPath, content] of Object.entries(stateFile.snapshot)) {
        if (content !== null) {
            inverse_operations.push({ type: 'write', path: snapshotPath, content, patchStrategy: 'replace' });
        }
    }

    return inverse_operations;
}

// Check if a transaction can be reverted
function canRevertTransaction(stateFile: StateFile): boolean {
    return stateFile.operations.length > 0 && !isRevertTransaction(stateFile);
}

// Lightweight version for startup - calculates real line statistics efficiently
async function stateFileToTransactionLightweight(stateFile: StateFile): Promise<Transaction> {
    const operations = stateFile.operations || [];
    const snapshot = stateFile.snapshot || {};
    const fileItems: FileItem[] = [];

    // Build original files map for line calculation
    const originalFiles = new Map<string, string | null>();
    operations.forEach(op => {
        if (op.type === 'rename') {
            originalFiles.set(op.from, snapshot[op.from] ?? null);
            originalFiles.set(op.to, snapshot[op.to] ?? null);
        } else {
            originalFiles.set(op.path, snapshot[op.path] ?? null);
        }
    });

    // Apply operations to get new states for line calculation
    const applyResult = await applyOperationsCore(operations, originalFiles);

    let totalLinesAdded = 0;
    let totalLinesRemoved = 0;

    if (applyResult.success) {
        const { newFileStates } = applyResult;
        for (const op of operations) {
            const stats = calculateLineChangesCore(op, originalFiles, newFileStates);
            const path = op.type === 'rename' ? op.to : op.path;
            const originalContent = originalFiles.get(op.type === 'rename' ? op.from : op.path) ?? null;
            const newContent = newFileStates.get(path) ?? null;

            totalLinesAdded += stats.added;
            totalLinesRemoved += stats.removed;

            // For lightweight version, we'll use a simplified diff generation
            let diffContent: string;
            if (op.type === 'write' && op.patchStrategy === 'standard-diff') {
                diffContent = op.content;
            } else {
                // Generate a basic diff for display purposes
                diffContent = generateDiffForOperation(op, originalContent, newContent);
            }

            const fileItem: FileItem = {
                id: createHash('sha1').update(path).digest('hex'),
                path,
                diff: diffContent,
                linesAdded: stats.added,
                linesRemoved: stats.removed,
                type: getFileChangeType(op, originalContent),
                strategy: op.type === 'write' ? op.patchStrategy : undefined,
            };
            fileItems.push(fileItem);
        }
    }

    return {
        id: stateFile.uuid,
        timestamp: new Date(stateFile.createdAt).getTime(),
        status: mapKonroStatusToTuiStatus((stateFile as any).status),
        hash: stateFile.uuid.substring(0, 8),
        message: normalizeGitCommitMsg(stateFile.gitCommitMsg) ?? 'No commit message',
        prompt: stateFile.promptSummary,
        reasoning: Array.isArray(stateFile.reasoning) ? stateFile.reasoning.join('\n') : stateFile.reasoning,
        files: fileItems,
        stats: {
            files: fileItems.length,
            linesAdded: totalLinesAdded,
            linesRemoved: totalLinesRemoved,
        },
        operations: stateFile.operations,
    };
}

// Full version with expensive calculations - used when detailed info is needed
async function stateFileToTransaction(stateFile: StateFile): Promise<Transaction> {
    const operations = stateFile.operations || [];
    const snapshot = stateFile.snapshot || {};
    const fileItems: FileItem[] = [];

    const originalFiles = new Map<string, string | null>();
    operations.forEach(op => {
        if (op.type === 'rename') {
            originalFiles.set(op.from, snapshot[op.from] ?? null);
            originalFiles.set(op.to, snapshot[op.to] ?? null);
        } else {
            originalFiles.set(op.path, snapshot[op.path] ?? null);
        }
    });

    const applyResult = await applyOperationsCore(operations, originalFiles);

    let totalLinesAdded = 0;
    let totalLinesRemoved = 0;

    if (applyResult.success) {
        const { newFileStates } = applyResult;
        for (const op of operations) {
            const stats = calculateLineChangesCore(op, originalFiles, newFileStates);
            const path = op.type === 'rename' ? op.to : op.path;
            const originalContent = originalFiles.get(op.type === 'rename' ? op.from : op.path) ?? null;

            totalLinesAdded += stats.added;
            totalLinesRemoved += stats.removed;

            // Get the new content from the applied result for diff generation
            const newContent = newFileStates.get(path) ?? null;

            let diffContent: string;
            if (op.type === 'write' && op.patchStrategy === 'standard-diff') {
                diffContent = op.content;
            } else {
                // Generate real diff using the helper function
                diffContent = generateDiffForOperation(op, originalContent, newContent);
            }

            const fileItem: FileItem = {
                id: createHash('sha1').update(path).digest('hex'),
                path,
                diff: diffContent,
                linesAdded: stats.added,
                linesRemoved: stats.removed,
                type: getFileChangeType(op, originalContent),
                strategy: op.type === 'write' ? op.patchStrategy : undefined,
            };
            fileItems.push(fileItem);
        }
    }

    return {
        id: stateFile.uuid,
        timestamp: new Date(stateFile.createdAt).getTime(),
        status: mapKonroStatusToTuiStatus((stateFile as any).status),
        hash: stateFile.uuid.substring(0, 8),
        message: normalizeGitCommitMsg(stateFile.gitCommitMsg) ?? 'No commit message',
        prompt: stateFile.promptSummary,
        reasoning: Array.isArray(stateFile.reasoning) ? stateFile.reasoning.join('\n') : stateFile.reasoning,
        files: fileItems,
        stats: {
            files: fileItems.length,
            linesAdded: totalLinesAdded,
            linesRemoved: totalLinesRemoved,
        },
        operations: stateFile.operations,
    };
}

async function createTransactionFromParsedResponse(parsedResponse: ParsedLLMResponse): Promise<Transaction> {
    const { control, operations, reasoning } = parsedResponse;

    const affectedFilePaths = operations.reduce<string[]>((acc, op) => {
        if (op.type === 'rename') {
            acc.push(op.from, op.to);
        } else {
            acc.push(op.path);
        }
        return acc;
    }, []);

    const snapshot = await FileSystemService.createSnapshot(affectedFilePaths);

    const originalFiles = new Map<string, string | null>();
    affectedFilePaths.forEach(p => originalFiles.set(p, snapshot[p] ?? null));

    const applyResult = await applyOperationsCore(operations, originalFiles);

    if (!applyResult.success) {
        const errorMessage = 'error' in applyResult ? applyResult.error : 'Unknown error';
        throw new Error(`Failed to calculate state changes in-memory: ${errorMessage}`);
    }

    const { newFileStates } = applyResult;
    const fileItems: FileItem[] = [];
    let totalLinesAdded = 0;
    let totalLinesRemoved = 0;

    for (const op of operations) {
        const stats = calculateLineChangesCore(op, originalFiles, newFileStates);
        const path = op.type === 'rename' ? op.to : op.path;
        const originalContent = originalFiles.get(op.type === 'rename' ? op.from : op.path) ?? null;
        const newContent = newFileStates.get(path) ?? null;

        totalLinesAdded += stats.added;
        totalLinesRemoved += stats.removed;

        let diffContent: string;
        if (op.type === 'write' && op.patchStrategy === 'standard-diff') {
            diffContent = op.content;
        } else {
            // Generate real diff for new transactions
            diffContent = generateDiffForOperation(op, originalContent, newContent);
        }

        const fileItem: FileItem = {
            id: createHash('sha1').update(path).digest('hex'),
            path,
            diff: diffContent,
            linesAdded: stats.added,
            linesRemoved: stats.removed,
            type: getFileChangeType(op, originalContent),
            strategy: op.type === 'write' ? op.patchStrategy : undefined,
        };
        fileItems.push(fileItem);
    }

    return {
        id: control.uuid,
        timestamp: new Date().getTime(),
        status: 'PENDING',
        hash: control.uuid.substring(0, 8),
        message: normalizeGitCommitMsg(control.gitCommitMsg) ?? 'No commit message',
        prompt: control.promptSummary,
        reasoning: Array.isArray(reasoning) ? reasoning.join('\n') : reasoning,
        files: fileItems,
        stats: {
            files: fileItems.length,
            linesAdded: totalLinesAdded,
            linesRemoved: totalLinesRemoved,
        },
        operations, // Store the raw operations for the patch service
    };
}

const getAllTransactions = async (): Promise<Transaction[]> => {
    const stateFiles = await PersistenceService.readAllStateFiles();
    const transactions = await Promise.all(stateFiles.map(stateFileToTransactionLightweight));
    return transactions;
};

const getTransactionById = async (uuid: string): Promise<Transaction | null> => {
    const stateFile = await PersistenceService.readTransactionByUuid(uuid);
    if (!stateFile) {
        return null;
    }
    return await stateFileToTransaction(stateFile); // Use full version for detailed info
};

// Calculate detailed stats for recent transactions (last 15 minutes)
const enrichRecentTransactions = async (transactions: Transaction[]): Promise<Transaction[]> => {
    const fifteenMinutesAgo = Date.now() - (15 * 60 * 1000);
    const recentTransactions = transactions.filter(tx => tx.timestamp > fifteenMinutesAgo);

    if (recentTransactions.length === 0) {
        return transactions; // No recent transactions to enrich
    }

    // Process recent transactions in parallel to get detailed stats
    const enrichedTransactions = await Promise.all(
        recentTransactions.map(async (tx) => {
            const stateFile = await PersistenceService.readTransactionByUuid(tx.id);
            if (!stateFile) {
                return tx; // Return original if state file not found
            }
            return await stateFileToTransaction(stateFile); // Get full details
        }),
    );

    // Merge enriched transactions back into the original array
    const enrichedMap = new Map(enrichedTransactions.map(tx => [tx.id, tx]));
    return transactions.map(tx => enrichedMap.get(tx.id) || tx);
};

// Revert a transaction by creating a new transaction with inverse operations
const revertTransaction = async (transactionId: string): Promise<{ success: boolean; revertTransactionId?: string; error?: string }> => {
    try {
        // Validate input
        if (!transactionId || !/^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/.test(transactionId)) {
            throw new TransactionError(
                `Invalid transaction ID format: ${transactionId}`,
                'revertTransaction',
                transactionId,
            );
        }

        // Load the transaction to revert
        const stateFile = await PersistenceService.readTransactionByUuid(transactionId);
        if (!stateFile) {
            throw new TransactionError(
                `Transaction ${transactionId} not found`,
                'revertTransaction',
                transactionId,
            );
        }

        // Check if transaction can be reverted
        if (!canRevertTransaction(stateFile)) {
            throw new TransactionError(
                `Transaction ${transactionId} cannot be reverted (already reverted or is a revert transaction)`,
                'revertTransaction',
                transactionId,
            );
        }

        // Generate inverse operations to restore the snapshot state
        const inverseOperations = generateInverseOperations(stateFile);
        if (inverseOperations.length === 0) {
            throw new TransactionError(
                `No operations to revert for transaction ${transactionId}`,
                'revertTransaction',
                transactionId,
            );
        }

        // Create a new transaction to perform the revert
        const newUuid = uuidv4();
        const reasoning = [
            `Reverting transaction ${stateFile.uuid}.`,
            `Reasoning from original transaction: ${Array.isArray(stateFile.reasoning) ? stateFile.reasoning.join(' ') : stateFile.reasoning}`,
        ];

        const parsedResponse: ParsedLLMResponse = {
            control: {
                projectId: stateFile.projectId,
                uuid: newUuid,
            },
            operations: inverseOperations,
            reasoning,
        };

        // Create the revert transaction
        let revertTransaction: Transaction;
        try {
            revertTransaction = await createTransactionFromParsedResponse(parsedResponse);
        } catch (error) {
            throw new TransactionError(
                `Failed to create revert transaction: ${formatUserError(error)}`,
                'createTransactionFromParsedResponse',
                newUuid,
                error instanceof Error ? error : undefined,
            );
        }

        // Apply the revert operations to the filesystem
        const affectedFilePaths = inverseOperations.reduce<string[]>((acc, op) => {
            if (op.type === 'rename') {
                acc.push(op.from, op.to);
            } else {
                acc.push(op.path);
            }
            return acc;
        }, []);

        let snapshot: FileSnapshot;
        let originalFiles: Map<string, string | null>;
        try {
            snapshot = await FileSystemService.createSnapshot(affectedFilePaths);
            originalFiles = new Map<string, string | null>();
            affectedFilePaths.forEach(p => originalFiles.set(p, snapshot[p] ?? null));
        } catch (error) {
            throw new FileSystemError(
                `Failed to create file snapshot: ${formatUserError(error)}`,
                'createSnapshot',
                undefined,
                error instanceof Error ? error : undefined,
            );
        }

        let applyResult: any;
        try {
            applyResult = await applyOperationsCore(inverseOperations, originalFiles);
        } catch (error) {
            throw new TransactionError(
                `Failed to apply revert operations in-memory: ${formatUserError(error)}`,
                'applyOperationsCore',
                newUuid,
                error instanceof Error ? error : undefined,
            );
        }

        if (!applyResult.success) {
            const errorMessage = 'error' in applyResult ? applyResult.error : 'Unknown error';
            throw new TransactionError(
                `Failed to apply revert operations: ${errorMessage}`,
                'applyOperationsCore',
                newUuid,
            );
        }

        // Apply changes to filesystem
        const { newFileStates } = applyResult;
        try {
            for (const [path, content] of newFileStates) {
                if (content === null) {
                    await FileSystemService.deleteFile(path);
                } else {
                    await FileSystemService.writeFileContent(path, content);
                }
            }
        } catch (error) {
            // Attempt to rollback file changes
            try {
                await FileSystemService.restoreSnapshot(snapshot);
            } catch (rollbackError) {
                console.error('CRITICAL: Failed to rollback file changes:', formatUserError(rollbackError));
            }
            throw new FileSystemError(
                `Failed to apply file changes: ${formatUserError(error)}`,
                'applyFileSystemChanges',
                undefined,
                error instanceof Error ? error : undefined,
            );
        }

        // Save the revert transaction to persistence as a committed transaction
        const revertStateFile: StateFile = {
            uuid: newUuid,
            projectId: stateFile.projectId,
            createdAt: new Date().toISOString(),
            gitCommitMsg: revertTransaction.message,
            promptSummary: revertTransaction.prompt,
            reasoning: Array.isArray(revertTransaction.reasoning) ? revertTransaction.reasoning.split('\n') : [revertTransaction.reasoning],
            operations: inverseOperations,
            snapshot: stateFile.snapshot, // Use original snapshot
            approved: true, // Revert transactions are automatically approved
            linesAdded: revertTransaction.stats.linesAdded,
            linesRemoved: revertTransaction.stats.linesRemoved,
            linesDifference: revertTransaction.stats.linesAdded - revertTransaction.stats.linesRemoved,
        };

        try {
            await PersistenceService.writeCommittedTransaction(revertStateFile);
        } catch (error) {
            throw new PersistenceError(
                `Failed to save revert transaction: ${formatUserError(error)}`,
                'writeCommittedTransaction',
                newUuid,
                error instanceof Error ? error : undefined,
            );
        }

        // Update the original transaction status to REVERTED
        try {
            await PersistenceService.updateStateFileStatus(transactionId, 'REVERTED');
        } catch (error) {
            // Log error but don't fail the operation - the revert itself succeeded
            console.warn(`Warning: Failed to update original transaction status: ${formatUserError(error)}`);
        }

        return { success: true, revertTransactionId: newUuid };
    } catch (error) {
        const userMessage = formatUserError(error);

        // Log the full error for debugging
        console.error('Transaction revert failed:', error);

        return { success: false, error: userMessage };
    }
};

// Get all revertable transactions (exclude reverts and already reverted transactions)
const getRevertableTransactions = async (): Promise<Transaction[]> => {
    const allTransactions = await getAllTransactions();
    const revertableTransactions = allTransactions.filter(tx => {
        // Skip transactions that are already reverted
        if (tx.status === 'REVERTED') return false;

        // Skip transactions that are reverts themselves
        // We need to check the underlying state file for this
        return true; // We'll do a more thorough check when we load the state file
    });

    // Load full state files to check for revert transactions
    const nonRevertTransactions: Transaction[] = [];
    for (const tx of revertableTransactions) {
        const stateFile = await PersistenceService.readTransactionByUuid(tx.id);
        if (stateFile && !isRevertTransaction(stateFile)) {
            nonRevertTransactions.push(tx);
        }
    }

    return nonRevertTransactions;
};

export const TransactionService = {
    getAllTransactions,
    getTransactionById,
    enrichRecentTransactions,
    createTransactionFromParsedResponse,
    revertTransaction,
    getRevertableTransactions,
    isRevertTransaction,
    getRevertedTransactionUuid,
};