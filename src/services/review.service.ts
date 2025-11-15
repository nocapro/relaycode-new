import { useTransactionStore } from '../stores/transaction.store';
import { useNotificationStore } from '../stores/notification.store';
import type { Transaction, FileItem, FileReviewStatus } from '../types/domain.types';
import { PersistenceService } from './persistence.service';
import { useAppStore } from '../stores/app.store';
import { FileSystemService } from './fs.service';
import { LoggerService } from './logger.service';
import clipboard from 'clipboardy';

const generateBulkRepairPrompt = async (failedFiles: FileItem[]): Promise<string> => {
    const fileContents: string[] = [];

    // Try to get real file content for each failed file
    for (const file of failedFiles) {
        try {
            const content = await FileSystemService.readFileContent(file.path);
            const originalContent = content || '// File content could not be read';
            fileContents.push(`--- FILE: ${file.path} ---
Strategy: ${file.strategy || 'replace'}

ORIGINAL CONTENT:
---
${originalContent}
---

FAILED PATCH:
---
${file.diff || '// No diff available'}
---
`);
        } catch (error) {
            LoggerService.warn(`Could not read file ${file.path} for repair prompt: ${error}`);
            fileContents.push(`--- FILE: ${file.path} ---
Strategy: ${file.strategy || 'replace'}
Error: Could not read original content (${error})

ORIGINAL CONTENT:
---
// File could not be read
---

FAILED PATCH:
---
${file.diff || '// No diff available'}
---
`);
        }
    }

    return `The previous patch failed to apply to MULTIPLE files. Please generate a new, corrected patch that addresses all the files listed below.

IMPORTANT: The response MUST contain a complete code block for EACH file that needs to be fixed.

${fileContents.join('\n')}

Please analyze all failed files and provide a complete, corrected response.`;
};

const generateHandoffPrompt = (
    transaction: Transaction,
    fileReviewStates: Map<
        string, { status: FileReviewStatus; error?: string; details?: string }
    >,
): string => {
    const successfulFiles = (transaction.files || []).filter(f => fileReviewStates.get(f.id)?.status === 'APPROVED');
    const failedFiles = (transaction.files || []).filter(f => ['FAILED', 'REJECTED'].includes(fileReviewStates.get(f.id)?.status || ''));

    return `I am handing off a failed automated code transaction to you. Your task is to act as my programming assistant and complete the planned changes.

The full plan for this transaction is detailed in the YAML file located at: .relay/transactions/${transaction.hash}.yml. Please use this file as your primary source of truth for the overall goal.

Here is the current status of the transaction:

--- TRANSACTION SUMMARY ---
Goal: ${transaction.message}
Reasoning:
${transaction.reasoning || ''}

--- CURRENT FILE STATUS ---
SUCCESSFUL CHANGES (already applied, no action needed):
${successfulFiles.map(f => `- MODIFIED: ${f.path}`).join('\n') || '  (None)'}

FAILED CHANGES (these are the files you need to fix):
${failedFiles.map(f => `- FAILED: ${f.path} (Error: ${fileReviewStates.get(f.id)?.error || 'Unknown error'})`).join('\n')}

Your job is to now work with me to fix the FAILED files and achieve the original goal of the transaction. Please start by asking me which file you should work on first.`;
};

const performHandoff = async (hash: string) => {
    // This is a bit of a hack to find the right transaction to update in the demo
    const txToUpdate = useTransactionStore.getState().transactions.find(tx => tx.hash === hash);
    if (txToUpdate) {
        await PersistenceService.updateStateFileStatus(txToUpdate.id, 'handoff');
        useTransactionStore.getState().actions.updateTransactionStatus(txToUpdate.id, 'HANDOFF');
    }

    useAppStore.getState().actions.showDashboardScreen();
};

// --- Prompts & Handoff (will be refactored later) ---
// The rest of the functions are kept for now to avoid breaking other parts of the UI,
// but their logic will be moved or replaced.

const generateSingleFileRepairPrompt = async (file: FileItem, error?: string): Promise<string> => {
    try {
        const content = await FileSystemService.readFileContent(file.path);
        const originalContent = content || '// File content could not be read';

        return `The patch failed to apply to ${file.path}. Please generate a corrected patch.

Error: ${error || 'Unknown error'}
Strategy: ${file.strategy || 'replace'}

ORIGINAL CONTENT:
---
${originalContent}
---

FAILED PATCH:
---
${file.diff || '// No diff available'}
---

Please provide a corrected patch that addresses the error.`;
    } catch (readError) {
        LoggerService.warn(`Could not read file ${file.path} for repair prompt: ${readError}`);
        return `The patch failed to apply to ${file.path}. Please generate a corrected patch.

Error: ${error || 'Unknown error'}
Strategy: ${file.strategy || 'replace'}
Note: Could not read original file content (${readError})

ORIGINAL CONTENT:
---
// File could not be read
---

FAILED PATCH:
---
${file.diff || '// No diff available'}
---

Please provide a corrected patch that addresses the error.`;
    }
};

const tryRepairFile = async (file: FileItem, error?: string): Promise<FileItem> => {
    try {
        const prompt = await generateSingleFileRepairPrompt(file, error);

        // Copy to clipboard using the real clipboard library
        await clipboard.write(prompt);

        // Show success notification
        useNotificationStore.getState().actions.show({
            type: 'success',
            title: 'Copied Repair Prompt',
            message: `A repair prompt for ${file.path} has been copied to your clipboard.`,
        });

        return file;
    } catch (clipboardError) {
        LoggerService.error(`Failed to copy repair prompt to clipboard: ${clipboardError}`);

        // Show error notification
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Clipboard Error',
            message: `Failed to copy repair prompt to clipboard: ${clipboardError}`,
        });

        return file;
    }
};

const generateSingleFileInstructPrompt = async (file: FileItem, transaction: Transaction): Promise<string> => {
    try {
        const content = await FileSystemService.readFileContent(file.path);
        const originalContent = content || '// File content could not be read';

        return `The user REJECTED the last proposed change for the file \`${file.path}\`.

The original high-level goal was:
---
${transaction.prompt || transaction.message}
---

The rejected change was:
---
${file.diff || '// No diff available'}
---

The current file content is:
---
${originalContent}
---

Please provide an alternative solution for \`${file.path}\` that still accomplishes the original goal.
The response MUST be a complete, corrected patch for this file.`;
    } catch (readError) {
        LoggerService.warn(`Could not read file ${file.path} for instruct prompt: ${readError}`);
        return `The user REJECTED the last proposed change for the file \`${file.path}\`.

The original high-level goal was:
---
${transaction.prompt || transaction.message}
---

The rejected change was:
---
${file.diff || '// No diff available'}
---

Note: Could not read current file content (${readError})

Please provide an alternative solution for \`${file.path}\` that still accomplishes the original goal.
The response MUST be a complete, corrected patch for this file.`;
    }
};

const tryInstructFile = async (file: FileItem, transaction: Transaction): Promise<void> => {
    try {
        const prompt = await generateSingleFileInstructPrompt(file, transaction);

        // Copy to clipboard using the real clipboard library
        await clipboard.write(prompt);

        // Show success notification
        useNotificationStore.getState().actions.show({
            type: 'success',
            title: 'Copied Instruction Prompt',
            message: `An instruction prompt for ${file.path} has been copied to your clipboard.`,
        });
    } catch (error) {
        LoggerService.error(`Failed to generate instruction prompt for ${file.path}: ${error}`);
        // Show error notification
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Instruction Prompt Error',
            message: `Failed to generate instruction prompt for ${file.path}: ${error}`,
        });
    }
};

const generateBulkInstructPrompt = async (rejectedFiles: FileItem[], transaction: Transaction): Promise<string> => {
    const fileContents: string[] = [];

    // Try to get real file content for each rejected file
    for (const file of rejectedFiles) {
        try {
            const content = await FileSystemService.readFileContent(file.path);
            const originalContent = content || '// File content could not be read';
            fileContents.push(`--- FILE: ${file.path} ---\nStrategy: ${file.strategy || 'replace'}\n\nORIGINAL CONTENT:\n---\n${originalContent}\n---\n\nREJECTED PATCH:\n---\n${file.diff || '// No diff available'}\n---\n`);
        } catch (error) {
            LoggerService.warn(`Could not read file ${file.path} for bulk instruct prompt: ${error}`);
            fileContents.push(`--- FILE: ${file.path} ---\nStrategy: ${file.strategy || 'replace'}\nError: Could not read original content (${error})\n\nORIGINAL CONTENT:\n---\n// File could not be read\n---\n\nREJECTED PATCH:\n---\n${file.diff || '// No diff available'}\n---\n`);
        }
    }

    const prompt = `The user has rejected changes in multiple files for the goal: "${transaction.message}".

The rejected files are:
${rejectedFiles.map(f => `- ${f.path}`).join('\n')}

${fileContents.join('\n')}

Please provide alternative solutions for ALL the rejected files that still accomplish the original goal. The response MUST contain a complete, corrected patch for EACH file that needs to be fixed.`;

    // Copy to clipboard using the real clipboard library
    try {
        await clipboard.write(prompt);
        useNotificationStore.getState().actions.show({
            type: 'success',
            title: 'Copied to Clipboard',
            message: `Copied bulk instruction prompt for ${rejectedFiles.length} files.`,
            duration: 3,
        });
    } catch (clipboardError) {
        LoggerService.error(`Failed to copy bulk instruct prompt to clipboard: ${clipboardError}`);
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Clipboard Error',
            message: `Failed to copy bulk instruct prompt to clipboard: ${clipboardError}`,
        });
    }

    return prompt;
};

export const ReviewService = {
    generateBulkRepairPrompt,
    generateBulkInstructPrompt,
    generateHandoffPrompt,
    performHandoff,
    generateSingleFileRepairPrompt,
    tryRepairFile,
    generateSingleFileInstructPrompt,
    tryInstructFile,
};