import { LoggerService } from './logger.service';
import { spawn } from 'child_process';
import { promises as fs } from 'fs';
import * as path from 'path';

/**
 * Service for opening files in the user's default editor.
 * Supports various platforms and editors with fallback to basic file opening.
 */
const openFileInEditor = async (filePath: string): Promise<void> => {
    try {
        LoggerService.debug(`Opening file in editor: ${filePath}`);

        // Ensure the file exists before trying to open it
        try {
            await fs.access(filePath);
        } catch (error) {
            LoggerService.warn(`File does not exist, creating empty file: ${filePath}`);
            // Create the directory structure if it doesn't exist
            await fs.mkdir(path.dirname(filePath), { recursive: true });
            // Create an empty file
            await fs.writeFile(filePath, '');
        }

        // Determine the appropriate command based on platform and available editors
        const platform = process.platform;
        let editorProcess: ReturnType<typeof spawn>;

        if (platform === 'win32') {
            // Windows: try common editors first, then fall back to start command
            const editors = [
                { check: 'code.cmd', command: 'code', args: [filePath] },
                { check: 'notepad.exe', command: 'notepad', args: [filePath] },
                { check: 'start', command: 'cmd', args: ['/c', 'start', '', filePath] }
            ];

            for (const editor of editors) {
                try {
                    if (editor.command === 'start') {
                        editorProcess = spawn(editor.command, editor.args, { shell: true, detached: true });
                    } else {
                        editorProcess = spawn(editor.command, editor.args, { detached: true });
                    }
                    editorProcess.unref(); // Don't wait for the process to exit
                    LoggerService.info(`Opened ${filePath} with ${editor.command}`);
                    return;
                } catch (error) {
                    LoggerService.debug(`Failed to open with ${editor.command}: ${error}`);
                    continue;
                }
            }

        } else if (platform === 'darwin') {
            // macOS: try common editors first, then fall back to open command
            const editors = [
                { check: 'code', command: 'code', args: [filePath] },
                { check: 'subl', command: 'subl', args: [filePath] },
                { check: 'mate', command: 'mate', args: [filePath] },
                { check: 'open', command: 'open', args: [filePath] }
            ];

            for (const editor of editors) {
                try {
                    editorProcess = spawn(editor.command, editor.args, { detached: true });
                    editorProcess.unref();
                    LoggerService.info(`Opened ${filePath} with ${editor.command}`);
                    return;
                } catch (error) {
                    LoggerService.debug(`Failed to open with ${editor.command}: ${error}`);
                    continue;
                }
            }

        } else {
            // Linux: try common editors first, then fall back to xdg-open
            const editors = [
                { check: 'code', command: 'code', args: [filePath] },
                { check: 'subl', command: 'subl', args: [filePath] },
                { check: 'gedit', command: 'gedit', args: [filePath] },
                { check: 'nano', command: 'nano', args: [filePath] },
                { check: 'vim', command: 'vim', args: [filePath] },
                { check: 'xdg-open', command: 'xdg-open', args: [filePath] }
            ];

            for (const editor of editors) {
                try {
                    editorProcess = spawn(editor.command, editor.args, { detached: true });
                    editorProcess.unref();
                    LoggerService.info(`Opened ${filePath} with ${editor.command}`);
                    return;
                } catch (error) {
                    LoggerService.debug(`Failed to open with ${editor.command}: ${error}`);
                    continue;
                }
            }
        }

        // If all else fails, try a generic approach
        throw new Error('No suitable editor found');

    } catch (error) {
        LoggerService.error(`Failed to open file in editor: ${error}`);
        throw new Error(`Unable to open file ${filePath} in editor: ${error}`);
    }
};

const getTransactionYamlPath = (transactionHash: string, cwd: string = process.cwd()): string => {
    return path.join(cwd, '.relay/transactions', `${transactionHash}.yml`);
};

export const EditorService = {
    openFileInEditor,
    getTransactionYamlPath,
};