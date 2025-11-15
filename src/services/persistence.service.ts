import { konro } from 'konro';
import type { FileOperation, FileSnapshot, StateFile } from 'relaycode-core';
import { normalizeGitCommitMsg } from 'relaycode-core';
import * as path from 'path';
import { promises as fs } from 'fs';
import type { OnDemandDbContext } from 'konro';
import { LoggerService } from './logger.service';

// --- Konro DB Setup (adapted from relaycode.old/src/core/db.ts) ---

const isEnoentError = (error: unknown): error is NodeJS.ErrnoException => {
  return error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT';
};

const getStateDirectory = (cwd: string = process.cwd()): string => {
  return path.join(cwd, '.relay');
};

const relaySchema = konro.createSchema({
  tables: {
    transactions: {
      id: konro.id(),
      uuid: konro.string({ unique: true }),
      projectId: konro.string(),
      createdAt: konro.string(), // store as ISO string
      linesAdded: konro.number({ optional: true }),
      linesRemoved: konro.number({ optional: true }),
      linesDifference: konro.number({ optional: true }),
      gitCommitMsg: konro.string({ optional: true }),
      gitCommittedAt: konro.string({ optional: true }),
      promptSummary: konro.string({ optional: true }),
      reasoning: konro.object<string[]>(),
      operations: konro.object<FileOperation[]>(),
      snapshot: konro.object<FileSnapshot>(),
      approved: konro.boolean(),
      status: konro.string(), // 'pending', 'committed', 'undone'
    },
  },
  relations: () => ({}),
});

type RelaySchema = typeof relaySchema;
type TransactionRecord = RelaySchema['base']['transactions'];

function toStateFile(record: TransactionRecord): StateFile {
  return record as unknown as StateFile;
}

function fromStateFile(stateFile: StateFile): Omit<TransactionRecord, 'id' | 'status'> {
  if (!stateFile.uuid) {
    throw new Error('StateFile must have a valid UUID');
  }

  return {
    ...stateFile,
    uuid: stateFile.uuid,
    linesAdded: stateFile.linesAdded ?? null,
    linesRemoved: stateFile.linesRemoved ?? null,
    linesDifference: stateFile.linesDifference ?? null,
    gitCommitMsg: normalizeGitCommitMsg(stateFile.gitCommitMsg) ?? null,
    gitCommittedAt: (stateFile as any).gitCommittedAt ?? null,
    promptSummary: stateFile.promptSummary ?? null,
  };
}

const dbInstances = new Map<string, OnDemandDbContext<RelaySchema>>();

function getDb(cwd: string = process.cwd()): OnDemandDbContext<RelaySchema> {
  const resolvedCwd = path.resolve(cwd);
  const existingInstance = dbInstances.get(resolvedCwd);
  if (existingInstance) {
    return existingInstance;
  }

  const dbDir = getStateDirectory(resolvedCwd);

  const adapter = konro.createFileAdapter({
    format: 'yaml',
    perRecord: { dir: dbDir },
    mode: 'on-demand',
  });

  const db = konro.createDatabase({ schema: relaySchema, adapter });
  const newInstance = db as OnDemandDbContext<RelaySchema>;
  dbInstances.set(resolvedCwd, newInstance);
  return newInstance;
}

// --- State Management (adapted from relaycode.old/src/core/state.ts) ---

const sortByDateDesc = (a: { createdAt: string | Date }, b: { createdAt: string | Date }) => {
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
};

const writePendingState = async (state: StateFile, cwd: string = process.cwd()): Promise<void> => {
  if (!state.uuid || !/^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/.test(state.uuid)) {
    LoggerService.error(`Fatal: Invalid UUID provided for writePendingState: ${state.uuid}`);
    throw new Error(`Invalid UUID: ${state.uuid}`);
  }

  const db = getDb(cwd);
  await db.delete('transactions').where((r) => r.uuid === state.uuid && r.status === 'pending');

  const data = { ...fromStateFile(state), status: 'pending' };
  await db.insert('transactions', data as any);
};

const updatePendingState = async (state: StateFile, cwd: string = process.cwd()): Promise<void> => {
    const db = getDb(cwd);
    const data = fromStateFile(state);
    const updated = await db.update('transactions').set(data as any).where({ uuid: state.uuid, status: 'pending' });
    if (updated.length === 0) {
        LoggerService.warn(`Could not find pending transaction with uuid ${state.uuid} to update.`);
    }
};

const commitState = async (uuid: string, cwd: string = process.cwd()): Promise<void> => {
  const db = getDb(cwd);
  const updated = await db.update('transactions').set({ status: 'committed' }).where({ uuid, status: 'pending' });

  if (updated.length === 0) {
    LoggerService.warn(`Could not find pending transaction with uuid ${uuid} to commit.`);
  }
};

const hasBeenProcessed = async (uuid: string, cwd: string = process.cwd()): Promise<boolean> => {
  const db = getDb(cwd);
  const record = await db.query().from('transactions').where({ uuid }).first();
  // 'committed' and 'undone' transactions are considered final.
  return !!record && (record.status === 'committed' || record.status === 'undone');
};

const deletePendingState = async (uuid: string, cwd: string = process.cwd()): Promise<void> => {
  if (!uuid || !/^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/.test(uuid)) {
    LoggerService.error(`Fatal: Invalid UUID provided for deletePendingState: ${uuid}`);
    return;
  }

  const db = getDb(cwd);
  // On rollback, we mark as 'undone' instead of deleting.
  const updated = await db.update('transactions').set({ status: 'undone' }).where({ uuid, status: 'pending' });
  if (updated.length === 0) {
    LoggerService.debug(`Could not find pending transaction with uuid ${uuid} to mark as undone.`);
  }
};

const readTransactionByUuid = async (uuid: string, cwd: string = process.cwd()): Promise<StateFile | null> => {
  const db = getDb(cwd);
  const record = await db.query().from('transactions').where({ uuid }).first();
  return record ? toStateFile(record) : null;
};

const readStateFile = async (uuid: string, cwd: string = process.cwd()): Promise<StateFile | null> => {
  const db = getDb(cwd);
  const record = await db.query().from('transactions').where({ uuid, status: 'committed' }).first();
  return record ? toStateFile(record) : null;
};

const readAllStateFiles = async (cwd: string = process.cwd()): Promise<StateFile[]> => {
    const stateDir = getStateDirectory(cwd);
    try {
        const stats = await fs.stat(stateDir);
        if (!stats.isDirectory()) {
            LoggerService.warn(`State directory path exists but is not a directory: ${stateDir}. Treating as uninitialized.`);
            return [];
        }
    } catch (error: unknown) {
        if (isEnoentError(error)) {
            return []; // State directory does not exist, so not initialized
        }
        throw error; // Other errors (permissions, etc.) should bubble up
    }

    const db = getDb(cwd);
    try {
        const records = await db.query().from('transactions').all();

        if (!records) return [];

        const validResults = records.map(toStateFile);
        validResults.sort(sortByDateDesc);

        return validResults;
    } catch (error: unknown) {
        if (error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'EISDIR') {
            LoggerService.error('Error reading state files: encountered a directory where a file was expected. Your .relay state directory might be corrupted.');
            return [];
        }
        throw error;
    }
};

const isRevertTransaction = (state: StateFile): boolean => {
    return state.reasoning.some(r => r.startsWith('Reverting transaction'));
};

const getRevertedTransactionUuid = (state: StateFile): string | null => {
    for (const r of state.reasoning) {
        const match = r.match(/^Reverting transaction ([\w-]+)\./);
        if (match && match[1]) {
            return match[1];
        }
    }
    return null;
};

const writeCommittedTransaction = async (stateFile: StateFile, cwd: string = process.cwd()): Promise<void> => {
    if (!stateFile.uuid || !/^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$/.test(stateFile.uuid)) {
        LoggerService.error(`Fatal: Invalid UUID provided for writeCommittedTransaction: ${stateFile.uuid}`);
        throw new Error(`Invalid UUID: ${stateFile.uuid}`);
    }

    const db = getDb(cwd);
    const data = {
        ...fromStateFile(stateFile),
        status: 'committed',
    };
    await db.insert('transactions', data as any);
};

const updateStateFileStatus = async (uuid: string, status: string, cwd: string = process.cwd()): Promise<void> => {
    const db = getDb(cwd);
    const updated = await db.update('transactions').set({ status }).where({ uuid });
    if (updated.length === 0) {
        LoggerService.warn(`Could not find transaction with uuid ${uuid} to update status to '${status}'.`);
    }
};

export const PersistenceService = {
    writePendingState,
    updatePendingState,
    commitState,
    deletePendingState,
    hasBeenProcessed,
    readAllStateFiles,
    readStateFile,
    readTransactionByUuid,
    isRevertTransaction,
    getRevertedTransactionUuid,
    updateStateFileStatus,
    writeCommittedTransaction,
};