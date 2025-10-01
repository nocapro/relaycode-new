import { PersistenceService } from './persistence.service';
import type { Transaction, FileItem, FileChangeType, TransactionStatus } from '../types/domain.types';
import {
    type StateFile,
    type FileOperation,
    normalizeGitCommitMsg,
    applyOperations as applyOperationsCore,
    calculateLineChanges as calculateLineChangesCore,
    type ParsedLLMResponse,
} from 'relaycode-core';
import { createHash } from 'crypto';
import { FileSystemService } from './fs.service';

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

// Lightweight version for startup - doesn't calculate diffs or line changes
async function stateFileToTransactionLightweight(stateFile: StateFile): Promise<Transaction> {
    const operations = stateFile.operations || [];
    const fileItems: FileItem[] = [];

    for (const op of operations) {
        const path = op.type === 'rename' ? op.to : op.path;
        const oldContent = null; // We don't need oldContent for the lightweight version

        let diffContent: string;
        if (op.type === 'write' && op.patchStrategy === 'standard-diff') {
            diffContent = op.content;
        } else {
            const patchStrategyText = op.type === 'write' ? op.patchStrategy : 'n/a';
            diffContent = `--- a/${path}\n+++ b/${path}\n(Diff generation for history view is not yet implemented for '${op.type}' with strategy '${patchStrategyText ?? 'replace'}')`;
        }

        const fileItem: FileItem = {
            id: createHash('sha1').update(path).digest('hex'),
            path,
            diff: diffContent,
            linesAdded: 0, // Placeholder - calculated on demand when viewing details
            linesRemoved: 0, // Placeholder - calculated on demand when viewing details
            type: getFileChangeType(op, oldContent),
            strategy: op.type === 'write' ? op.patchStrategy : undefined,
        };
        fileItems.push(fileItem);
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
            linesAdded: 0, // Placeholder - calculated on demand when viewing details
            linesRemoved: 0, // Placeholder - calculated on demand when viewing details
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
            const oldContent = originalFiles.get(op.type === 'rename' ? op.from : op.path) ?? null;

            totalLinesAdded += stats.added;
            totalLinesRemoved += stats.removed;

            let diffContent: string;
            if (op.type === 'write' && op.patchStrategy === 'standard-diff')
             {
                diffContent = op.content;
            } else {
                const patchStrategyText = op.type === 'write' ? op.patchStrategy : 'n/a';
                diffContent = `--- a/${path}\n+++ b/${path}\n(Diff generation for history view is not yet implemented for '${op.type}' with strategy '${patchStrategyText ?? 'replace'}')`;
            }

            const fileItem: FileItem = {
                id: createHash('sha1').update(path).digest('hex'),
                path,
                diff: diffContent,
                linesAdded: stats.added,
                linesRemoved: stats.removed,
                type: getFileChangeType(op, oldContent),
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
        throw new Error(`Failed to calculate state changes in-memory: ${applyResult.error || 'Unknown error'}`);
    }

    const { newFileStates } = applyResult;
    const fileItems: FileItem[] = [];
    let totalLinesAdded = 0;
    let totalLinesRemoved = 0;

    for (const op of operations) {
        const stats = calculateLineChangesCore(op, originalFiles, newFileStates);
        const path = op.type === 'rename' ? op.to : op.path;
        const oldContent = originalFiles.get(op.type === 'rename' ? op.from : op.path) ?? null;

        totalLinesAdded += stats.added;
        totalLinesRemoved += stats.removed;

        let diffContent: string;
        if (op.type === 'write' && op.patchStrategy === 'standard-diff') {
            diffContent = op.content;
        } else {
            const patchStrategyText = op.type === 'write' ? op.patchStrategy : 'n/a';
            diffContent = `--- a/${path}\n+++ b/${path}\n(Diff generation for history view is not yet implemented for '${op.type}' with strategy '${patchStrategyText ?? 'replace'}')`;
        }

        const fileItem: FileItem = {
            id: createHash('sha1').update(path).digest('hex'),
            path,
            diff: diffContent,
            linesAdded: stats.added,
            linesRemoved: stats.removed,
            type: getFileChangeType(op, oldContent),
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

export const TransactionService = {
    getAllTransactions,
    getTransactionById,
    enrichRecentTransactions,
    createTransactionFromParsedResponse,
};