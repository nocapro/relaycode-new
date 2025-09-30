import type { Transaction, ScriptResult } from '../types/domain.types';
import type { ApplyUpdate, SimulationResult } from '../stores/review.store';
import { FileSystemService } from './fs.service';
import { applyOperations as applyOperationsCore, calculateLineChanges as calculateLineChangesCore, type FileSnapshot, type StateFile } from 'relaycode-core';
import { useReviewStore } from '../stores/review.store';
import { ShellService } from './shell.service';
import { getErrorMessage } from '../utils/errors';
import { LoggerService } from './logger.service';
import { PersistenceService } from './persistence.service';
import type { Config } from '../types/config.types';

export async function* applyPatch(
    transaction: Transaction,
    config: Config,
): AsyncGenerator<ApplyUpdate, SimulationResult> {
    const { operations = [], id: uuid, message, prompt, reasoning } = transaction;

    if (await PersistenceService.hasBeenProcessed(uuid)) {
        yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'skipped', details: `Transaction ${uuid} has already been processed.` } };
        const fileReviewStates = new Map();
        transaction.files?.forEach(file => {
             fileReviewStates.set(file.id, { status: 'REJECTED', error: 'Transaction has already been processed.' });
        });
        return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };
    }

    const affectedFilePaths = operations.reduce<string[]>((acc, op) => {
        if (op.type === 'rename') {
            acc.push(op.from, op.to);
        } else {
            acc.push(op.path);
        }
        return acc.filter((v, i, a) => a.indexOf(v) === i); // unique paths
    }, []);

    let snapshot: FileSnapshot = {};
    const scriptResults: ScriptResult[] = [];

    const preCommand = config.patch.scripts.pre;
    if (preCommand) {
        yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'active' } };
        if (useReviewStore.getState().isSkipping) {
            yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'skipped', details: 'Skipped by user' } };
            useReviewStore.getState().actions.resetSkip();
        } else {
            const preResult = await ShellService.executeShellCommand(preCommand);
            if (preResult.exitCode !== 0) {
                const details = `Pre-command failed with code ${preResult.exitCode}. Stderr: ${preResult.stderr}`;
                yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'failed', details } };
                return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates: new Map() };
            }
            yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'done' } };
        }
    } else {
        yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'done', details: 'No command configured' } };
    }

    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates: new Map() };

    try {
        // 1. Take Snapshot
        yield { type: 'UPDATE_STEP', payload: { id: 'snapshot', status: 'active' } };
        snapshot = await FileSystemService.createSnapshot(affectedFilePaths);

        const stateFile: StateFile = {
            uuid,
            projectId: config.projectId,
            createdAt: new Date().toISOString(),
            approved: false,
            gitCommitMsg: message,
            promptSummary: prompt,
            reasoning: reasoning?.split('\n') ?? [],
            operations,
            snapshot,
        };
        await PersistenceService.writePendingState(stateFile);

        yield { type: 'UPDATE_STEP', payload: { id: 'snapshot', status: 'done' } };
        if (useReviewStore.getState().isCancelling) {
            throw new Error('Operation cancelled by user');
        }

        // 2. Apply in-memory
        yield { type: 'UPDATE_STEP', payload: { id: 'memory', status: 'active' } };
        const originalFiles = new Map<string, string | null>();
        affectedFilePaths.forEach(p => originalFiles.set(p, snapshot[p] ?? null));

        const result = await applyOperationsCore(operations, originalFiles);

        if (!result.success) {
            throw new Error(`In-memory patch failed: ${result.error}`);
        }
        const { newFileStates } = result;

        // Add substeps for UI
        for (const op of operations) {
            const opPath = op.type === 'rename' ? op.to : op.path;
            yield { type: 'ADD_SUBSTEP', payload: { parentId: 'memory', substep: { id: opPath, title: `Applying to ${opPath}`, status: 'pending' } } };
        }

        // Mark substeps as done and calculate line changes
        for (const op of operations) {
            const stats = calculateLineChangesCore(op, originalFiles, newFileStates);
            const opPath = op.type === 'rename' ? op.to : op.path;
            let title = '';
            switch (op.type) {
                case 'write': title = `write: ${op.path} (+${stats.added}/-${stats.removed})`; break;
                case 'delete': title = `delete: ${op.path}`; break;
                case 'rename': title = `rename: ${op.from} -> ${op.to}`; break;
            }
            yield { type: 'UPDATE_SUBSTEP', payload: { parentId: 'memory', substepId: opPath, status: 'done', title } };
        }
        yield { type: 'UPDATE_STEP', payload: { id: 'memory', status: 'done' } };
        if (useReviewStore.getState().isCancelling) throw new Error('Operation cancelled by user');

        // 3. Write to Disk
        yield { type: 'UPDATE_STEP', payload: { id: 'disk', status: 'active' } };
        await FileSystemService.applyFileSystemChanges(operations, originalFiles, newFileStates);
        yield { type: 'UPDATE_STEP', payload: { id: 'disk', status: 'done' } };
        if (useReviewStore.getState().isCancelling) throw new Error('Operation cancelled by user');

        // 4. Post-command
        const postCommand = config.patch.scripts.post;
        if (postCommand) {
            yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'active' } };

            if (useReviewStore.getState().isSkipping) {
                yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'skipped', details: 'Skipped by user' } };
                useReviewStore.getState().actions.resetSkip();
            } else {
                const startTime = Date.now();
                const postResult = await ShellService.executeShellCommand(postCommand);
                const duration = (Date.now() - startTime) / 1000;
                scriptResults.push({ command: postCommand, success: postResult.exitCode === 0, duration, summary: postResult.exitCode === 0 ? 'Success' : `Failed (code ${postResult.exitCode})`, output: `${postResult.stdout}\n${postResult.stderr}`.trim() });

                if (postResult.exitCode !== 0) {
                    throw new Error(`Post-command failed with exit code ${postResult.exitCode}. Stderr: ${postResult.stderr}`);
                }
                yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'done' } };
            }
        } else {
            yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'done', details: 'No command configured' } };
        }
        if (useReviewStore.getState().isCancelling) throw new Error('Operation cancelled by user');

        // 5. Linter
        const linterCommand = config.patch.linter;
        if (linterCommand.command) {
            yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'active' } };
            const startTime = Date.now();
            const errorCount = await ShellService.getErrorCount(linterCommand.command);
            const duration = (Date.now() - startTime) / 1000;
            scriptResults.push({ command: linterCommand.command, success: errorCount === 0, duration, summary: `${errorCount} error(s) found`, output: `Linter found ${errorCount} problems.` });
            yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'done', details: `${errorCount} error(s) found` } };
        } else {
            yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'done', details: 'No command configured' } };
        }

        const fileReviewStates = new Map();
        transaction.files?.forEach(file => {
            fileReviewStates.set(file.id, { status: 'APPROVED' });
        });

        return { patchStatus: 'SUCCESS', fileReviewStates, scriptResults };

    } catch (error) {
        const errorMessage = getErrorMessage(error);
        LoggerService.error(`Patch application failed: ${errorMessage}`);

        await PersistenceService.deletePendingState(transaction.id);
        // Rollback filesystem changes
        if (Object.keys(snapshot).length > 0) {
            try {
                await FileSystemService.restoreSnapshot(snapshot);
            } catch (restoreError) {
                LoggerService.error(`FATAL: Rollback failed: ${getErrorMessage(restoreError)}`);
            }
        }

        // Update UI state to reflect failure
        const steps = useReviewStore.getState().applySteps;
        const activeStep = steps.find(s => s.status === 'active');
        if (activeStep) {
            yield { type: 'UPDATE_STEP', payload: { id: activeStep.id, status: 'failed', details: errorMessage } };
            const activeIndex = steps.findIndex(s => s.id === activeStep.id);
            for (let i = activeIndex + 1; i < steps.length; i++) {
                const step = steps[i];
                if (step) {
                    yield { type: 'UPDATE_STEP', payload: { id: step.id, status: 'skipped', details: 'Skipped due to previous failure' } };
                }
            }
        }
        
        const fileReviewStates = new Map();
        transaction.files?.forEach(file => {
             fileReviewStates.set(file.id, { status: 'FAILED', error: 'Patch application process failed' });
        });

        return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates, scriptResults: [] };
    }
}

export const PatchService = {
    applyPatch,
};