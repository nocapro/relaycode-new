import type { Transaction, ScriptResult, FileReviewStatus } from '../types/domain.types';
import type { ApplyUpdate, SimulationResult } from '../stores/review.store';
import { FileSystemService } from './fs.service';
import { applyOperations as applyOperationsCore, type FileSnapshot, type StateFile } from 'relaycode-core';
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
    const fileReviewStates = new Map<string, { status: FileReviewStatus; error?: string }>();

    if (await PersistenceService.hasBeenProcessed(uuid)) {
        yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'skipped', details: `Transaction ${uuid} has already been processed.` } };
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
        await new Promise(resolve => setTimeout(resolve, 800)); // Give user time to see the step
        if (useReviewStore.getState().isSkipping) {
            yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'skipped', details: 'Skipped by user' } };
            useReviewStore.getState().actions.resetSkip();
        } else {
            const preResult = await ShellService.executeShellCommand(preCommand);
            if (preResult.exitCode !== 0) {
                const details = `Pre-command failed with code ${preResult.exitCode}. Stderr: ${preResult.stderr}`;
                yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'failed', details } };
                transaction.files?.forEach(f => fileReviewStates.set(f.id, { status: 'FAILED', error: details }));
                return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };
            }
            yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'done' } };
        }
    } else {
        yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 500));
        yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'done', details: 'No command configured' } };
    }

    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates: new Map() };

    try { // 1. Take Snapshot
        yield { type: 'UPDATE_STEP', payload: { id: 'snapshot', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 600));
        snapshot = await FileSystemService.createSnapshot(affectedFilePaths);
        yield { type: 'UPDATE_STEP', payload: { id: 'snapshot', status: 'done' } };
    } catch (error) {
        const errorMessage = getErrorMessage(error);
        LoggerService.error(`Patch application failed during snapshot: ${errorMessage}`);
        yield { type: 'UPDATE_STEP', payload: { id: 'snapshot', status: 'failed', details: errorMessage } };
        transaction.files?.forEach(f => fileReviewStates.set(f.id, { status: 'FAILED', error: errorMessage }));
        return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };
    }

    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };

    const stateFile: StateFile = {
        uuid,
        projectId: config.projectId,
        createdAt: new Date().toISOString(), approved: false,
        gitCommitMsg: message, promptSummary: prompt,
        reasoning: reasoning?.split('\n') ?? [], operations, snapshot,
    };
    await PersistenceService.writePendingState(stateFile);

    // 2. Apply in-memory
    yield { type: 'UPDATE_STEP', payload: { id: 'memory', status: 'active' } };
    await new Promise(resolve => setTimeout(resolve, 800));
    const originalFiles = new Map<string, string | null>();
    affectedFilePaths.forEach(p => originalFiles.set(p, snapshot[p] ?? null));
    const result = await applyOperationsCore(operations, originalFiles);

    if (!result.success) {
        yield { type: 'UPDATE_STEP', payload: { id: 'memory', status: 'failed', details: result.error } };
        transaction.files?.forEach(file => fileReviewStates.set(file.id, { status: 'FAILED', error: result.error || 'In-memory patch application failed' }));
        // Note: We don't run scripts if memory patch fails, as nothing was written to disk.
        return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates, scriptResults };
    }
    const { newFileStates } = result;

    for (const op of operations) {
        const opPath = op.type === 'rename' ? op.to : op.path;
        await new Promise(resolve => setTimeout(resolve, 200)); // Small delay between each file
        yield { type: 'ADD_SUBSTEP', payload: { parentId: 'memory', substep: { id: opPath, title: `Applying to ${opPath}`, status: 'done' } } };
    }
    await new Promise(resolve => setTimeout(resolve, 400));
    yield { type: 'UPDATE_STEP', payload: { id: 'memory', status: 'done' } };
    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };

    // 3. Write to Disk
    yield { type: 'UPDATE_STEP', payload: { id: 'disk', status: 'active' } };
    await new Promise(resolve => setTimeout(resolve, 800));
    const diskFailures = await FileSystemService.applyFileSystemChanges(operations, originalFiles, newFileStates);
    const failedPaths = new Set(diskFailures.map(f => f.path));

    for (const file of transaction.files || []) {
        const match = transaction.operations?.find(op => (op.type === 'rename' ? op.to : op.path) === file.path);
        const originalPath = match?.type === 'rename' ? match.from : file.path;

        if (failedPaths.has(file.path) || failedPaths.has(originalPath)) {
            const failure = diskFailures.find(f => f.path === file.path || f.path === originalPath);
            fileReviewStates.set(file.id, { status: 'FAILED', error: failure?.error || 'Disk write failed' });
        } else {
            // Files are applied to disk and default to approved (kept)
            // User can toggle to rejected if they want to revert specific files
            fileReviewStates.set(file.id, { status: 'APPROVED' });
        }
        // Add substeps for each file being written to disk
        const opPath = match?.type === 'rename' ? match.to : file.path;
        yield { type: 'ADD_SUBSTEP', payload: { parentId: 'disk', substep: { id: file.id, title: `Writing ${opPath}`, status: failedPaths.has(file.path) || failedPaths.has(originalPath) ? 'failed' : 'done' } } };
        await new Promise(resolve => setTimeout(resolve, 150)); // Small delay between each file write
    }

    await new Promise(resolve => setTimeout(resolve, 400));
    if (diskFailures.length > 0) {
        yield { type: 'UPDATE_STEP', payload: { id: 'disk', status: 'failed', details: `${diskFailures.length} file(s) failed to write` } };
    } else {
        yield { type: 'UPDATE_STEP', payload: { id: 'disk', status: 'done' } };
    }

    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };

    // 4. Post-command
    const postCommand = config.patch.scripts.post;
    if (postCommand) {
        yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 600));
        if (useReviewStore.getState().isSkipping) {
            yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'skipped', details: 'Skipped by user' } };
            useReviewStore.getState().actions.resetSkip();
        } else {
            const startTime = Date.now();
            const postResult = await ShellService.executeShellCommand(postCommand);
            const duration = (Date.now() - startTime) / 1000;
            const success = postResult.exitCode === 0;
            scriptResults.push({ command: postCommand, success, duration, summary: success ? 'Success' : `Failed (code ${postResult.exitCode})`, output: `${postResult.stdout}\n${postResult.stderr}`.trim() });
            const stepStatus = success ? 'done' : 'failed';
            const details = success ? undefined : `Failed with exit code ${postResult.exitCode}`;
            yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: stepStatus, details } };
        }
    } else {
        yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 400));
        yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'done', details: 'No command configured' } };
    }
    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };

    // 5. Linter
    const linterCommand = config.patch.linter;
    if (linterCommand.command) {
        yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 600));
        const startTime = Date.now();
        const errorCount = await ShellService.getErrorCount(linterCommand.command);
        const duration = (Date.now() - startTime) / 1000;
        scriptResults.push({ command: linterCommand.command, success: errorCount === 0, duration, summary: `${errorCount} error(s) found`, output: `Linter found ${errorCount} problems.` });
        yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'done', details: `${errorCount} error(s) found` } };
    } else {
        yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 400));
        yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'done', details: 'No command configured' } };
    }

    const hasFileFailures = Array.from(fileReviewStates.values()).some(s => s.status === 'FAILED');
    const hasScriptFailures = scriptResults.some(s => !s.success);
    const overallStatus = hasFileFailures || hasScriptFailures ? 'PARTIAL_FAILURE' : 'SUCCESS';

    return { patchStatus: overallStatus, fileReviewStates, scriptResults };
}

export const PatchService = {
    applyPatch,
};