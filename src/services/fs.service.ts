import { promises as fs } from 'fs';
import * as path from 'path';
import type { FileOperation, FileSnapshot } from 'relaycode-core';
import { getErrorMessage, isEnoentError } from '../utils/errors';

// --- File I/O ---

const readFileContent = async (filePath: string, cwd: string = process.cwd()): Promise<string | null> => {
  try {
    const absolutePath = path.resolve(cwd, filePath);
    const stats = await fs.stat(absolutePath);
    if (stats.isDirectory()) {
      return null; // Path is a directory, not a file
    }
    return await fs.readFile(absolutePath, 'utf-8');
  } catch (error) {
    if (isEnoentError(error)) {
      return null; // File doesn't exist
    }
    throw error;
  }
};

const writeFileContent = async (filePath: string, content: string, cwd: string = process.cwd()): Promise<void> => {
  const sanitizedPath = filePath.replace(/[/\\]+$/, '');
  if (!sanitizedPath) {
    // eslint-disable-next-line no-console
    console.warn(`Invalid file path (points to root directory): ${filePath}. Skipping.`);
    return;
  }
  const absolutePath = path.resolve(cwd, sanitizedPath);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, content, 'utf-8');
};

const deleteFile = async (filePath: string, cwd: string = process.cwd()): Promise<void> => {
  try {
    await fs.unlink(path.resolve(cwd, filePath));
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && ((error as Error & { code: string }).code === 'ENOENT' || (error as Error & { code: string }).code === 'ENOTDIR')) {
      // File already deleted or is a directory, which is fine for an unlink operation.
      return;
    }
    throw error;
  }
};

// --- Renaming ---

const safeRename = async (fromPath: string, toPath:string): Promise<void> => {
    try {
        await fs.rename(fromPath, toPath);
    } catch (error: unknown) {
        if (error instanceof Error && 'code' in error && (error as Error & { code: string }).code === 'EXDEV') {
            await fs.copyFile(fromPath, toPath);
            await fs.unlink(fromPath);
        } else {
            throw error;
        }
    }
};

const renameFile = async (fromPath: string, toPath: string, cwd: string = process.cwd()): Promise<void> => {
  const fromAbsolutePath = path.resolve(cwd, fromPath);
  const toAbsolutePath = path.resolve(cwd, toPath);
  await fs.mkdir(path.dirname(toAbsolutePath), { recursive: true });
  await safeRename(fromAbsolutePath, toAbsolutePath);
};

// --- Directory Cleanup ---

const isDirectoryEmpty = async (dirPath: string): Promise<boolean> => {
  try {
    const files = await fs.readdir(dirPath);
    return files.length === 0;
  } catch (error) {
    return false;
  }
};

const removeEmptyParentDirectories = async (dirPath: string, rootDir: string): Promise<void> => {
  if (!dirPath.startsWith(rootDir) || dirPath === rootDir) {
    return;
  }

  try {
    const isEmpty = await isDirectoryEmpty(dirPath);
    if (isEmpty) {
      await fs.rmdir(dirPath);
      await removeEmptyParentDirectories(path.dirname(dirPath), rootDir);
    }
  } catch (error: unknown) {
    if (!(error instanceof Error && 'code' in error &&
        ((error as Error & { code: string }).code === 'ENOENT' || (error as Error & { code: string }).code === 'ENOTDIR'))) {
      // eslint-disable-next-line no-console
      console.warn(`Failed to clean up directory ${dirPath}:`, getErrorMessage(error));
    }
  }
};

// --- Snapshot Management ---

const createSnapshot = async (filePaths: string[], cwd: string = process.cwd()): Promise<FileSnapshot> => {
  const snapshot: FileSnapshot = {};
  await Promise.all(
    filePaths.map(async (filePath) => {
      snapshot[filePath] = await readFileContent(filePath, cwd);
    }),
  );
  return snapshot;
};

const restoreSnapshot = async (snapshot: FileSnapshot, cwd: string = process.cwd()): Promise<void> => {
  const projectRoot = path.resolve(cwd);
  const entries = Object.entries(snapshot);
  const directoriesToClean = new Set<string>();
  const restoreErrors: { path: string, error: unknown }[] = [];

  await Promise.all(entries.map(async ([filePath, content]) => {
      const fullPath = path.resolve(cwd, filePath);
      try {
        if (content === null) {
          await deleteFile(filePath, cwd);
          directoriesToClean.add(path.dirname(fullPath));
        } else {
          await writeFileContent(filePath, content, cwd);
        }
      } catch (error) {
        restoreErrors.push({ path: filePath, error });
      }
  }));

  const sortedDirs = Array.from(directoriesToClean)
    .sort((a, b) => b.split(path.sep).length - a.split(path.sep).length);

  for (const dir of sortedDirs) {
    await removeEmptyParentDirectories(dir, projectRoot);
  }

  if (restoreErrors.length > 0) {
    const errorSummary = restoreErrors
      .map(e => `  - ${e.path}: ${getErrorMessage(e.error)}`)
      .join('\n');
    throw new Error(`Rollback failed for ${restoreErrors.length} file(s):\n${errorSummary}`);
  }
};

const applyFileSystemChanges = async (
  operations: FileOperation[],
  originalFiles: Map<string, string | null>,
  newFileStates: Map<string, string | null>,
  cwd = process.cwd(),
): Promise<{ path: string; error: string }[]> => {
  const failures: { path: string; error: string }[] = [];

  // To correctly handle renames, we process rename operations first.
  const renameOps = operations.filter((op): op is Extract<FileOperation, {type: 'rename'}> => op.type === 'rename');
  for (const op of renameOps) {
    try {
      await renameFile(op.from, op.to, cwd);
    } catch (e) {
      failures.push({ path: op.from, error: getErrorMessage(e) });
    }
  }

  // Apply writes and deletes, which can be done in parallel.
  const fsPromises: { path: string; promise: Promise<void> }[] = [];
  const allPaths = new Set([...Array.from(originalFiles.keys()), ...Array.from(newFileStates.keys())]);
  const renamedFromPaths = new Set(renameOps.map(op => op.from));

  for (const path of Array.from(allPaths)) {
    if (renamedFromPaths.has(path)) continue; // This path was a source of a rename, it's already handled.

    const oldContent = originalFiles.get(path);
    const newContent = newFileStates.get(path);

    if (oldContent !== newContent) {
        if (newContent == null) { // == null checks for both null and undefined
            fsPromises.push({ path, promise: deleteFile(path, cwd) });
        } else {
            fsPromises.push({ path, promise: writeFileContent(path, newContent, cwd) });
        }
    }
  }

  const results = await Promise.allSettled(fsPromises.map(p => p.promise));
  results.forEach((result, index) => {
    if (result.status === 'rejected') {
        failures.push({
            path: fsPromises[index]!.path,
            error: getErrorMessage(result.reason),
        });
    }
  });
  return failures;
};

export const FileSystemService = {
    readFileContent,
    writeFileContent,
    deleteFile,
    renameFile,
    removeEmptyParentDirectories,
    createSnapshot,
    restoreSnapshot,
    applyFileSystemChanges,
};