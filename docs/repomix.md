# Directory Structure
```
docs/
  relaycode-tui/
    review-processing-screen.readme.md
relaycode.old/
  packages/
    relaycode-core/
      src/
        constants.ts
        index.ts
        logger.ts
        parser.ts
        patch.ts
        types.ts
  src/
    commands/
      apply.ts
    core/
      db.ts
      state.ts
      transaction.ts
    utils/
      fs.ts
      shell.ts
    index.ts
  package.json
  tsconfig.json
src/
  components/
    ReviewProcessingScreen.tsx
    ReviewScreen.tsx
    SettingsScreen.tsx
  constants/
    review.constants.ts
  data/
    mocks.ts
  hooks/
    useDebugLogScreen.tsx
    useDebugMenu.tsx
    useReviewProcessingScreen.tsx
    useReviewScreen.tsx
  services/
    clipboard.service.ts
    fs.service.ts
    init.service.ts
    logger.service.ts
    patch.service.ts
    persistence.service.ts
    review.service.ts
    shell.service.ts
    transaction.service.ts
  stores/
    app.store.ts
    detail.store.ts
    review.store.ts
    transaction.store.ts
  types/
    domain.types.ts
  utils/
    errors.ts
eslint.config.js
index.tsx
package.json
tsconfig.json
```

# Files

## File: relaycode.old/packages/relaycode-core/src/constants.ts
````typescript
export const DELETE_FILE_MARKER = '//TODO: delete this file';
export const RENAME_FILE_OPERATION = 'rename-file';
````

## File: relaycode.old/packages/relaycode-core/src/index.ts
````typescript
export * from './types';
export * from './constants';
export * from './parser';
export * from './patch';
export * from './logger';

export const __LAST_MODIFIED__ = '2025-09-20 10:59:05';
````

## File: relaycode.old/packages/relaycode-core/src/logger.ts
````typescript
// A simple logger for debugging within the core package.
// To enable debug logs, set LOG_LEVEL=debug in the environment.
const levels = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
};
type LogLevelName = keyof typeof levels;

const isValidLogLevel = (level: string): level is LogLevelName => {
    return level in levels;
}

const getLogLevel = (): LogLevelName => {
    const envLogLevel = process.env.LOG_LEVEL?.toLowerCase() || 'info';
    return isValidLogLevel(envLogLevel) ? envLogLevel : 'info';
}

let currentLogLevelName: LogLevelName = getLogLevel();
let currentLevel = levels[currentLogLevelName];

type Logger = {
  setLevel: (level: LogLevelName) => void;
  debug: (...args: any[]) => void;
  info: (...args: any[]) => void;
  warn: (...args: any[]) => void;
  error: (...args: any[]) => void;
};

const log = (level: number, prefix: string, ...args: any[]) => {
  if (level >= currentLevel) {
    if (level === levels.debug) {
        // eslint-disable-next-line no-console
        console.log(`\x1b[90m${prefix}\x1b[0m`, ...args); // Gray for debug
    } else {
        // eslint-disable-next-line no-console
        console.log(prefix, ...args);
    }
  }
};

export const logger: Logger = {
  setLevel: (level: LogLevelName) => {
      if (isValidLogLevel(level)) {
        currentLogLevelName = level;
        currentLevel = levels[level];
      }
  },
  debug: (...args: any[]) => log(levels.debug, '[DEBUG]', ...args),
  info: (...args: any[]) => log(levels.info, '[INFO]', ...args),
  warn: (...args: any[]) => log(levels.warn, '[WARN]', ...args),
  error: (...args: any[]) => log(levels.error, '[ERROR]', ...args),
};
````

## File: relaycode.old/packages/relaycode-core/src/parser.ts
````typescript
import yaml from 'js-yaml';
import { logger } from './logger';
import { z } from 'zod';
import {
  ControlYamlSchema,
  ParsedLLMResponseSchema,
  PatchStrategySchema,
} from './types';
import type {
  FileOperation,
  ParsedLLMResponse,
  PatchStrategy,
} from './types';
import {
  DELETE_FILE_MARKER,
  RENAME_FILE_OPERATION
} from './constants';

const CODE_BLOCK_REGEX = /```(?:\w+)?\s*([^\r\n]*?)\r?\n([\s\S]*?)```/g;

type ParsedHeader = {
  filePath: string;
  patchStrategy: PatchStrategy | null;
};

const parseCodeBlockHeader = (headerLine: string): ParsedHeader | null => {
  // This regex handles:
  // 1. A quoted file path, optionally followed by a strategy.
  // 2. An unquoted file path, optionally followed by a strategy.
  // It's more robust than splitting by space.
  const match = headerLine.match(/^(?:"([^"]+)"|(\S+))(?:\s+(\S+))?$/);

  if (!match) {
    // If the regex fails, it might be a path with spaces that isn't quoted.
    // The instructions say paths with spaces MUST be quoted, but we can be lenient.
    // We'll check if the last word is a strategy. If so, the rest is the path.
    const parts = headerLine.split(/\s+/);
    if (parts.length > 1) {
      const lastPart = parts[parts.length - 1]!;
      const parsedStrategy = PatchStrategySchema.safeParse(lastPart);
      if (parsedStrategy.success) {
        const filePath = parts.slice(0, -1).join(' ');
        return { filePath, patchStrategy: parsedStrategy.data };
      }
    }
    // Otherwise, assume the whole line is a file path with no strategy.
    return headerLine.trim() ? { filePath: headerLine.trim(), patchStrategy: null } : null;
  }

  const filePath = match[1] || match[2]; // Group 1 is quoted, group 2 is unquoted.
  if (!filePath) return null;

  const strategyStr = match[3] || '';
  if (strategyStr) {
    const parsedStrategy = PatchStrategySchema.safeParse(strategyStr);
    if (!parsedStrategy.success) {
      return null; // Explicit but invalid strategy
    }
    return { filePath, patchStrategy: parsedStrategy.data };
  }

  return { filePath, patchStrategy: null }; // No strategy provided
};

const inferPatchStrategy = (content: string, providedStrategy: PatchStrategy | null): PatchStrategy => {
  if (providedStrategy) return providedStrategy;
  if (/^<<<<<<< SEARCH\s*$/m.test(content) && content.includes('>>>>>>> REPLACE')) return 'search-replace';
  if (content.startsWith('--- ') && content.includes('+++ ') && content.includes('@@')) return 'standard-diff';
  return 'replace';
};

const extractAndParseYaml = (rawText: string) => {
  // Strategy 1: Find all fenced YAML blocks and try to parse the last one.
  const yamlBlockMatches = [...rawText.matchAll(/```\s*(?:yaml|yml)[\r\n]([\s\S]+?)```/gi)];

  if (yamlBlockMatches.length > 0) {
    const lastMatch = yamlBlockMatches[yamlBlockMatches.length - 1]!;
    try {
      const yamlContent: unknown = yaml.load(lastMatch[1]!);
      const control = ControlYamlSchema.parse(yamlContent);
      // Success! This is our control block.
      const textWithoutYaml = rawText.substring(0, lastMatch.index) + rawText.substring(lastMatch.index! + lastMatch[0].length);
      return { control, textWithoutYaml: textWithoutYaml.trim() };
    } catch (e) {
      // The last block was not a valid control block.
      // We will now fall through to the non-fenced strategy, assuming the fenced block was just an example.
    }
  }

  // Strategy 2: Look for a non-fenced block at the end.
  const lines = rawText.trim().split('\n');
  let yamlStartIndex = -1;
  // Heuristic: project ID is required, so we look for that.
  const searchLimit = Math.max(0, lines.length - 20);
  for (let i = lines.length - 1; i >= searchLimit; i--) {
    if (lines[i]?.trim().match(/^projectId:/)) {
      yamlStartIndex = i;
      break;
    }
  }

  if (yamlStartIndex !== -1) {
    const yamlText = lines.slice(yamlStartIndex).join('\n');
    try {
      const yamlContent: unknown = yaml.load(yamlText);
      const control = ControlYamlSchema.parse(yamlContent);
      // Success!
      const textWithoutYaml = lines.slice(0, yamlStartIndex).join('\n');
      return { control, textWithoutYaml: textWithoutYaml.trim() };
    } catch (e) {
      // Non-fenced YAML block at the end was not a valid control block.
    }
  }

  // If both strategies fail, there's no valid control block.
  return { control: null, textWithoutYaml: rawText };
};

type ParsedCodeBlockResult =
  | { operation: FileOperation; fullMatch: string }
  | { ignoredReason: string; fullMatch: string };


const parseCodeBlock = (match: RegExpExecArray): ParsedCodeBlockResult | null => {
  const [fullMatch, rawHeader, rawContent] = match;
  let headerLine = (rawHeader || '').trim();

  // CRITICAL FIX: Do not strip the trailing newline. Preserve the raw content from the regex.
  const content = rawContent || '';

  logger.debug(`[parser] Matched block header: '${rawHeader}'`);
  logger.debug(`[parser] Raw content (JSON encoded):`, JSON.stringify(content));

  const commentIndex = headerLine.indexOf('//');
  if (commentIndex !== -1) {
    // If we find `//`, we assume what follows is the file path and optional strategy.
    headerLine = headerLine.substring(commentIndex + 2).trim();
    // This handles formats like `typescript // "path/to/my component.ts" standard-diff`.
  }

  if (headerLine.startsWith('//')) {
    headerLine = headerLine.substring(2).trim();
  }

  if (!headerLine) return null;

  if (headerLine === RENAME_FILE_OPERATION) {
    try {
      const { from, to } = z.object({ from: z.string().min(1), to: z.string().min(1) }).parse(JSON.parse(content));
      return { operation: { type: 'rename', from, to }, fullMatch };
    } catch (e) {
      return { ignoredReason: `Invalid JSON for rename operation: ${e instanceof Error ? e.message : String(e)}`, fullMatch };
    }
  }

  const parsedHeader = parseCodeBlockHeader(headerLine);
  if (!parsedHeader) {
    // If `parseCodeBlockHeader` returns null, it means the header is definitively malformed
    // (e.g., it contains an invalid strategy, or is a misplaced diff header like `--- file.ts`).
    return { ignoredReason: `Malformed code block header: "${headerLine}"`, fullMatch };
  }

  const { filePath } = parsedHeader;

  if (content.trim() === DELETE_FILE_MARKER) {
    return { operation: { type: 'delete', path: filePath }, fullMatch };
  }

  const patchStrategy = inferPatchStrategy(content, parsedHeader.patchStrategy);

  // CRITICAL FIX: Handle START/END markers and clean content for replace strategy
  let cleanContent = content;
  if (patchStrategy === 'replace') {
    // Remove START/END markers if present
    cleanContent = content.replace(/^\/\/ START\s*\r?\n/, '').replace(/\r?\n\/\/ END\s*$/, '');
    // Remove leading newline if present
    cleanContent = cleanContent.replace(/^\r?\n/, '');
    // Remove trailing newline if present (but preserve other whitespace)
    cleanContent = cleanContent.replace(/\r?\n$/, '');
  }

  if (patchStrategy === 'replace') {
    logger.debug(`[parser] Final 'replace' content (JSON encoded):`, JSON.stringify(cleanContent));
  }

  return {
    operation: { type: 'write', path: filePath, content: cleanContent, patchStrategy },
    fullMatch
  };
};

export const parseLLMResponse = (rawText: string): ParsedLLMResponse | null => {
  const { control, textWithoutYaml } = extractAndParseYaml(rawText);

  if (!control) {
    return null;
  }

  const operations: FileOperation[] = [];
  const ignoredBlocks: { reason: string }[] = [];
  const matchedBlocks: string[] = [];
  let match;

  while ((match = CODE_BLOCK_REGEX.exec(textWithoutYaml)) !== null) {
    const result = parseCodeBlock(match);
    if (result) {
      if ('operation' in result) {
        operations.push(result.operation);
      } else if ('ignoredReason' in result) {
        ignoredBlocks.push({ reason: result.ignoredReason });
      }
      matchedBlocks.push(result.fullMatch);
    }
  }

  if (operations.length === 0 && ignoredBlocks.length === 0) {
    return null; // No operations and nothing ignored, it's not for us.
  }

  let reasoningText = textWithoutYaml;
  for (const block of matchedBlocks) {
    reasoningText = reasoningText.replace(block, '');
  }
  const reasoning = reasoningText.split('\n').map(line => line.trim()).filter(Boolean);

  try {
    const parsedResponse = ParsedLLMResponseSchema.parse({ control, operations, reasoning, ignoredBlocks });
    return parsedResponse;
  } catch (e) {
    return null;
  }
};
````

## File: relaycode.old/packages/relaycode-core/src/patch.ts
````typescript
import type { FileOperation } from './types';
import { applyStandardDiff, applySearchReplace, type ApplyDiffResult } from 'apply-multi-diff';
import path from 'path';
import { logger } from './logger';

const patchStrategies = {
  'standard-diff': async (p: { originalContent: string; diffContent: string; }) => {
    const result = applyStandardDiff(p.originalContent, p.diffContent) as ApplyDiffResult;
    if (result.success) return { success: true, content: result.content };
    return { success: false, error: result.error.message };
  },
  'search-replace': async (p: { originalContent: string; diffContent: string; }) => {
    const result = applySearchReplace(p.originalContent, p.diffContent) as ApplyDiffResult;
    if (result.success) return { success: true, content: result.content };
    return { success: false, error: result.error.message };
  },
};

export type ApplyOperationsResult = 
    | { success: true; newFileStates: Map<string, string | null> }
    | { success: false; error: string };

const applyFileOperations = async (
    filePath: string,
    ops: (FileOperation & { type: 'write' | 'delete' })[],
    initialContent: string | null
): Promise<{ success: true, content: string | null } | { success: false, error: string }> => {
    let currentContent: string | null = initialContent;

    for (const op of ops) {
        if (op.type === 'delete') {
            if (currentContent === null) {
                return { success: false, error: `Cannot delete non-existent file: ${filePath}` };
            }
            currentContent = null;
            continue;
        }

        // It must be 'write'
        if (op.patchStrategy === 'replace') {
            currentContent = op.content;
        } else {
            const isNewFile = currentContent === null;
            if (isNewFile && op.patchStrategy === 'search-replace') {
                return { success: false, error: `Cannot use 'search-replace' on a new file: ${filePath}` };
            }

            try {
                const diffParams = {
                    originalContent: currentContent ?? '',
                    diffContent: op.content,
                };
                
                const patcher = patchStrategies[op.patchStrategy as keyof typeof patchStrategies];
                if (!patcher) {
                    return { success: false, error: `Unknown patch strategy: '${op.patchStrategy}'` };
                }
                
                const result = await patcher(diffParams);
                if (result.success) {
                    if (typeof result.content !== 'string') {
                        return { success: false, error: `Patch for ${filePath} succeeded but returned no content.` };
                    }
                    currentContent = result.content;
                } else {
                    return { success: false, error: `Patch failed for ${filePath}: ${result.error}` };
                }
            } catch (e) {
                const message = e instanceof Error ? e.message : String(e);
                return { success: false, error: `Error applying patch for ${filePath} with strategy '${op.patchStrategy}': ${message}` };
            }
        }
    }
    return { success: true, content: currentContent };
};

const findBestFileMatch = (targetPath: string, availablePaths: string[]): string | null => {
    const targetFileName = path.basename(targetPath);
    if (!targetFileName) return null;

    const candidates = availablePaths.filter(p => path.basename(p) === targetFileName);

    if (candidates.length === 0) return null;
    if (candidates.length === 1) return candidates[0] ?? null;

    const normalize = (p: string) => p.replace(/\\/g, '/');
    const targetSegments = normalize(targetPath).split('/').reverse();

    let bestCandidate: string | null = null;
    let highestScore = -1;

    for (const candidate of candidates) {
        const candidateSegments = normalize(candidate).split('/').reverse();
        let score = 0;
        const len = Math.min(targetSegments.length, candidateSegments.length);
        for (let i = 0; i < len; i++) {
            if (targetSegments[i] === candidateSegments[i]) {
                score++;
            } else {
                break;
            }
        }

        if (score > highestScore) {
            highestScore = score;
            bestCandidate = candidate;
        } else if (score === highestScore) {
            bestCandidate = null; // Ambiguous match
        }
    }
    return bestCandidate;
};

export const applyOperations = async (
    operations: FileOperation[],
    originalFiles: Map<string, string | null>
): Promise<ApplyOperationsResult> => {
    const fileStates = new Map<string, string | null>(originalFiles);

    // Step 1: Separate renames and handle them sequentially first.
    const renameOps = operations.filter((op): op is Extract<FileOperation, { type: 'rename' }> => op.type === 'rename');
    const otherOps = operations.filter((op): op is Extract<FileOperation, { type: 'write' | 'delete' }> => op.type !== 'rename');

    const pathMapping = new Map<string, string>(); // from -> to

    for (const op of renameOps) {
        const content = fileStates.get(op.from);
        if (content === undefined) {
            return { success: false, error: `Cannot rename non-existent or untracked file: ${op.from}` };
        }
        fileStates.set(op.from, null);
        fileStates.set(op.to, content);

        for (const [from, to] of pathMapping.entries()) {
            if (to === op.from) pathMapping.set(from, op.to);
        }
        pathMapping.set(op.from, op.to);
    }

    // Step 2: Remap paths in other operations based on the renames.
    let remappedOps = otherOps.map(op => {
        const newPath = pathMapping.get(op.path);
        return newPath ? { ...op, path: newPath } : op;
    });

    // Step 2.5: Fuzzy find missing paths for patch/delete operations.
    const availablePaths = Array.from(fileStates.keys()).filter((p): p is string => p !== null);
    remappedOps = remappedOps.map(op => {
        const fileExists = fileStates.has(op.path);
        
        // A 'replace' operation on a new file is a file creation, not a mistake to be corrected.
        const isPatchOrDelete = (op.type === 'write' && op.patchStrategy !== 'replace') || op.type === 'delete';
        
        if (!fileExists && isPatchOrDelete) {
            const bestMatch = findBestFileMatch(op.path, availablePaths);
            if (bestMatch) {
                logger.debug(`[patch] Fuzzy-matched '${op.path}' to '${bestMatch}'`);
                return { ...op, path: bestMatch };
            } else {
                 logger.debug(`[patch] Could not find a match for non-existent file: '${op.path}'`);
            }
        }
        return op;
    });

    // Step 3: Group operations by file path.
    const opsByFile = new Map<string, (FileOperation & { type: 'write' | 'delete' })[]>();
    for (const op of remappedOps) {
        if (!opsByFile.has(op.path)) opsByFile.set(op.path, []);
        opsByFile.get(op.path)!.push(op);
    }

    // Step 4: Apply operations for each file in parallel.
    const promises: Promise<void>[] = [];
    let firstError: string | null = null;

    for (const [filePath, fileOps] of opsByFile.entries()) {
        promises.push((async () => {
            const initialContent = fileStates.get(filePath) ?? null;
            const result = await applyFileOperations(filePath, fileOps, initialContent);
            if (firstError) return;
            
            if (result.success) {
                fileStates.set(filePath, result.content);
            } else if (!firstError) {
                firstError = result.error;
            }
        })());
    }

    await Promise.all(promises);

    if (firstError) return { success: false, error: firstError };
    return { success: true, newFileStates: fileStates };
};

const calculateLcsLength = (a: string[], b: string[]): number => {
    let s1 = a;
    let s2 = b;
    if (s1.length < s2.length) {
        [s1, s2] = [s2, s1];
    }
    const m = s1.length;
    const n = s2.length;
    
    const dp = Array(n + 1).fill(0);

    for (let i = 1; i <= m; i++) {
        let prev = 0;
        for (let j = 1; j <= n; j++) {
            const temp = dp[j];
            if (s1[i - 1] === s2[j - 1]) {
                dp[j] = prev + 1;
            } else {
                dp[j] = Math.max(dp[j], dp[j - 1]);
            }
            prev = temp;
        }
    }
    return dp[n];
};

export const calculateLineChanges = (
    op: FileOperation,
    originalFiles: Map<string, string | null>,
    newFiles: Map<string, string | null>
): { added: number; removed: number; difference: number } => {
    if (op.type === 'rename') {
        return { added: 0, removed: 0, difference: 0 };
    }
    const oldContent = originalFiles.get(op.path) ?? null;

    if (op.type === 'delete') {
        const oldLines = oldContent ? oldContent.split('\n') : [];
        return { added: 0, removed: oldLines.length, difference: oldLines.length };
    }
    
    const newContent = newFiles.get(op.path) ?? null;

    if (oldContent === newContent) return { added: 0, removed: 0, difference: 0 };

    const oldLines = oldContent?.split('\n') ?? [];
    const newLines = newContent?.split('\n') ?? [];

    if (oldContent === null || oldContent === '') {
        return { added: newLines.length, removed: 0, difference: newLines.length };
    }
    if (newContent === null || newContent === '') {
        return { added: 0, removed: oldLines.length, difference: oldLines.length };
    }
    
    const lcsLength = calculateLcsLength(oldLines, newLines);
    const added = newLines.length - lcsLength;
    const removed = oldLines.length - lcsLength;
    return { added, removed, difference: added + removed };
};
````

## File: relaycode.old/packages/relaycode-core/src/types.ts
````typescript
import { z } from 'zod';

export const LogLevelNameSchema = z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info');
export type LogLevelName = z.infer<typeof LogLevelNameSchema>;

// Schema for relaycode.config.json
const CoreConfigSchema = z.object({
  logLevel: LogLevelNameSchema,
  enableNotifications: z.boolean().default(true),
  watchConfig: z.boolean().default(true),
});

const WatcherConfigSchema = z.object({
  clipboardPollInterval: z.number().int().positive().default(2000),
  preferredStrategy: z.enum(['auto', 'replace', 'standard-diff', 'search-replace']).default('auto'),
  enableBulkProcessing: z.boolean().default(false),
  bulkSize: z.number().int().positive().default(5),
  bulkTimeout: z.number().int().positive().default(30000),
});

const PatchConfigSchema = z.object({
  approvalMode: z.enum(['auto', 'manual']).default('auto'),
  approvalOnErrorCount: z.number().int().min(0).default(0),
  linter: z.string().default('bun tsc --noEmit'),
  preCommand: z.string().default(''),
  postCommand: z.string().default(''),
  minFileChanges: z.number().int().min(0).default(0),
  maxFileChanges: z.number().int().min(1).optional(),
});

const GitConfigSchema = z.object({
  autoGitBranch: z.boolean().default(false),
  gitBranchPrefix: z.string().default('relay/'),
  gitBranchTemplate: z.enum(['uuid', 'gitCommitMsg']).default('gitCommitMsg'),
});

const BaseConfigSchema = z.object({
  projectId: z.string().min(1),
  core: CoreConfigSchema,
  watcher: WatcherConfigSchema,
  patch: PatchConfigSchema,
  git: GitConfigSchema,
});

export const ConfigSchema = BaseConfigSchema.deepPartial().extend({
  projectId: z.string().min(1),
}).transform(val => ({
  projectId: val.projectId,
  core: CoreConfigSchema.parse(val.core ?? {}),
  watcher: WatcherConfigSchema.parse(val.watcher ?? {}),
  patch: PatchConfigSchema.parse(val.patch ?? {}),
  git: GitConfigSchema.parse(val.git ?? {}),
}));
export type Config = z.infer<typeof ConfigSchema>;

export type RelayCodeConfigInput = z.input<typeof ConfigSchema>;
export const defineConfig = (config: RelayCodeConfigInput): RelayCodeConfigInput => config;

export const PatchStrategySchema = z.enum([
  'replace',
  'standard-diff',
  'search-replace',
]).default('replace');
export type PatchStrategy = z.infer<typeof PatchStrategySchema>;

export const FileSnapshotSchema = z.record(z.string(), z.string().nullable());
export type FileSnapshot = z.infer<typeof FileSnapshotSchema>;

// Schema for operations parsed from code blocks
export const FileOperationSchema = z.union([
  z.object({
    type: z.literal('write'),
    path: z.string(),
    content: z.string(),
    patchStrategy: PatchStrategySchema,
  }),
  z.object({
    type: z.literal('delete'),
    path: z.string(),
  }),
  z.object({
    type: z.literal('rename'),
    from: z.string(),
    to: z.string(),
  }),
]);
export type FileOperation = z.infer<typeof FileOperationSchema>;

// Schema for the state file (transaction record)
export const StateFileSchema = z.object({
  uuid: z.string().uuid(),
  projectId: z.string(),
  createdAt: z.string(), // ISO string
  approved: z.boolean(),
  linesAdded: z.number().optional(),
  linesRemoved: z.number().optional(),
  linesDifference: z.number().optional(),
  gitCommitMsg: z.union([z.string(), z.array(z.string())]).optional(),
  promptSummary: z.string().optional(),
  reasoning: z.array(z.string()),
  operations: z.array(FileOperationSchema),
  snapshot: FileSnapshotSchema,
});
export type StateFile = z.infer<typeof StateFileSchema>;

// Schema for the control YAML block at the end of the LLM response
export const ControlYamlSchema = z.object({
  projectId: z.string(),
  uuid: z.string().uuid(),
  changeSummary: z.array(z.record(z.string(), z.string())).optional(), // Not strictly used, but good to parse
  gitCommitMsg: z.union([z.string(), z.array(z.string())]).optional(),
  promptSummary: z.string().optional(),
});
export type ControlYaml = z.infer<typeof ControlYamlSchema>;

// Helper function to normalize gitCommitMsg to support both oneliner and multi-line formats
export const normalizeGitCommitMsg = (gitCommitMsg: string | string[] | undefined): string | undefined => {
  if (!gitCommitMsg) return undefined;
  if (Array.isArray(gitCommitMsg)) {
    // Join with newlines to preserve multiline structure
    return gitCommitMsg.join('\n');
  }
  return gitCommitMsg;
};

// Helper function to format gitCommitMsg for YAML output
export const formatGitCommitMsgForYaml = (gitCommitMsg: string | string[] | undefined): string | string[] | undefined => {
  if (!gitCommitMsg) return undefined;
  if (Array.isArray(gitCommitMsg)) {
    // If it's already an array, keep it as is for YAML formatting
    return gitCommitMsg;
  }
  // If it's a string with newlines, convert to array for proper YAML formatting
  if (gitCommitMsg.includes('\n')) {
    return gitCommitMsg.split('\n').filter(line => line.trim());
  }
  // Single line, return as string
  return gitCommitMsg;
};

// The fully parsed response from the clipboard
export const ParsedLLMResponseSchema = z.object({
  control: ControlYamlSchema,
  operations: z.array(FileOperationSchema),
  reasoning: z.array(z.string()),
  ignoredBlocks: z.array(z.object({ reason: z.string() })).optional(),
});
export type ParsedLLMResponse = z.infer<typeof ParsedLLMResponseSchema>;
````

## File: src/services/patch.service.ts
````typescript
import type { Transaction, ScriptResult } from '../types/domain.types';
import type { ApplyUpdate, SimulationResult } from '../stores/review.store';
import { FileSystemService } from './fs.service';
import { applyOperations as applyOperationsCore, calculateLineChanges as calculateLineChangesCore, type FileSnapshot, type StateFile } from 'relaycode-core';
import { useReviewStore } from '../stores/review.store';
import { ShellService } from './shell.service';
import { getErrorMessage } from '../utils/errors';
import { LoggerService } from './logger.service';
import { PersistenceService } from './persistence.service';

export async function* applyPatch(
    transaction: Transaction,
): AsyncGenerator<ApplyUpdate, SimulationResult> {
    const { operations = [], hash: uuid, message, prompt, reasoning } = transaction;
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
    
    try {
        // 1. Take Snapshot
        yield { type: 'UPDATE_STEP', payload: { id: 'snapshot', status: 'active' } };
        snapshot = await FileSystemService.createSnapshot(affectedFilePaths);
        
        const stateFile: StateFile = {
            uuid,
            projectId: 'relaycode-tui-project', // TODO: Get from config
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
            return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates: new Map() };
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
        const postCommand = ''; // TODO: Get from config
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
        const linterCommand = ''; // TODO: Get from config
        if (linterCommand) {
            yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'active' } };
            const startTime = Date.now();
            const errorCount = await ShellService.getErrorCount(linterCommand);
            const duration = (Date.now() - startTime) / 1000;
            scriptResults.push({ command: linterCommand, success: errorCount === 0, duration, summary: `${errorCount} error(s) found`, output: `Linter found ${errorCount} problems.` });
            yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'done', details: `${errorCount} error(s) found` } };
        } else {
            yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'done', details: 'No command configured' } };
        }

        const fileReviewStates = new Map();
        transaction.files?.forEach(file => {
            fileReviewStates.set(file.id, { status: 'APPROVED' });
        });

        await PersistenceService.commitState(uuid);

        return { patchStatus: 'SUCCESS', fileReviewStates, scriptResults };

    } catch (error) {
        const errorMessage = getErrorMessage(error);
        LoggerService.error(`Patch application failed: ${errorMessage}`);
        
        await PersistenceService.deletePendingState(transaction.hash);
        // Rollback filesystem changes
        if (Object.keys(snapshot).length > 0) {
            await FileSystemService.restoreSnapshot(snapshot);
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
````

## File: src/services/persistence.service.ts
````typescript
import { konro } from 'konro';
import type { FileOperation, FileSnapshot, StateFile } from 'relaycode-core';
import { normalizeGitCommitMsg } from 'relaycode-core';
import path from 'path';
import { promises as fs } from 'fs';
import type { OnDemandDbContext } from 'konro';
import { LoggerService } from './logger.service';

// --- Konro DB Setup (adapted from relaycode.old/src/core/db.ts) ---

const getStateDirectory = (cwd: string = process.cwd()): string => {
  return path.join(cwd, '.relay');
};

export const relaySchema = konro.createSchema({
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

export type RelaySchema = typeof relaySchema;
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
    perRecord: { dir: path.join(dbDir, 'transactions') },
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

const commitState = async (uuid: string, cwd: string = process.cwd()): Promise<void> => {
  const db = getDb(cwd);
  const updated = await db.update('transactions').set({ status: 'committed' }).where({ uuid, status: 'pending' });

  if (updated.length === 0) {
    LoggerService.warn(`Could not find pending transaction with uuid ${uuid} to commit.`);
  }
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

const readAllStateFiles = async (cwd: string = process.cwd()): Promise<StateFile[]> => {
    const stateDir = getStateDirectory(cwd);
    try {
        await fs.access(stateDir);
    } catch {
        return []; // State directory does not exist
    }

    const db = getDb(cwd);
    const records = await db.query().from('transactions').where(r => r.status !== 'pending').all();

    if (!records) return [];

    const validResults = records.map(toStateFile);
    validResults.sort(sortByDateDesc);

    return validResults;
};

export const PersistenceService = {
    writePendingState,
    commitState,
    deletePendingState,
    readAllStateFiles,
};
````

## File: src/utils/errors.ts
````typescript
export const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  return String(error);
};

export const isEnoentError = (error: unknown): error is NodeJS.ErrnoException => {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
};
````

## File: docs/relaycode-tui/review-processing-screen.readme.md
````markdown
# Review Processing Screen

## Relaycode TUI: Live Patch Application Screen

The **Review Processing Screen** provides real-time, step-by-step feedback during patch application. This screen is the first thing users see when a patch is being processed, giving them confidence that the system is working and transparency into the process.

---

## Live Interface Demonstration

### Active Processing State
```
▲ relaycode
──────────────────────────────────────────────────────────────────────────────
                 APPLYING PATCH
──────────────────────────────────────────────────────────────────────────────
Applying patch 4b9d8f03... (refactor: simplify clipboard logic)

(●) Reading initial file snapshot... (0.1s)
(●) Applying operations to memory... (0.3s)
    └─ ○ write: src/core/clipboard.ts
    └─ ○ write: src/utils/shell.ts
( ) Running post-command script...
( ) Analyzing changes with linter...

──────────────────────────────────────────────────────────────────────────────
Elapsed: 0.4s · Processing... Please wait.

[Ctrl+C] Cancel Process [S] Skip Script
```

### Visual Status Indicators
- `( )` - Pending step (waiting to start)
- `(●)` - Active step with spinner animation (in progress)
- `[✓]` - Completed successfully
- `[!]` - Failed operation with error details
- `(-)` - Skipped (due to previous failure)

### Substep Visualization
Each main step can expand to show detailed substeps:
```
(●) Applying operations to memory... (0.3s)
    └─ ● write: src/core/clipboard.ts (spinner active)
    └─ ○ write: src/utils/shell.ts
```

---

## Real-Time Feedback Flow

### Success Case Timeline
1. **File Snapshot**: `(●) Reading initial file snapshot... (0.1s)` → `[✓] Reading initial file snapshot... (0.1s)`
2. **Memory Operations**: Shows individual file operations with patch strategies
3. **Post-Command**: Executes build/test scripts with live output
4. **Lint Analysis**: Runs validation tools with error counts

### Partial Failure Handling
When patch application fails, dependent steps are automatically skipped:
```
[✓] Reading initial file snapshot... (0.1s)
[!] Applying operations to memory... (0.5s)
    └─ ✗ src/utils/logger.ts (Hunk #1 failed to apply)
    └─ ✗ src/commands/apply.ts (Context mismatch at line 92)
(-) SKIPPED Post-command script...
    └─ Skipped due to patch application failure
(-) SKIPPED Analyzing changes with linter...
    └─ Skipped due to patch application failure
```

---

## Interactive Controls

### Keyboard Shortcuts
- **Ctrl+C**: Cancel the entire patch application process
- **S**: Skip the currently running post-command script (when skippable)

### Dynamic Footer States
- **Processing**: Shows elapsed time and available actions
- **Cancelling**: `Elapsed: 2.3s · Cancelling... Please wait.`
- **Success**: `Elapsed: 3.9s · Patch applied successfully. Transitioning...`
- **Failure**: `Elapsed: 0.6s · Transitioning to repair workflow...`

---

## Technical Implementation

### Component Architecture
```tsx
// Main component structure
<ScreenLayout title="APPLYING PATCH" footer={dynamicFooter}>
  <TransactionInfo />
  <ApplyStepsList>
    {applySteps.map(step => (
      <ApplyStepRow key={step.id} step={step} now={currentTime} />
    ))}
  </ApplyStepsList>
</ScreenLayout>
```

### State Management
- **Real-time Timer**: Updates every 100ms for accurate elapsed time display
- **Step Progression**: Manages status transitions (pending → active → done/failed)
- **Substep Tracking**: Supports nested file operations within main steps
- **Skip Logic**: Determines when post-command scripts can be safely skipped

### Error Handling
- **Graceful Degradation**: Individual file failures don't crash the entire process
- **Clear Messaging**: Each failed operation includes specific error details
- **Dependency Awareness**: Automatically skips dependent steps on failure
- **Repair Integration**: Seamlessly transitions to interactive repair workflow

---

## Animation & UX Details

### Spinner States
- **Main Steps**: Static symbols `(●)` with color changes
- **Substeps**: Animated spinners using Ink's `<Spinner type="dots" />` component
- **Color Coding**: Cyan (active), Green (success), Red (error), Gray (skipped)

### Timing Display
- **Active Steps**: Real-time duration updates every 100ms
- **Completed Steps**: Final duration frozen on completion
- **Precision**: Shows timing to 1 decimal place for granular feedback

### Visual Hierarchy
- **Transaction Info**: Hash and message prominently displayed
- **Step Progression**: Clear top-to-bottom flow with indentation
- **Footer Actions**: Context-sensitive controls separated by separator
- **Status Consistency**: Symbol and color language used throughout app
````

## File: relaycode.old/src/commands/apply.ts
````typescript
import { promises as fs } from 'fs';
import path from 'path';
import { loadConfigOrExit } from '../core/config';
import { parseLLMResponse, logger as coreLogger } from 'relaycode-core';
import { processPatch } from '../core/transaction';
import { logger } from '../utils/logger';
import chalk from 'chalk';

export const applyCommand = async (filePath: string, options: { yes?: boolean } = {}, cwd: string = process.cwd()): Promise<void> => {
    const config = await loadConfigOrExit(cwd);
    logger.setLevel(config.core.logLevel);
    if (config.core.logLevel === 'debug') {
        coreLogger.setLevel('debug');
    }

    let content: string;
    const absoluteFilePath = path.resolve(cwd, filePath);
    try {
        const stats = await fs.stat(absoluteFilePath);
        if (stats.isDirectory()) {
            logger.error(`Path is a directory, not a file: ${chalk.cyan(absoluteFilePath)}`);
            return;
        }
        content = await fs.readFile(absoluteFilePath, 'utf-8');
        logger.info(`Reading patch from file: ${chalk.cyan(absoluteFilePath)}`);
    } catch (error) {
        logger.error(`Failed to read patch file at '${chalk.cyan(absoluteFilePath)}'. Aborting.`);
        return;
    }

    logger.info('Attempting to parse patch file...');
    const parsedResponse = parseLLMResponse(content);

    if (!parsedResponse) {
        logger.error('The content of the file is not a valid relaycode patch. Aborting.');
        return;
    }

    if (parsedResponse.ignoredBlocks && parsedResponse.ignoredBlocks.length > 0) {
        parsedResponse.ignoredBlocks.forEach(block => {
            logger.warn(`${chalk.yellow('⚠ Ignored block:')} ${block.reason}`);
        });
    }

    if (parsedResponse.operations.length === 0) {
        logger.info('No operations to apply from this file.');
        return;
    }

    logger.success('Valid patch format detected. Processing...');
    await processPatch(config, parsedResponse, { cwd, yes: options.yes });
    logger.info(chalk.gray('--------------------------------------------------'));
};
````

## File: relaycode.old/src/core/db.ts
````typescript
import { konro } from 'konro';
import type { FileOperation, FileSnapshot, StateFile } from 'relaycode-core';
import { normalizeGitCommitMsg } from 'relaycode-core';
import path from 'path';
import { getStateDirectory } from './config';
import type { OnDemandDbContext } from 'konro';

export const relaySchema = konro.createSchema({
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
      gitCommittedAt: konro.string({ optional: true }), // ISO string timestamp when included in git commit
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

export type RelaySchema = typeof relaySchema;
// This is the type inferred by konro for a base record.
export type TransactionRecord = RelaySchema['base']['transactions'];

// We need to convert between TransactionRecord and StateFile because StateFile is a Zod-validated type
// and TransactionRecord is konro's inferred type. They should be structurally identical.
// This function also handles type casting for complex object types.
export function toStateFile(record: TransactionRecord): StateFile {
  return record as unknown as StateFile;
}

export function fromStateFile(stateFile: StateFile): Omit<TransactionRecord, 'id' | 'status'> {
  if (!stateFile.uuid) {
    throw new Error('StateFile must have a valid UUID');
  }
  
  return {
    ...stateFile,
    uuid: stateFile.uuid, // Ensure UUID is explicitly included
    linesAdded: stateFile.linesAdded ?? null,
    linesRemoved: stateFile.linesRemoved ?? null,
    linesDifference: stateFile.linesDifference ?? null,
    gitCommitMsg: normalizeGitCommitMsg(stateFile.gitCommitMsg) ?? null,
    gitCommittedAt: (stateFile as any).gitCommittedAt ?? null,
    promptSummary: stateFile.promptSummary ?? null,
  };
}

const dbInstances = new Map<string, OnDemandDbContext<RelaySchema>>();

export function getDb(cwd: string): OnDemandDbContext<RelaySchema> {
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
````

## File: relaycode.old/src/core/state.ts
````typescript
import { type StateFile } from 'relaycode-core';
import { logger } from '../utils/logger';
import { getDb, toStateFile, fromStateFile } from './db';
import { promises as fs } from 'fs';
import path from 'path';
import { getStateDirectory } from './config';

export const isRevertTransaction = (state: StateFile): boolean => {
    return state.reasoning.some(r => r.startsWith('Reverting transaction'));
}

export const getRevertedTransactionUuid = (state: StateFile): string | null => {
    for (const r of state.reasoning) {
        const match = r.match(/^Reverting transaction ([\w-]+)\./);
        if (match && match[1]) {
            return match[1];
        }
    }
    return null;
}

const isUUID = (str: string): boolean => {
  return /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(str);
};

const sortByDateDesc = (a: { createdAt: string | Date }, b: { createdAt: string | Date }) => {
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
};

export const hasBeenProcessed = async (cwd: string, uuid: string): Promise<boolean> => {
  const db = getDb(cwd);
  const record = await db.query().from('transactions').where({ uuid }).first();
  // 'committed' and 'undone' transactions are considered final.
  // 'pending' can be re-processed to handle orphaned transactions from crashes.
  return !!record && (record.status === 'committed' || record.status === 'undone');
};

export const writePendingState = async (cwd: string, state: StateFile): Promise<void> => {
  // Validate UUID to prevent undefined.yaml errors
  if (!state.uuid || typeof state.uuid !== 'string' || !state.uuid.match(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/)) {
    logger.error(`Fatal: Invalid UUID provided for writePendingState: ${state.uuid}`);
    throw new Error(`Invalid UUID: ${state.uuid}`);
  }
  
  const db = getDb(cwd);
  // First, remove any orphaned pending transaction with the same UUID to prevent unique constraint errors.
  // This allows reprocessing of transactions that were interrupted or crashed.
  await db.delete('transactions').where((r) => r.uuid === state.uuid && r.status === 'pending');

  // Now, insert the new pending transaction.
  const data = { ...fromStateFile(state), status: 'pending' };
  await db.insert('transactions', data as any);
};

export const updatePendingState = async (cwd:string, state: StateFile): Promise<void> => {
    const db = getDb(cwd);
    const data = fromStateFile(state);
    const updated = await db.update('transactions').set(data as any).where({ uuid: state.uuid, status: 'pending' });
    if (updated.length === 0) {
        logger.warn(`Could not find pending transaction with uuid ${state.uuid} to update.`);
    }
}

export const commitState = async (cwd: string, uuid: string): Promise<string | null> => {
  const db = getDb(cwd);
  // Also update status from 'pending' to 'committed'
  const updated = await db.update('transactions').set({ status: 'committed' }).where({ uuid, status: 'pending' });
  
  if (updated.length > 0) {
    const record = updated[0] as { id: number };
    const stateDir = getStateDirectory(cwd);
    // Path construction based on konro's per-record strategy. The double 'transactions' is intentional.
    // <stateDir>/<dbName>/<tableName>/<recordId>.json
    const filePath = path.join(stateDir, 'transactions', 'transactions', `${record.id}.json`);
    return filePath;
  }
  return null;
};

export const markTransactionsAsGitCommitted = async (cwd: string, uuids: string[]): Promise<void> => {
  const db = getDb(cwd);
  const gitCommittedAt = new Date().toISOString();
  
  for (const uuid of uuids) {
    const updated = await db.update('transactions').set({ gitCommittedAt }).where({ uuid, status: 'committed' });
    if (updated.length === 0) {
      logger.warn(`Could not find committed transaction with uuid ${uuid} to mark as git-committed.`);
    }
  }
};

export const deletePendingState = async (cwd: string, uuid: string): Promise<void> => {
  // Validate UUID to prevent undefined.yaml errors
  if (!uuid || typeof uuid !== 'string' || !uuid.match(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/)) {
    logger.error(`Fatal: Invalid UUID provided for deletePendingState: ${uuid}`);
    return;
  }
  
  const db = getDb(cwd);
  // In case of rollback, we mark it as 'undone' instead of deleting.
  const updated = await db.update('transactions').set({ status: 'undone' }).where({ uuid, status: 'pending' });
  if (updated.length === 0) {
    logger.debug(`Could not find pending transaction with uuid ${uuid} to mark as undone. It might have been committed or already undone.`);
  }
};

export const readStateFile = async (cwd: string, uuid: string): Promise<StateFile | null> => {
  const db = getDb(cwd);
  const record = await db.query().from('transactions').where({ uuid, status: 'committed' }).first();
  return record ? toStateFile(record) : null;
};

interface ReadStateFilesOptions {
    skipReverts?: boolean;
}

export const readAllStateFiles = async (cwd: string = process.cwd(), options: ReadStateFilesOptions = {}): Promise<StateFile[] | null> => {
    const stateDir = getStateDirectory(cwd);
    try {
        await fs.access(stateDir);
    } catch {
        return null; // State directory does not exist, so not initialized
    }

    const db = getDb(cwd);
    const records = await db.query().from('transactions').where({ status: 'committed' }).all();
    
    if (!records) return [];
    
    let validResults = records.map(toStateFile);

    if (options.skipReverts) {
        const revertedUuids = new Set<string>();
        validResults.forEach(sf => {
            if (isRevertTransaction(sf)) {
                const revertedUuid = getRevertedTransactionUuid(sf);
                if (revertedUuid) {
                    revertedUuids.add(revertedUuid);
                }
            }
        });

        validResults = validResults.filter(sf => 
            !isRevertTransaction(sf) && !revertedUuids.has(sf.uuid)
        );
    }

    // Sort transactions by date, most recent first
    validResults.sort(sortByDateDesc);

    return validResults;
}

export const findLatestStateFile = async (cwd: string = process.cwd(), options: ReadStateFilesOptions = {}): Promise<StateFile | null> => {
    const allFiles = await readAllStateFiles(cwd, options);
    return allFiles?.[0] ?? null;
};

export const findStateFileByIdentifier = async (cwd: string, identifier: string, options: ReadStateFilesOptions = {}): Promise<StateFile | null> => {
    if (isUUID(identifier)) {
        // When fetching by UUID, we always return it if committed, regardless of whether it's a revert or not.
        const db = getDb(cwd);
        const record = await db.query().from('transactions').where({ uuid: identifier, status: 'committed' }).first();
        return record ? toStateFile(record) : null;
    }
    
    if (/^-?\d+$/.test(identifier)) {
        const index = Math.abs(parseInt(identifier, 10));
        if (isNaN(index) || index <= 0) {
            return null;
        }

        const transactions = await readAllStateFiles(cwd, options);
        if (transactions && transactions.length >= index) {
            return transactions[index - 1] ?? null;
        }
        return null;
    }

    return null;
};
````

## File: relaycode.old/src/core/transaction.ts
````typescript
import { type Config, type ParsedLLMResponse, type StateFile, type FileSnapshot, type FileOperation, normalizeGitCommitMsg } from 'relaycode-core';
import { logger, getErrorMessage } from '../utils/logger';
import { getErrorCount, executeShellCommand } from '../utils/shell';
import { deleteFile, readFileContent, removeEmptyParentDirectories, renameFile, writeFileContent } from '../utils/fs';
import path from 'path';
import chalk from 'chalk';
import { applyOperations as applyOperationsCore, calculateLineChanges as calculateLineChangesCore } from 'relaycode-core';

import { commitState, deletePendingState, hasBeenProcessed, updatePendingState, writePendingState } from './state';
import { createConfirmationHandler } from '../utils/prompt';
import { requestApprovalWithNotification, notifyFailure, notifySuccess, notifyPatchDetected, notifyRollbackFailure } from '../utils/notifier';

type Prompter = (question: string) => Promise<boolean>;

type ProcessPatchOptions = {
    prompter?: Prompter;
    cwd?: string;
    notifyOnStart?: boolean;
    yes?: boolean;
};

const pendingTransactions = new Map<string, StateFile>();

export const createSnapshot = async (filePaths: string[], cwd: string = process.cwd()): Promise<FileSnapshot> => {
  const snapshot: FileSnapshot = {};
  await Promise.all(
    filePaths.map(async (filePath) => {
      snapshot[filePath] = await readFileContent(filePath, cwd);
    })
  );
  return snapshot;
};

/**
 * Applies a series of file operations to the filesystem and returns the new in-memory file states.
 * This function processes operations sequentially, applying patches (like diffs) against the evolving
 * state of files, and performing filesystem actions (write, delete, rename) along the way.
 * @param operations The file operations to apply.
 * @param originalFiles The initial state of the files.
 * @param cwd The working directory.
 * @returns A map representing the final state of all affected files.
 */
export const applyOperations = async (  
  operations: FileOperation[],
  originalFiles: Map<string, string | null>,
  cwd: string = process.cwd()
): Promise<Map<string, string | null>> => {
  // Step 1: Calculate all new file states in-memory. This is now parallelized inside relaycode-core.
  const result = await applyOperationsCore(operations, originalFiles);

  if (!result.success) {
    throw new Error(`Failed to calculate state changes: ${result.error || 'Unknown error'}`);
  }

  const { newFileStates } = result;

  // Step 2: Apply physical changes to the filesystem.
  // To correctly handle renames, we process rename operations first.
  const renameOps = operations.filter((op): op is Extract<FileOperation, {type: 'rename'}> => op.type === 'rename');
  for (const op of renameOps) {
    await renameFile(op.from, op.to, cwd);
  }

  // Step 3: Apply writes and deletes, which can be done in parallel.
  const fsPromises: Promise<void>[] = [];
  const allPaths = new Set([...originalFiles.keys(), ...newFileStates.keys()]);
  const renamedFromPaths = new Set(renameOps.map(op => op.from));

  for (const path of allPaths) {
    if (renamedFromPaths.has(path)) continue; // This path was a source of a rename, it's already handled.

    const oldContent = originalFiles.get(path);
    const newContent = newFileStates.get(path);
    if (oldContent !== newContent) {
        // Use `== null` to check for both null and undefined.
        // If newContent is missing from the map, it's treated as a deletion.
        if (newContent == null) {
            fsPromises.push(deleteFile(path, cwd));
        } else {
            fsPromises.push(writeFileContent(path, newContent, cwd));
        }
    }
  }
  await Promise.all(fsPromises);

  return newFileStates;
};

export const restoreSnapshot = async (snapshot: FileSnapshot, cwd: string = process.cwd()): Promise<void> => {
  const projectRoot = path.resolve(cwd);
  const entries = Object.entries(snapshot);
  const directoriesToClean = new Set<string>();
  const restoreErrors: { path: string, error: unknown }[] = [];

  // Attempt to restore all files in parallel, collecting errors.
  await Promise.all(entries.map(async ([filePath, content]) => {
      const fullPath = path.resolve(cwd, filePath);
      try {
        if (content === null) {
          // If the file didn't exist in the snapshot, make sure it doesn't exist after restore.
          await deleteFile(filePath, cwd);
          directoriesToClean.add(path.dirname(fullPath));
        } else {
          // Create directory structure if needed and write the original content back.
          await writeFileContent(filePath, content, cwd);
        }
      } catch (error) {
        restoreErrors.push({ path: filePath, error });
      }
  }));
  
  // After all files are processed, clean up empty directories
  // Sort directories by depth (deepest first) to clean up nested empty dirs properly
  const sortedDirs = Array.from(directoriesToClean)
    .sort((a, b) => b.split(path.sep).length - a.split(path.sep).length);
  
  // Process each directory that had files deleted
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

const logCompletionSummary = (
    _uuid: string,
    startTime: number,
    operations: FileOperation[],
    errorCount: number
) => {
    const duration = (Date.now() - startTime) / 1000;
    const opCount = operations.length;
    const opPlural = opCount === 1 ? '' : 's';
    logger.info(''); // Newline for spacing
    logger.info(chalk.bold(`Summary: ${opCount} file operation${opPlural} applied in ${duration.toFixed(2)}s. Linter errors: ${errorCount}.`));
};

const rollbackTransaction = async (cwd: string, uuid: string, snapshot: FileSnapshot, reason: string, enableNotifications: boolean = true, isError: boolean = true): Promise<void> => {
    // Validate UUID to prevent undefined.yaml errors
    if (!uuid || typeof uuid !== 'string' || !uuid.match(/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/)) {
        logger.error(`Fatal: Invalid UUID provided for rollback: ${uuid}`);
        return;
    }
    
    if (isError) {
        logger.warn(`Rolling back changes: ${reason}`);
    }

    let rollbackSuccessful = false;
    try {
        await restoreSnapshot(snapshot, cwd);
        logger.success('  - Files restored to original state.');
        rollbackSuccessful = true;
    } catch (error) {
        logger.error(`Fatal: Rollback failed: ${getErrorMessage(error)}`);
        notifyRollbackFailure(uuid, enableNotifications);
        // Do not rethrow; we're already in a final error handling state.
    } finally {
        try {
            await deletePendingState(cwd, uuid);
            pendingTransactions.delete(uuid);
            logger.info(`↩️ Transaction ${chalk.gray(uuid)} rolled back.`);
            if (isError && rollbackSuccessful) {
                notifyFailure(uuid, enableNotifications);
            }
        } catch (cleanupError) {
            logger.error(`Fatal: Could not clean up pending state for ${chalk.gray(uuid)}: ${getErrorMessage(cleanupError)}`);
        }
    }
};

type ApprovalOptions = {
    config: Config;
    cwd: string;
    getConfirmation: Prompter;
}

const handleApproval = async ({ config, cwd, getConfirmation }: ApprovalOptions): Promise<boolean> => {
    const finalErrorCount = await getErrorCount(config.patch.linter, cwd);
    logger.log(`  - Final linter error count: ${finalErrorCount > 0 ? chalk.red(finalErrorCount) : chalk.green(finalErrorCount)}`);
    
    const getManualApproval = async (reason: string): Promise<boolean> => {
        logger.warn(reason);
        
        const notificationResult = await requestApprovalWithNotification(config.projectId, config.core.enableNotifications);

        if (notificationResult === 'approved') {
            logger.info('Approved via notification.');
            return true;
        }
        if (notificationResult === 'rejected') {
            logger.info('Rejected via notification.');
            return false;
        }

        if (notificationResult === 'timeout') {
            logger.info('Notification timed out. Please use the terminal to respond.');
        }

        return await getConfirmation('Changes applied. Do you want to approve and commit them? (y/N)');
    };

    if (config.patch.approvalMode === 'manual') {
        return await getManualApproval('');
    }
    // auto mode
    const canAutoApprove = finalErrorCount <= config.patch.approvalOnErrorCount;
    if (canAutoApprove) {
        logger.success('  - Changes automatically approved based on your configuration.');
        return true;
    }
    return await getManualApproval(`Manual approval required: Linter found ${finalErrorCount} error(s) (threshold is ${config.patch.approvalOnErrorCount}).`);
};

const _processPatch = async (config: Config, parsedResponse: ParsedLLMResponse, options?: ProcessPatchOptions): Promise<void> => {
    const cwd = options?.cwd || process.cwd();
    const getConfirmation = createConfirmationHandler({ yes: options?.yes }, options?.prompter);
    const { control, operations, reasoning } = parsedResponse;
    const { uuid, projectId } = control;
    const startTime = performance.now();

    // 1. Validation
    if (projectId !== config.projectId) {
        logger.warn(`Skipping patch: projectId mismatch (expected '${chalk.cyan(config.projectId)}', got '${chalk.cyan(projectId)}').`);
        return;
    }
    if (await hasBeenProcessed(cwd, uuid)) {
        logger.info(`Skipping patch: uuid '${chalk.gray(uuid)}' has already been processed.`);
        return;
    }

    const { minFileChanges, maxFileChanges } = config.patch;
    const operationCount = operations.length;
    if (minFileChanges > 0 && operationCount < minFileChanges) {
        logger.warn(`Skipping patch: Not enough file changes (expected at least ${minFileChanges}, got ${operationCount}).`);
        return;
    }
    if (maxFileChanges && operationCount > maxFileChanges) {
        logger.warn(`Skipping patch: Too many file changes (expected at most ${maxFileChanges}, got ${operationCount}).`);
        return;
    }

    // Notify if coming from watch mode, now that we know it's a new patch.
    if (options?.notifyOnStart) {
        notifyPatchDetected(config.projectId, config.core.enableNotifications);
    }

    // 2. Pre-flight checks
    if (config.patch.preCommand) {
        logger.log(`  - Running pre-command: ${chalk.magenta(config.patch.preCommand)}`);
        const { exitCode, stderr } = await executeShellCommand(config.patch.preCommand, cwd);
        if (exitCode !== 0) {
            logger.error(`Pre-command failed with exit code ${chalk.red(exitCode)}, aborting transaction.`);
            if (stderr) logger.error(`Stderr: ${stderr}`);
            return;
        }
    }

    logger.info(chalk.gray(`\n--------------------------------------------------`));
    logger.info(chalk.cyan(`🚀 Applying patch ${uuid.substring(0,8)} for '${projectId}'...`));
    logger.log(`${chalk.bold('Reasoning:')}\n  ${reasoning.join('\n  ')}`);

    const affectedFilePaths = operations.reduce<string[]>((acc, op) => {
        if (op.type === 'rename') {
            acc.push(op.from, op.to);
        } else {
            acc.push(op.path);
        }
        return acc;
    }, []);
    const snapshot = await createSnapshot(affectedFilePaths, cwd);
    
    const stateFile: StateFile = {
        uuid,
        projectId,
        createdAt: new Date().toISOString(),
        gitCommitMsg: control.gitCommitMsg,
        promptSummary: control.promptSummary,
        reasoning,
        operations,
        snapshot,
        approved: false,
    };

    try {
        await writePendingState(cwd, stateFile);

        const originalFiles = new Map<string, string | null>();
        affectedFilePaths.forEach(p => originalFiles.set(p, snapshot[p] ?? null));

        // Apply changes
        const newFileStates = await applyOperations(operations, originalFiles, cwd);

        operations.forEach(op => {
            const stats = calculateLineChangesCore(op, originalFiles, newFileStates);
            if (op.type === 'write') {
                logger.success(`✔ Written: ${chalk.cyan(op.path)} (${chalk.green(`+${stats.added}`)}, ${chalk.red(`-${stats.removed}`)})`);
            } else if (op.type === 'delete') {
                logger.success(`✔ Deleted: ${chalk.cyan(op.path)}`);
            } else if (op.type === 'rename') {
                logger.success(`✔ Renamed: ${chalk.cyan(op.from)} -> ${chalk.cyan(op.to)}`);
            }
        });

        // Run post-command
        if (config.patch.postCommand) {
            logger.log(`  - Running post-command: ${chalk.magenta(config.patch.postCommand)}`);
            const postResult = await executeShellCommand(config.patch.postCommand, cwd);
            if (postResult.exitCode !== 0) {
                logger.error(`Post-command failed with exit code ${chalk.red(postResult.exitCode)}.`);
                if (postResult.stderr) logger.error(`Stderr: ${postResult.stderr}`);
                throw new Error('Post-command failed, forcing rollback.');
            }
        }

        // Run post-command
        const errorCount = await getErrorCount(config.patch.linter, cwd);
        
        // Log summary before asking for approval
        logCompletionSummary(uuid, startTime, operations, errorCount);

        const isApproved = await handleApproval({ 
            config, 
            cwd, 
            getConfirmation
        });

        if (isApproved) {
            stateFile.approved = true;
            await updatePendingState(cwd, stateFile);
            await commitState(cwd, uuid);
            notifySuccess(uuid, config.core.enableNotifications);
            await handleAutoGitBranch(config, stateFile, cwd);
            logger.info(chalk.green(`✔ Patch ${uuid.substring(0,8)} committed.`));
            logger.info(chalk.gray(`\n[relay] Watching for patches...`));
        } else {
            logger.warn('Operation cancelled by user. Rolling back changes...');
            await rollbackTransaction(cwd, uuid, snapshot, 'User cancellation', config.core.enableNotifications, false);
        }
    } catch (error) {
        const reason = getErrorMessage(error);
        await rollbackTransaction(cwd, uuid, snapshot, reason, config.core.enableNotifications, true);
        logger.info(chalk.gray(`\n[relay] Watching for patches...`));
    }
};

/**
 * Processes a patch transaction. This function acts as a locking wrapper around the core
 * patch processing logic (`_processPatch`) to ensure that only one transaction is
 * processed at a time for a given working directory. This prevents race conditions
 * with the file-based database.
 * @param config The application configuration.
 * @param parsedResponse The parsed response from the LLM.
 * @param options Options for processing the patch.
 */
export const processPatch = async (config: Config, parsedResponse: ParsedLLMResponse, options?: ProcessPatchOptions): Promise<void> => {
    await _processPatch(config, parsedResponse, options);
};

export const getPendingTransactionCount = (_cwd: string = process.cwd()): number => {
    return pendingTransactions.size;
};

export const approveAllPendingTransactions = async (_config: Config, cwd: string = process.cwd(), yes: boolean = false): Promise<void> => {
    const pending = Array.from(pendingTransactions.values());
    if (pending.length === 0) {
        logger.info('No pending transactions to approve.');
        return;
    }

    const sortedPending = pending.sort((a,b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());

    logger.info(chalk.bold(`Found ${pending.length} pending patch(es):`));
    sortedPending.forEach(tx => {
        const reasoning = (normalizeGitCommitMsg(Array.isArray(tx.reasoning) ? tx.reasoning.join(' ') : tx.reasoning) || 'No reasoning provided.').split('\n')[0];
        logger.info(`  - ${chalk.cyan(tx.uuid.substring(0,8))}: ${reasoning}`);
    });
    logger.info(''); // spacing

    if (yes) {
        logger.info(''); // spacing
        for (const tx of sortedPending) {
            // Note: autoCommit and autoBranch are not in the current config schema
            await commitState(cwd, tx.uuid);
            logger.info(chalk.green(`✔ Patch ${tx.uuid.substring(0,8)} committed.`));
            pendingTransactions.delete(tx.uuid);
        }
        logger.info(chalk.bold.green(`\n✅ Successfully committed ${pending.length} patch(es).`));
        return;
    }

    const prompter = createConfirmationHandler({});
    const confirmed = await prompter('Do you want to approve and commit all of them?');

    if (!confirmed) {
        logger.info('Bulk approval cancelled.');
        return;
    }

    logger.info(''); // spacing
    for (const tx of sortedPending) {
        // Note: autoCommit and autoBranch are not in the current config schema
        await commitState(cwd, tx.uuid);
        logger.info(chalk.green(`✔ Patch ${tx.uuid.substring(0,8)} committed.`));
        pendingTransactions.delete(tx.uuid);
    }

    logger.info(chalk.bold.green(`\n✅ Successfully committed ${pending.length} patch(es).`));
};

export const processPatchesBulk = async (config: Config, parsedResponses: ParsedLLMResponse[], options?: ProcessPatchOptions): Promise<void> => {
    // In bulk mode, process each patch individually, which will trigger individual approvals.
    // The "bulk" aspect is about clipboard gathering, not approval.
    for (const parsedResponse of parsedResponses) {
        await processPatch(config, parsedResponse, options);
    }
};


const handleAutoGitBranch = async (config: Config, stateFile: StateFile, cwd: string): Promise<void> => {
    if (!config.git.autoGitBranch) return;

    let branchNameSegment = '';
    if (config.git.gitBranchTemplate === 'gitCommitMsg' && stateFile.gitCommitMsg) {
        branchNameSegment = normalizeGitCommitMsg(stateFile.gitCommitMsg) ?? '';
    } else {
        branchNameSegment = stateFile.uuid;
    }

    const sanitizedSegment = branchNameSegment
        .trim()
        .toLowerCase()
        .replace(/[^\w\s-]/g, '') // Remove all non-word, non-space, non-hyphen chars
        .replace(/[\s_]+/g, '-') // Replace spaces and underscores with a single hyphen
        .replace(/-+/g, '-') // Collapse consecutive hyphens
        .replace(/^-|-$/g, '') // Trim leading/trailing hyphens
        .slice(0, 70); // Truncate

    if (sanitizedSegment) {
        const branchName = `${config.git.gitBranchPrefix}${sanitizedSegment}`;
        logger.info(`Creating and switching to new git branch: ${chalk.magenta(branchName)}`);
        const command = `git checkout -b "${branchName}"`;
        const result = await executeShellCommand(command, cwd);
        if (result.exitCode === 0) {
            logger.success(`Successfully created and switched to branch '${chalk.magenta(branchName)}'.`);
        } else {
            // Exit code 128 from `git checkout -b` often means the branch already exists.
            if (result.exitCode === 128 && result.stderr.includes('already exists')) {
                logger.warn(`Could not create branch '${chalk.magenta(branchName)}' because it already exists.`);
            } else {
                logger.warn(`Could not create git branch '${chalk.magenta(branchName)}'.`);
            }
            logger.debug(`'${command}' failed with: ${result.stderr}`);
        }
    } else {
        logger.warn('Could not generate a branch name segment from commit message or UUID. Skipping git branch creation.');
    }
};
````

## File: relaycode.old/src/utils/fs.ts
````typescript
import { promises as fs } from 'fs';
import path from 'path';
import { getErrorMessage, isEnoentError } from './logger';

export const readFileContent = async (filePath: string, cwd: string = process.cwd()): Promise<string | null> => {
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

export const writeFileContent = async (filePath: string, content: string, cwd: string = process.cwd()): Promise<void> => {
  const sanitizedPath = filePath.replace(/[/\\]+$/, '');
  if (!sanitizedPath) {
    console.warn(`Invalid file path (points to root directory): ${filePath}. Skipping.`);
    return;
  }
  const absolutePath = path.resolve(cwd, sanitizedPath);
  await fs.mkdir(path.dirname(absolutePath), { recursive: true });
  await fs.writeFile(absolutePath, content, 'utf-8');
};

export const deleteFile = async (filePath: string, cwd: string = process.cwd()): Promise<void> => {
  try {
    await fs.unlink(path.resolve(cwd, filePath));
  } catch (error: unknown) {
    if (error instanceof Error && 'code' in error && ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ENOTDIR')) {
      // File already deleted or is a directory, which is fine for an unlink operation.
      return;
    }
    throw error;
  }
};

export const fileExists = async (filePath: string, cwd: string = process.cwd()): Promise<boolean> => {
  try {
    await fs.access(path.resolve(cwd, filePath));
    return true;
  } catch {
    return false;
  }
};

export const safeRename = async (fromPath: string, toPath:string): Promise<void> => {
    try {
        await fs.rename(fromPath, toPath);
    } catch (error: unknown) {
        if (error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'EXDEV') {
            await fs.copyFile(fromPath, toPath);
            await fs.unlink(fromPath);
        } else {
            throw error;
        }
    }
};

export const renameFile = async (fromPath: string, toPath: string, cwd: string = process.cwd()): Promise<void> => {
  const fromAbsolutePath = path.resolve(cwd, fromPath);
  const toAbsolutePath = path.resolve(cwd, toPath);
  await fs.mkdir(path.dirname(toAbsolutePath), { recursive: true });
  await safeRename(fromAbsolutePath, toAbsolutePath);
};

// Helper to check if a directory is empty
export const isDirectoryEmpty = async (dirPath: string): Promise<boolean> => {
  try {
    const files = await fs.readdir(dirPath);
    return files.length === 0;
  } catch (error) {
    // If directory doesn't exist or is not accessible, consider it "not empty"
    return false;
  }
};

// Recursively remove all empty parent directories up to a limit
export const removeEmptyParentDirectories = async (dirPath: string, rootDir: string): Promise<void> => {
  if (!dirPath.startsWith(rootDir) || dirPath === rootDir) {
    return;
  }
  
  try {
    const isEmpty = await isDirectoryEmpty(dirPath);
    if (isEmpty) {
      await fs.rmdir(dirPath);
      // Recursively check parent directory
      await removeEmptyParentDirectories(path.dirname(dirPath), rootDir);
    }
  } catch (error: unknown) {
    // Ignore directory removal errors, but don't continue up the chain
    if (!(error instanceof Error && 'code' in error &&
        ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ENOTDIR'))) {
      console.warn(`Failed to clean up directory ${dirPath}:`, getErrorMessage(error));
    }
  }
};
````

## File: relaycode.old/src/utils/shell.ts
````typescript
import { spawn } from 'child_process';
import path from 'path';
import { logger } from './logger';
import { getTypeScriptErrorCount } from './typescript';

type ExecutionResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

export const executeShellCommand = (command: string, cwd = process.cwd()): Promise<ExecutionResult> => {
  if (!command || command.trim() === '') {
    return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' });
  }

  const normalizedCwd = path.resolve(cwd);

  return new Promise((resolve) => {
    logger.debug(`Executing command: ${command} in directory: ${normalizedCwd}`);
    
    const child = spawn(command, {
      cwd: normalizedCwd,
      shell: true, // Use shell to interpret the command (e.g., cmd.exe on Windows, /bin/sh on Linux)
      stdio: ['ignore', 'pipe', 'pipe'], // stdin, stdout, stderr
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    
    child.on('close', (code) => {
      resolve({
        exitCode: code ?? 1,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
      });
    });

    child.on('error', (err) => {
      // e.g., command not found
      resolve({
        exitCode: 1,
        stdout: '',
        stderr: err.message,
      });
    });
  });
};

export const getErrorCount = async (linterCommand: string, cwd = process.cwd()): Promise<number> => {
  if (!linterCommand || linterCommand.trim() === '') {
    return 0;
  }
  
  if (linterCommand.includes('tsc')) {
    logger.debug('Detected tsc command, attempting to use TypeScript API for error counting.');
    try {
      const apiErrorCount = getTypeScriptErrorCount(linterCommand, cwd);
      if (apiErrorCount !== -1) {
        logger.debug(`TypeScript API returned ${apiErrorCount} errors.`);
        return apiErrorCount;
      }
    } catch (e) {
      logger.debug(`TypeScript API error counting threw an exception, falling back to shell execution. Error: ${e instanceof Error ? e.message : String(e)}`);
    }
    logger.debug('TypeScript API error counting failed or was not applicable, falling back to shell execution.');
  }

  const { exitCode, stderr } = await executeShellCommand(linterCommand, cwd);
  if (exitCode === 0) return 0;

  // Try to extract a number of errors from stderr or assume 1 if non-zero exit code
  const errorMatches = stderr.match(/(\d+) error/i);
  if (errorMatches && errorMatches[1]) {
    return parseInt(errorMatches[1], 10);
  }
  // Assume at least one error if exit code is non-zero and we can't parse stderr.
  return 1;
};
````

## File: relaycode.old/src/index.ts
````typescript
// Core logic
export { createClipboardWatcher } from './core/clipboard';
export { findConfig, createConfig, getProjectId, ensureStateDirExists, loadConfigOrExit, findConfigPath } from './core/config';
export {
  commitState,
  deletePendingState,
  hasBeenProcessed,
  findLatestStateFile,
  findStateFileByIdentifier,
  readStateFile,
  readAllStateFiles,
  writePendingState
} from './core/state';
export { processPatch, applyOperations, createSnapshot, restoreSnapshot } from './core/transaction';

// Commands
export { initCommand } from './commands/init';
export { watchCommand } from './commands/watch';
export { logCommand } from './commands/log';
export { revertCommand } from './commands/revert';
export { applyCommand } from './commands/apply';
export { gitCommitCommand } from './commands/git-commit';

// Types
export * from 'relaycode-core';

// Utils
export { executeShellCommand, getErrorCount } from './utils/shell';
export { getTypeScriptErrorCount } from './utils/typescript';
export {
  deleteFile,
  readFileContent,
  writeFileContent,
  fileExists,
  renameFile,
  safeRename,
} from './utils/fs';
export { logger, getErrorMessage, isEnoentError } from './utils/logger';
export { getConfirmation } from './utils/prompt';
export { formatTransactionDetails } from './utils/formatters';
export {
  createNotifier,
  notifyPatchDetected,
  notifyApprovalRequired,
  requestApprovalWithNotification,
  notifySuccess,
  notifyFailure,
  notifyRollbackFailure,
} from './utils/notifier';
export { STATE_DIRECTORY_NAME, CONFIG_FILE_NAMES } from './utils/constants';

export const __LAST_MODIFIED__ = '2025-09-20 13:58:05';
````

## File: relaycode.old/package.json
````json
{
  "name": "relaycode",
  "version": "1.1.5",
  "description": "A developer assistant that automates applying code changes from LLMs.",
  "type": "module",
  "main": "./dist/index.js",
  "module": "./dist/index.js",
  "types": "./dist/index.d.ts",
  "bin": {
    "relay": "./dist/cli.cjs"
  },
  "files": [
    "dist",
    "fallbacks"
  ],
  "exports": {
    ".": {
      "types": "./dist/index.d.ts",
      "import": "./dist/index.js",
      "require": "./dist/index.js"
    },
    "./package.json": "./package.json"
  },
  "scripts": {
    "clean": "rm -rf dist",
    "build": "bun run scripts/update-timestamp.ts && tsup",
    "test": "bun test",
    "lint": "eslint . --ext .ts,.js",
    "lint:fix": "eslint . --ext .ts,.js --fix",
    "dev": "bun run src/cli.ts",
    "prepublishOnly": "bun run build",
    "bundle": "repomix && sudo rm -rf docs/repomix-output.md && clear",
    "commit": "bun run src/cli.ts git commit -y && git push"
  },
  "devDependencies": {
    "@types/bun": "latest",
    "@types/js-yaml": "^4.0.9",
    "@types/uuid": "^10.0.0",
    "@typescript-eslint/eslint-plugin": "^8.43.0",
    "@typescript-eslint/parser": "^8.43.0",
    "chalk": "^5.4.1",
    "clipboardy": "^4.0.0",
    "commander": "^12.1.0",
    "esbuild": "0.25.6",
    "js-yaml": "^4.1.0",
    "konro": "0.1.17",
    "relaycode-core": "0.1.3",
    "toasted-notifier": "^10.1.0",
    "tsup": "^8.5.0",
    "typescript": "^5.8.3",
    "typescript-eslint": "^8.43.0",
    "uuid": "^11.1.0",
    "zod": "^3.25.67"
  },
  "keywords": [
    "ai",
    "llm",
    "automation",
    "codegen",
    "developer-tool",
    "cli"
  ],
  "author": "Noca.pro",
  "license": "MIT",
  "repository": {
    "type": "git",
    "url": "https://github.com/nocapro/relaycode.git"
  },
  "homepage": "https://relay.noca.pro"
}
````

## File: relaycode.old/tsconfig.json
````json
{
  "include": ["src/**/*.ts",  "test/**/*.ts"],
  "exclude": [
    "node_modules",
    "dist"
  ],
  "compilerOptions": {
    "lib": ["ESNext"],
    "module": "esnext",
    "target": "esnext",
    "moduleResolution": "bundler",
    "moduleDetection": "force",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "noEmit": true,
    "paths": {
      "@/*": ["./src/*"],
      "relaycode-core": ["./packages/relaycode-core/src/"],
      "konro": ["./packages/konro/src/index.ts"],
      "apply-multi-diff": ["./packages/apply-multi-diff/src/index.ts"]
    },
    "strict": true,
    "downlevelIteration": true,
    "skipLibCheck": true,
    "jsx": "preserve",
    "allowSyntheticDefaultImports": true,
    "forceConsistentCasingInFileNames": true,
    "allowJs": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,

    // Some stricter flags (disabled by default)
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noImplicitAny": true,
    "noPropertyAccessFromIndexSignature": false,
    "types": [
      "bun-types"
    ]
  }
}
````

## File: src/components/ReviewProcessingScreen.tsx
````typescript
import { Box, Text } from 'ink';
import Spinner from 'ink-spinner';
import { type ApplyStep } from '../stores/review.store';
import ActionFooter from './ActionFooter';
import { useReviewProcessingScreen } from '../hooks/useReviewProcessingScreen'; // This will be created
import { getReviewProcessingFooterActions } from '../constants/review.constants';
import Separator from './Separator';
import ScreenLayout from './layout/ScreenLayout';

const ApplyStepRow = ({ step, isSubstep = false, now }: {
    step: ApplyStep;
    isSubstep?: boolean;
    now: number;
}) => {
    if (isSubstep) {
        let color: string | undefined;
        let symbol: React.ReactNode;

        switch (step.status) {
            case 'pending':
                symbol = '○';
                color = 'gray';
                break;
            case 'active':
                symbol = <Text color="cyan"><Spinner type="dots" /></Text>;
                break;
            case 'done':
                symbol = '✓';
                color = 'green';
                break;
            case 'failed':
                symbol = '✗';
                color = 'red';
                break;
            default:
                symbol = ' ';
        }

        return (
            <Text color={color}>
                {'     └─ '}{symbol}{' '}{step.title}
            </Text>
        );
    }

    let symbol;
    let color;
    switch (step.status) {
        case 'pending': symbol = '( )'; break;
        case 'active': symbol = '(●)'; color = 'cyan'; break;
        case 'done': symbol = '[✓]'; color = 'green'; break;
        case 'failed': symbol = '[!]'; color = 'red'; break;
        case 'skipped': symbol = '(-)'; color = 'gray'; break;
    }

    let durationText = '';
    if (!isSubstep) {
        if (step.status === 'active' && step.startTime) {
            durationText = ` (${((now - step.startTime) / 1000).toFixed(1)}s)`;
        } else if (step.duration) {
            durationText = ` (${step.duration.toFixed(1)}s)`;
        }
    }

    return (
        <Box flexDirection="column">
            <Text>
                <Text color={color}>{symbol}</Text> {step.title}{durationText}
            </Text>
            {step.details && (
                <Text color="gray">
                    {'     └─ '}{step.details}
                </Text>
            )}
            {step.substeps?.map((sub: ApplyStep, i: number) => (
                <ApplyStepRow key={i} step={sub} isSubstep={true} now={now} />
            ))}
        </Box>
    );
};

const ReviewProcessingScreen = () => {
    const {
        transaction,
        applySteps,
        isProcessing,
        isCancelling,
        patchStatus,
        elapsedTime,
        now,
        isSkippable,
    } = useReviewProcessingScreen();

    const failureCase = patchStatus === 'PARTIAL_FAILURE';

    const renderFooter = () => {
        if (isCancelling) {
            return <Text>Elapsed: {elapsedTime.toFixed(1)}s · Cancelling... Please wait.</Text>;
        }
        if (isProcessing) {
            return (
                <Box flexDirection="column" gap={1}>
                    <Text>Elapsed: {elapsedTime.toFixed(1)}s · Processing... Please wait.</Text>
                    <Separator />
                    <ActionFooter actions={getReviewProcessingFooterActions(isSkippable)} />
                </Box>
            );
        }
        if (failureCase) {
            return <Text>Elapsed: {elapsedTime.toFixed(1)}s · Transitioning to repair workflow...</Text>;
        }
        return <Text>Elapsed: {elapsedTime.toFixed(1)}s · Patch applied successfully. Transitioning...</Text>;
    };

    if (!transaction) {
        return <Text>Loading...</Text>;
    }

    return (
        <ScreenLayout
            title="APPLYING PATCH"
            footer={renderFooter()}
        >
            <Box flexDirection="column">
                <Text>Applying patch {transaction.hash}... ({transaction.message})</Text>
                <Box flexDirection="column" marginTop={1} gap={1}>
                    {applySteps.map((step: ApplyStep) => <ApplyStepRow key={step.id} step={step} now={now} />)}
                </Box>
            </Box>
        </ScreenLayout>
    );
};

export default ReviewProcessingScreen;
````

## File: src/components/ReviewScreen.tsx
````typescript
import { Box, Text } from 'ink';
import ContentView from './ContentView';
import type { ScriptResult, FileItem, FileChangeType } from '../types/domain.types';
import { useReviewScreen } from '../hooks/useReviewScreen';
import { REVIEW_BODY_VIEWS, REVIEW_FOOTER_ACTIONS, BULK_REPAIR_OPTIONS, BULK_INSTRUCT_OPTIONS } from '../constants/review.constants';
import ActionFooter from './ActionFooter';
import { FILE_STATUS_UI } from '../constants/ui.constants';
import ScreenLayout from './layout/ScreenLayout';

// --- Sub-components ---

const FileItemRow = ({ file, reviewState, isFocused }: {
    file: FileItem;
    reviewState: { status: string; error?: string; details?: string };
    isFocused: boolean;
}) => {
    const ui = FILE_STATUS_UI[reviewState.status as keyof typeof FILE_STATUS_UI] || { icon: '[?]', color: 'gray' };

    const typeColor = (type: FileChangeType) => {
        switch (type) {
            case 'ADD': return 'green';
            case 'DEL': return 'red';
            case 'REN': return 'yellow';
            default: return 'white';
        }
    };

    const diffStats = <Text>(+<Text color="green">{file.linesAdded}</Text>/-<Text color="red">{file.linesRemoved}</Text>)</Text>;
    const strategy = file.strategy === 'standard-diff' ? 'diff' : file.strategy;
    const prefix = isFocused ? '> ' : '  ';
    const colorProps = isFocused ? { bold: true, color: 'cyan' } : {};

    if (reviewState.status === 'FAILED') {
        return (
            <Box>
                <Text {...colorProps}>
                    {prefix}<Text color={ui.color}>{ui.icon} FAILED {file.path}</Text>
                    <Text color="red">    ({reviewState.error})</Text>
                </Text>
            </Box>
        );
    }

    if (reviewState.status === 'AWAITING') {
        return (
            <Box>
                <Text {...colorProps}>
                    {prefix}<Text color={ui.color}>{ui.icon} AWAITING {file.path}</Text>
                    <Text color="yellow">    ({reviewState.details})</Text>
                </Text>
            </Box>
        );
    }

    if (reviewState.status === 'RE_APPLYING') {
        return (
             <Box>
                <Text {...colorProps}>
                    {prefix}<Text color={ui.color}>{ui.icon} RE-APPLYING... {file.path}</Text>
                    <Text color="cyan"> (using &apos;replace&apos; strategy)</Text>
                </Text>
            </Box>
        );
    }

    return (
        <Box>
            <Text {...colorProps}>
                {prefix}<Text color={ui.color}>{ui.icon}</Text> {file.type}{' '}
                <Text color={typeColor(file.type)}>{file.path}</Text>{' '}
                {diffStats} [{strategy}]
            </Text>
        </Box>
    );
};

const ScriptItemRow = ({
    script,
    isSelected,
    isExpanded,
}: {
    script: ScriptResult;
    isSelected: boolean;
    isExpanded: boolean;
}) => {
    const icon = script.success ? '✓' : '✗';
    const iconColor = script.success ? 'green' : 'red';
    const arrow = isExpanded ? '▾' : '▸';
    const prefix = isSelected ? '> ' : '  ';
    
    // Extract script type from command (e.g., "bun run test" -> "Post-Command", "bun run lint" -> "Linter")
    const scriptType = script.command.includes('test') ? 'Post-Command' : 
                      script.command.includes('lint') ? 'Linter' : 
                      'Script';

    return (
        <Box>
            <Text bold={isSelected} color={isSelected ? 'cyan' : undefined}>
                {prefix}<Text color={iconColor}>{icon}</Text> {scriptType}: `{script.command}` ({script.duration}s) {arrow}{' '}
                {script.summary}
            </Text>
        </Box>
    );
};

// --- Main Component ---

const ReviewScreen = () => {
    const {
        transaction,
        files,
        scripts = [],
        patchStatus,
        selectedItemIndex,
        bodyView,
        scriptErrorIndex,
        fileReviewStates,
        numFiles,
        approvedFilesCount,
        totalLinesAdded,
        totalLinesRemoved,
        selectedBulkRepairOptionIndex,
        selectedBulkInstructOptionIndex,
        navigableItems,
        navigableItemsInView,
        viewOffset,
        contentScrollIndex,
        availableBodyHeight,
        hasRejectedFiles,
    } = useReviewScreen();

    if (!transaction) {
        return <Text>Loading review...</Text>;
    }
    const { hash, message, prompt = '', reasoning = '' } = transaction;

    const renderBody = () => {
        if (bodyView === REVIEW_BODY_VIEWS.NONE) return null;

        if (bodyView === REVIEW_BODY_VIEWS.COMMIT_MESSAGE) {
            const messageText = message || '';
            return (
                <Box flexDirection="column">
                    <ContentView
                        title="COMMIT MESSAGE"
                        content={messageText}
                        scrollIndex={contentScrollIndex}
                        maxHeight={Math.max(1, availableBodyHeight)}
                    />
                </Box>
            );
        }

        if (bodyView === REVIEW_BODY_VIEWS.PROMPT) {
            const promptText = prompt || '';
            return (
                <Box flexDirection="column">
                    <ContentView
                        title="PROMPT"
                        content={promptText}
                        scrollIndex={contentScrollIndex}
                        maxHeight={Math.max(1, availableBodyHeight)}
                    />
                </Box>
            );
        }

        if (bodyView === REVIEW_BODY_VIEWS.REASONING) {
            const reasoningText = reasoning || '';
            const reasoningLinesCount = reasoningText.split('\n').length;
            const visibleLinesCount = 10;
            return (
                <Box flexDirection="column">
                    <ContentView
                        title="REASONING"
                        content={reasoningText}
                        scrollIndex={contentScrollIndex}
                        maxHeight={Math.max(1, availableBodyHeight)}
                    />
                    {reasoningLinesCount > visibleLinesCount && (
                        <Text color="gray">
                            Showing lines {contentScrollIndex + 1}-{Math.min(contentScrollIndex + visibleLinesCount, reasoningLinesCount)}{' '}
                            of {reasoningLinesCount}
                        </Text>
                    )}
                </Box>
            );
        }
        
        if (bodyView === REVIEW_BODY_VIEWS.DIFF) {
            const currentItem = navigableItems[selectedItemIndex];
            const selectedFile = currentItem?.type === 'file' ? files.find(f => f.id === currentItem.id) : undefined;
            if (!selectedFile) return null;
            return (
                <ContentView
                    title={`DIFF: ${selectedFile.path}`}
                    content={selectedFile.diff}
                    highlight="diff"
                    isExpanded={true}
                    scrollIndex={contentScrollIndex}
                />
            );
        }

        if (bodyView === REVIEW_BODY_VIEWS.SCRIPT_OUTPUT) {
             const currentItem = navigableItems[selectedItemIndex];
             const scriptItems = navigableItems.filter((i): i is { type: 'script'; id: string } => i.type === 'script');
             const scriptIndex = currentItem?.type === 'script'
                ? scriptItems.findIndex(i => i.id === currentItem.id)
                : -1;
             const selectedScript = scripts[scriptIndex] || null;
             if (!selectedScript) return null;
             
             const outputLines = selectedScript.output.split('\n');
             const errorLines = outputLines.filter((line: string) =>
                line.includes('Error') || line.includes('Warning'),
             );
             
             return (
                <Box flexDirection="column">
                    <Text>
                        {selectedScript.command.includes('lint') ? 'LINTER' : 'SCRIPT'} OUTPUT: `{selectedScript.command}`
                    </Text>
                    <Box marginTop={1} flexDirection="column">
                        {outputLines.map((line: string, index: number) => {
                            const isError = line.includes('Error');
                            const isWarning = line.includes('Warning');
                            const isHighlighted = errorLines[scriptErrorIndex] === line;
                            
                            return (
                                <Text 
                                    key={index} 
                                    color={isError ? 'red' : isWarning ? 'yellow' : undefined}
                                    bold={isHighlighted}
                                    backgroundColor={isHighlighted ? 'blue' : undefined}
                                >
                                    {line}
                                </Text>
                            );
                        })}
                    </Box>
                    {errorLines.length > 0 && (
                        <Text color="gray">
                            Error {scriptErrorIndex + 1} of {errorLines.length} highlighted
                        </Text>
                    )}
                </Box>
             );
        }

        if (bodyView === REVIEW_BODY_VIEWS.CONFIRM_HANDOFF) {
            return (
                <Box flexDirection="column" gap={1}>
                    <Text bold>HANDOFF TO EXTERNAL AGENT</Text>
                    <Box flexDirection="column">
                        <Text>This action will:</Text>
                        <Text>1. Copy a detailed prompt to your clipboard for an agentic AI.</Text>
                        <Text>2. Mark the current transaction as &apos;Handoff&apos; and close this review.</Text>
                        <Text>3. Assume that you and the external agent will complete the work.</Text>
                    </Box>
                    <Text>Relaycode will NOT wait for a new patch. This is a final action.</Text>
                    <Text bold color="yellow">Are you sure you want to proceed?</Text>
                </Box>
            );
        }

        if (bodyView === REVIEW_BODY_VIEWS.BULK_REPAIR) {
            const failedFiles = files.filter((f: FileItem) => fileReviewStates.get(f.id)?.status === 'FAILED');

            return (
                <Box flexDirection="column" gap={1}>
                    <Text bold>BULK REPAIR ACTION</Text>

                    <Box flexDirection="column">
                        <Text>The following {failedFiles.length} files failed to apply:</Text>
                        {failedFiles.map((file: FileItem) => (
                            <Text key={file.id}>- {file.path}</Text>
                        ))}
                    </Box>

                    <Text>How would you like to proceed?</Text>

                    <Box flexDirection="column">
                        {BULK_REPAIR_OPTIONS.map((opt, i) => (
                            <Text key={i} color={selectedBulkRepairOptionIndex === i ? 'cyan' : undefined}>
                                {selectedBulkRepairOptionIndex === i ? '> ' : '  '}
                                {opt}
                            </Text>
                        ))}
                    </Box>
                </Box>
            );
        }

        if (bodyView === REVIEW_BODY_VIEWS.BULK_INSTRUCT) {
            const rejectedFiles = files.filter((f: FileItem) => fileReviewStates.get(f.id)?.status === 'REJECTED');

            return (
                <Box flexDirection="column" gap={1}>
                    <Text bold>BULK INSTRUCTION ACTION</Text>

                    <Box flexDirection="column">
                        <Text>The following {rejectedFiles.length} files were rejected:</Text>
                        {rejectedFiles.map((file: FileItem) => (
                            <Text key={file.id}>- {file.path}</Text>
                        ))}
                    </Box>
                    <Box flexDirection="column" marginTop={1}>
                        {BULK_INSTRUCT_OPTIONS.map((opt, i) => (
                            <Text key={i} color={selectedBulkInstructOptionIndex === i ? 'cyan' : undefined}>
                                {selectedBulkInstructOptionIndex === i ? '> ' : '  '}
                                {opt}
                            </Text>
                        ))}
                    </Box>
                </Box>
            );
        }

        return null;
    };

    const renderFooter = () => {
        // Contextual footer for body views
        switch (bodyView) {
            case REVIEW_BODY_VIEWS.COMMIT_MESSAGE:
                return <ActionFooter actions={REVIEW_FOOTER_ACTIONS.COMMIT_MESSAGE_VIEW}/>;
            case REVIEW_BODY_VIEWS.PROMPT:
                return <ActionFooter actions={REVIEW_FOOTER_ACTIONS.PROMPT_VIEW} />;
            case REVIEW_BODY_VIEWS.DIFF:
                return <ActionFooter actions={REVIEW_FOOTER_ACTIONS.DIFF_VIEW}/>;
            case REVIEW_BODY_VIEWS.REASONING:
                return <ActionFooter actions={REVIEW_FOOTER_ACTIONS.REASONING_VIEW}/>;
            case REVIEW_BODY_VIEWS.SCRIPT_OUTPUT:
                return <ActionFooter actions={REVIEW_FOOTER_ACTIONS.SCRIPT_OUTPUT_VIEW}/>;
            case REVIEW_BODY_VIEWS.BULK_REPAIR:
                return <Text>{REVIEW_FOOTER_ACTIONS.BULK_REPAIR_VIEW.text}</Text>;
            case REVIEW_BODY_VIEWS.BULK_INSTRUCT:
                return <Text>{REVIEW_FOOTER_ACTIONS.BULK_INSTRUCT_VIEW.text}</Text>;
            case REVIEW_BODY_VIEWS.CONFIRM_HANDOFF:
                return <ActionFooter actions={REVIEW_FOOTER_ACTIONS.HANDOFF_CONFIRM_VIEW}/>;
        }

        // Dynamic Main footer
        const currentItem = navigableItems[selectedItemIndex];
        const hasFailedFiles = Array.from(fileReviewStates.values()).some(s => s.status === 'FAILED');
        const fileState = currentItem?.type === 'file' ? fileReviewStates.get(currentItem.id) : undefined;

        const footerConfig = {
            isFileSelected: currentItem?.type === 'file',
            fileStatus: fileState?.status as 'FAILED' | 'REJECTED' | 'OTHER' | undefined,
            currentItemType: currentItem?.type as 'file' | 'script' | 'reasoning' | 'prompt' | undefined,
            hasFailedFiles,
            hasRejectedFiles,
            hasApprovedFiles: approvedFilesCount > 0,
        };
        return <ActionFooter actions={REVIEW_FOOTER_ACTIONS.MAIN_VIEW(footerConfig)} />;
    };

    return (
        <ScreenLayout title="REVIEW" footer={renderFooter()}>
            {/* Navigator Section */}
            <Box flexDirection="column" marginY={1}>
                <Box flexDirection="column">
                    <Text>{hash} · {message}</Text>
                    <Box>
                        <Text>
                            (<Text color="green">+{totalLinesAdded}</Text>/<Text color="red">-{totalLinesRemoved}</Text>)
                            {' '}| {numFiles} Files · ({approvedFilesCount}/{numFiles} Appr)
                            {' '}| Showing {viewOffset + 1}-
                            {Math.min(viewOffset + navigableItemsInView.length, navigableItems.length)}{' '}
                            of {navigableItems.length}
                        </Text>
                        {patchStatus === 'PARTIAL_FAILURE' && scripts.length === 0 && (
                            <Text> · Scripts: SKIPPED</Text>
                        )}
                        {patchStatus === 'PARTIAL_FAILURE' && <Text color="red" bold> · MULTIPLE PATCHES FAILED</Text>}
                    </Box>
                </Box>

                <Box flexDirection="column" marginTop={1}>
                    <Text color={navigableItems[selectedItemIndex]?.type === 'commit_message' ? 'cyan' : undefined}>
                        {navigableItems[selectedItemIndex]?.type === 'commit_message' ? '> ' : '  '}
                        (M)essage {bodyView === REVIEW_BODY_VIEWS.COMMIT_MESSAGE ? '▾' : '▸'}{' '}
                        {(message || '').substring(0, 50)}...
                    </Text>
                    <Text color={navigableItems[selectedItemIndex]?.type === 'prompt' ? 'cyan' : undefined}>
                        {navigableItems[selectedItemIndex]?.type === 'prompt' ? '> ' : '  '}
                        (P)rompt ▸ {(prompt || '').substring(0, 50)}...
                    </Text>
                    <Text color={navigableItems[selectedItemIndex]?.type === 'reasoning' ? 'cyan' : undefined}>
                        {navigableItems[selectedItemIndex]?.type === 'reasoning' ? '> ' : '  '}
                        (R)easoning ({(reasoning || '').split('\n\n').length} steps){' '}
                        {bodyView === REVIEW_BODY_VIEWS.REASONING ? '▾' : '▸'}{' '}
                        {((reasoning || '').split('\n')[0] ?? '').substring(0, 40)}...
                    </Text>
                </Box>
            </Box>

            {/* Script Results (if any) */}
            {scripts.length > 0 && navigableItemsInView.some(i => i.type === 'script') && (
                <>
                    <Box flexDirection="column" marginY={1}>
                        {scripts.map((script: ScriptResult) => {
                            const itemInViewIndex = navigableItemsInView.findIndex(i => i.type === 'script' && i.id === script.command);
                            if (itemInViewIndex === -1) return null;
                            
                            const isSelected = selectedItemIndex === viewOffset + itemInViewIndex;
                            return (
                                <ScriptItemRow
                                    key={script.command} script={script}
                                    isSelected={isSelected}
                                    isExpanded={bodyView === REVIEW_BODY_VIEWS.SCRIPT_OUTPUT && isSelected}
                                />
                            );
                        })}
                    </Box>
                </>
            )}
            
            {/* Files Section */}
            <Box flexDirection="column" marginY={1}>
                <Text bold>FILES</Text>
                {files.map((file: FileItem) => {
                    const itemInViewIndex = navigableItemsInView.findIndex(i => i.type === 'file' && i.id === file.id);
                    if (itemInViewIndex === -1) return null; // Only render if visible

                    const isFocused = selectedItemIndex === viewOffset + itemInViewIndex;
                    const reviewState = fileReviewStates.get(file.id);
                    
                    return (
                        <FileItemRow key={file.id} file={file} isFocused={isFocused} reviewState={reviewState || { status: 'AWAITING' }} />
                    );
                })}
            </Box>

            {/* Body Viewport */}
            {bodyView !== REVIEW_BODY_VIEWS.NONE && (
                <Box marginY={1}>
                    {renderBody()}
                </Box>
            )}
        </ScreenLayout>
    );
};

export default ReviewScreen;
````

## File: src/components/SettingsScreen.tsx
````typescript
import { Box, Text } from 'ink';
import TextInput from 'ink-text-input';
import ScreenLayout from './layout/ScreenLayout';
import { useSettingsScreen } from '../hooks/useSettingsScreen';
import { SETTINGS_FOOTER_ACTIONS } from '../constants/settings.constants';
import ActionFooter from './ActionFooter';

const SettingsScreen = () => {
    const {
        activeField,
        provider,
        setProvider,
        filteredProviders,
        providerSelectionIndex,
        apiKey,
        setApiKey,
        model,
        setModel,
        isApiKeyFocused,
        isModelFocused,
        filteredModels,
        modelSelectionIndex,
    } = useSettingsScreen();

    return (
        <ScreenLayout
            title="SETTINGS"
            footer={<ActionFooter actions={SETTINGS_FOOTER_ACTIONS} />}
        >
            <Box flexDirection="column" gap={1}>
                <Text>Configure your AI provider. Your API key will be stored locally.</Text>

                <Box flexDirection="column" marginTop={1}>
                    <Text bold={activeField === 'provider'}>
                        {activeField === 'provider' ? '> ' : '  '}AI Provider: (type to search)
                    </Text>
                    <Box paddingLeft={2}>
                        <TextInput
                            value={provider}
                            onChange={setProvider}
                            onSubmit={() => {}}
                            placeholder="OpenRouter"
                            focus={activeField === 'provider'}
                        />
                    </Box>
                    {activeField === 'provider' && filteredProviders.length > 0 && provider !== (filteredProviders[providerSelectionIndex]?.label || '') && (
                        <Box flexDirection="column" paddingLeft={4} marginTop={1}>
                            {filteredProviders.map((p, index) => (
                                <Text key={p.value} color={providerSelectionIndex === index ? 'cyan' : undefined}>
                                    {p.label}
                                </Text>
                            ))}
                        </Box>
                    )}
                </Box>

                <Box flexDirection="column">
                    <Text bold={isApiKeyFocused}>
                        {isApiKeyFocused ? '> ' : '  '}API Key:
                    </Text>
                    <Box paddingLeft={2}>
                        <TextInput
                            value={apiKey}
                            onChange={setApiKey}
                            onSubmit={() => {}}
                            placeholder="sk-or-v1-..."
                            mask="*"
                            focus={isApiKeyFocused}
                        />
                    </Box>
                </Box>

                <Box flexDirection="column">
                    <Text bold={isModelFocused}>
                        {isModelFocused ? '> ' : '  '}Model: (type to search)
                    </Text>
                    <Box paddingLeft={2}>
                         <TextInput
                            value={model}
                            onChange={setModel}
                            onSubmit={() => {}}
                            placeholder="meta-llama/llama-3-8b-instruct"
                            focus={isModelFocused}
                        />
                    </Box>
                    {isModelFocused && filteredModels.length > 0 && model !== (filteredModels[modelSelectionIndex] || '') && (
                        <Box flexDirection="column" paddingLeft={4} marginTop={1}>
                            {filteredModels.map((m, index) => (
                                <Text key={m} color={modelSelectionIndex === index ? 'cyan' : undefined}>
                                    {m}
                                </Text>
                            ))}
                        </Box>
                    )}
                </Box>
            </Box>
        </ScreenLayout>
    );
};

export default SettingsScreen;
````

## File: src/constants/review.constants.ts
````typescript
import type { ApplyStep } from '../stores/review.store';
import type { ActionItem } from '../types/actions.types';

/**
 * Constants for the Review screen and process.
 */
export const INITIAL_APPLY_STEPS: ApplyStep[] = [
    { id: 'snapshot', title: 'Reading initial file snapshot...', status: 'pending' },
    { id: 'memory', title: 'Applying operations to memory...', status: 'pending', substeps: [] },
    { id: 'disk', title: 'Writing changes to disk...', status: 'pending', substeps: [] },
    { id: 'post-command', title: 'Running post-command script...', status: 'pending', substeps: [] },
    { id: 'linter', title: 'Analyzing changes with linter...', status: 'pending', substeps: [] },
];

export const INITIAL_AI_PROCESSING_STEPS: ApplyStep[] = [
    { id: 'prompt', title: 'Preparing auto-repair prompts...', status: 'pending' },
    { id: 'request', title: 'Requesting fixes from AI...', status: 'pending', substeps: [] },
    { id: 'parse', title: 'Parsing AI responses...', status: 'pending' },
    { id: 'apply', title: 'Applying new patches...', status: 'pending', substeps: [] },
];

export const REVIEW_BODY_VIEWS = {
    COMMIT_MESSAGE: 'commit_message',
    DIFF: 'diff',
    PROMPT: 'prompt',
    REASONING: 'reasoning',
    SCRIPT_OUTPUT: 'script_output',
    BULK_REPAIR: 'bulk_repair',
    CONFIRM_HANDOFF: 'confirm_handoff',
    BULK_INSTRUCT: 'bulk_instruct',
    NONE: 'none',
} as const;

export const PATCH_STATUS = {
    SUCCESS: 'SUCCESS',
    PARTIAL_FAILURE: 'PARTIAL_FAILURE',
} as const;

export const BULK_REPAIR_OPTIONS = [
    '(1) Copy Bulk Re-apply Prompt (for single-shot AI)',
    '(2) Bulk Change Strategy & Re-apply',
    '(3) Handoff to External Agent',
    '(4) Bulk Abandon All Failed Files',
    '(5) Auto-repair with AI',
    '(Esc) Cancel',
] as const;

export const BULK_INSTRUCT_OPTIONS = [
    '(1) Copy Bulk Re-instruct Prompt (for single-shot AI)',
    '(2) Handoff to External Agent',
    '(3) Bulk Un-reject All Files (revert to original)',
    '(4) Cancel',
] as const;

interface ReviewFooterConfig {
    isFileSelected: boolean;
    fileStatus?: 'FAILED' | 'REJECTED' | 'OTHER';
    currentItemType?: 'file' | 'script' | 'reasoning' | 'prompt' | 'commit_message';
    hasFailedFiles: boolean;
    hasRejectedFiles: boolean;
    hasApprovedFiles: boolean;
}

export const REVIEW_FOOTER_ACTIONS = {
    DIFF_VIEW: [
        { key: '↑↓', label: 'Next/Prev File' },
        { key: 'PgUp/PgDn', label: 'Scroll' },
        { key: '←/D/Esc', label: 'Back' },
    ] as const,
    PROMPT_VIEW: [
        { key: '↑↓', label: 'Next/Prev Item' },
        { key: 'PgUp/PgDn', label: 'Scroll' },
        { key: '←/P/Ent', label: 'Collapse' },
        { key: 'C', label: 'Copy Mode' },
    ] as const,
    REASONING_VIEW: [
        { key: '↑↓', label: 'Next/Prev Item' },
        { key: 'PgUp/PgDn', label: 'Scroll' },
        { key: '←/R/Ent', label: 'Collapse' },
        { key: 'C', label: 'Copy Mode' },
    ] as const,
    COMMIT_MESSAGE_VIEW: [
        { key: '↑↓', label: 'Next/Prev Item' },
        { key: 'PgUp/PgDn', label: 'Scroll' },
        { key: '←/M/Ent', label: 'Collapse' },
        { key: 'C', label: 'Copy Mode' },
    ] as const,
    SCRIPT_OUTPUT_VIEW: [
        { key: '↑↓', label: 'Next/Prev Item' },
        { key: 'PgUp/PgDn', label: 'Scroll' },
        { key: 'J↓/K↑', label: 'Next/Prev Error' },
        { key: 'C', label: 'Copy Output' },
        { key: '←/Ent/Esc', label: 'Back' },
    ] as const,
    BULK_REPAIR_VIEW: { text: 'Use (↑↓) Nav · (Enter) Select · (1-4) Jump · (Esc) Cancel' } as const,
    BULK_INSTRUCT_VIEW: { text: 'Use (↑↓) Nav · (Enter) Select · (1-4) Jump · (Esc) Cancel' } as const,
    HANDOFF_CONFIRM_VIEW: [
        { key: 'Enter', label: 'Confirm Handoff' },
        { key: 'Esc', label: 'Cancel' },
    ] as const,
    MAIN_VIEW: (config: ReviewFooterConfig): ActionItem[] => {
        const actions: ActionItem[] = [{ key: '↑↓', label: 'Nav' }];

        if (config.isFileSelected) {
            if (config.fileStatus !== 'FAILED') actions.push({ key: 'Spc', label: 'Toggle' });
            actions.push({ key: 'D/Ent', label: 'Diff' });
            if (config.fileStatus === 'FAILED') actions.push({ key: 'T', label: 'Try Repair' });
            if (config.fileStatus === 'REJECTED') actions.push({ key: 'I', label: 'Instruct' });
        } else if (config.currentItemType === 'script') {
            actions.push({ key: 'Ent', label: 'Expand Details' });
        } else {
            actions.push({ key: 'Ent', label: 'Expand' });
        }

        actions.push({ key: 'M', label: 'Message' });
        actions.push({ key: 'P', label: 'Prompt' });
        actions.push({ key: 'R', label: 'Reasoning' });
        if (config.hasFailedFiles) actions.push({ key: 'Shift+T', label: 'Bulk Repair' });
        if (config.hasRejectedFiles) actions.push({ key: 'Shift+I', label: 'Bulk Instruct' });

        actions.push({ key: 'C', label: 'Copy' });

        if (config.hasApprovedFiles) actions.push({ key: 'A', label: 'Approve' });
        actions.push({ key: 'X', label: 'Reject Tx' });
        actions.push({ key: '←/Q/Esc', label: 'Back' });
        return actions;
    },
};

export const getReviewProcessingFooterActions = (
    isSkippable: boolean,
): readonly ActionItem[] => {
    const actions: ActionItem[] = [{ key: 'Ctrl+C', label: 'Cancel Process' }];
    if (isSkippable) {
        actions.push({ key: 'S', label: 'Skip Script' });
    }
    return actions;
};
````

## File: src/data/mocks.ts
````typescript
import type { Transaction } from '../types/domain.types';

const mockReasoning1 = `1. Identified a potential uncaught exception in the \`restoreSnapshot\` function
   if a file operation fails midway through a loop of many files. This could
   leave the project in a partially-reverted, inconsistent state.

2. Wrapped the file restoration loop in a \`Promise.all\` and added a dedicated
   error collection array. This ensures that all file operations are
   attempted and that a comprehensive list of failures is available
   afterward for better error reporting or partial rollback logic.
`;

export const allMockTransactions: Transaction[] = [
    {
        id: '1',
        timestamp: Date.now() - 10 * 1000,
        status: 'PENDING',
        hash: 'e4a7c112',
        message: 'fix: add missing error handling',
        prompt: 'Rename the `calculateChanges` utility to `computeDelta` across all files and update imports accordingly.',
        reasoning: mockReasoning1,
        files: [
            { id: '1-1', type: 'MOD', path: 'src/core/transaction.ts', linesAdded: 18, linesRemoved: 5, diff: '--- a/src/core/transaction.ts\n+++ b/src/core/transaction.ts\n@@ -15,7 +15,7 @@ export class Transaction {\n   }\n\n-  calculateChanges(): ChangeSet {\n+  computeDelta(): ChangeSet {\n     return this.changes;\n   }\n }', strategy: 'replace' },
            { id: '1-2', type: 'MOD', path: 'src/utils/logger.ts', linesAdded: 0, linesRemoved: 0, diff: '', strategy: 'standard-diff' },
            { id: '1-3', type: 'MOD', path: 'src/commands/apply.ts', linesAdded: 0, linesRemoved: 0, diff: '', strategy: 'standard-diff' },
        ],
        operations: [
            { type: 'write', path: 'src/core/transaction.ts', content: '--- a/src/core/transaction.ts\n+++ b/src/core/transaction.ts\n@@ -15,7 +15,7 @@ export class Transaction {\n   }\n\n-  calculateChanges(): ChangeSet {\n+  computeDelta(): ChangeSet {\n     return this.changes;\n   }\n }', patchStrategy: 'replace' },
            { type: 'write', path: 'src/utils/logger.ts', content: '--- a/src/utils/logger.ts\n+++ b/src/utils/logger.ts\n@@ -10,7 +10,7 @@\n-const NON_EXISTENT_LINE = "foo";\n+const a_new_line = "bar";', patchStrategy: 'standard-diff' },
            { type: 'write', path: 'src/commands/apply.ts', content: '// New apply content', patchStrategy: 'replace' },
        ],
        stats: { files: 3, linesAdded: 18, linesRemoved: 5 },
    },
    {
        id: '2',
        timestamp: Date.now() - 15 * 1000,
        status: 'PENDING',
        hash: '4b9d8f03',
        message: 'refactor: simplify clipboard logic',
        prompt: 'Simplify the clipboard logic using an external library...',
        reasoning: 'The existing clipboard logic was complex and platform-dependent. Using the `clipboardy` library simplifies the code and improves reliability across different operating systems.',
        files: [
            { id: '2-1', type: 'MOD', path: 'src/core/clipboard.ts', linesAdded: 15, linesRemoved: 8, diff: '--- a/src/core/clipboard.ts\n+++ b/src/core/clipboard.ts\n@@ -1,5 +1,6 @@\n import { copy as copyToClipboard } from \'clipboardy\';', strategy: 'replace' },
            { id: '2-2', type: 'MOD', path: 'src/utils/shell.ts', linesAdded: 7, linesRemoved: 3, diff: '--- a/src/utils/shell.ts\n+++ b/src/utils/shell.ts', strategy: 'standard-diff' },
        ],
        operations: [
            { type: 'write', path: 'src/core/clipboard.ts', content: '--- a/src/core/clipboard.ts\n+++ b/src/core/clipboard.ts\n@@ -1,5 +1,6 @@\n import { copy as copyToClipboard } from \'clipboardy\';', patchStrategy: 'replace' },
            { type: 'write', path: 'src/utils/shell.ts', content: '--- a/src/utils/shell.ts\n+++ b/src/utils/shell.ts', patchStrategy: 'standard-diff' },
        ],
        stats: { files: 2, linesAdded: 22, linesRemoved: 11 },
        scripts: [
            { command: 'bun run test', success: true, duration: 2.3, summary: 'Passed (37 tests)', output: '... test output ...' },
            { command: 'bun run lint', success: false, duration: 1.2, summary: '1 Error, 3 Warnings', output: 'src/core/clipboard.ts\n  45:12  Error    \'clipboardy\' is assigned a value but never used. (@typescript-eslint/no-unused-vars)\n  88:5   Warning  Unexpected console statement. (no-console)' },
        ],
    },
    {
        id: '3',
        timestamp: Date.now() - 5 * 60 * 1000,
        status: 'APPLIED',
        hash: '8a3f21b8',
        message: 'feat: implement new dashboard UI',
        prompt: 'The user requested to add more robust error handling to the `restoreSnapshot` function. Specifically, it should not halt on the first error but instead attempt all file restorations and then report a summary of any failures.',
        reasoning: mockReasoning1,
        files: [
            { id: '3-1', type: 'MOD', path: 'src/core/transaction.ts', linesAdded: 18, linesRemoved: 5, diff: '... diff ...' },
            { id: '3-2', type: 'MOD', path: 'src/utils/logger.ts', linesAdded: 7, linesRemoved: 3, diff: '... diff ...' },
            { id: '3-3', type: 'DEL', path: 'src/utils/old-helper.ts', linesAdded: 0, linesRemoved: 30, diff: '... diff ...' },
        ],
        operations: [
            { type: 'write', path: 'src/core/transaction.ts', content: '// New transaction content', patchStrategy: 'replace' },
            { type: 'write', path: 'src/utils/logger.ts', content: '// New logger content', patchStrategy: 'replace' },
            { type: 'delete', path: 'src/utils/old-helper.ts' },
        ],
        stats: { files: 3, linesAdded: 25, linesRemoved: 38 },
    },
    { id: '4', timestamp: Date.now() - 8 * 60 * 1000, status: 'REVERTED', hash: 'b2c9e04d', message: 'Reverting transaction 9c2e1a05' },
    { id: '5', timestamp: Date.now() - 9 * 60 * 1000, status: 'FAILED', hash: '9c2e1a05', message: 'style: update button component (Linter errors: 5)' },
    { id: '6', timestamp: Date.now() - 12 * 60 * 1000, status: 'COMMITTED', hash: 'c7d6b5e0', message: 'docs: update readme with TUI spec' },
];

/**
 * Creates a deep copy of the mock transactions to prevent state mutations.
 */
export const createMockTransactions = (): Transaction[] => {
    return JSON.parse(JSON.stringify(allMockTransactions));
};
````

## File: src/hooks/useDebugLogScreen.tsx
````typescript
import { useState, useEffect, useMemo } from 'react';
import { useInput } from 'ink';
import { useLogStore } from '../stores/log.store';
import { useViewStore } from '../stores/view.store';
import { useViewport } from './useViewport';
import { DEBUG_LOG_MODES } from '../constants/log.constants';
import { OVERLAYS } from '../constants/view.constants';
import { UI_CONFIG } from '../config/ui.config';
import { useListNavigator } from './useListNavigator';

export const useDebugLogScreen = () => {
    const logs = useLogStore(s => s.logs);
    const clearLogs = useLogStore(s => s.actions.clearLogs);
    const setActiveOverlay = useViewStore(s => s.actions.setActiveOverlay);

    const [selectedIndex, setSelectedIndex] = useState(0);
    const [mode, setMode] = useState<keyof typeof DEBUG_LOG_MODES>('LIST');
    const [filterQuery, setFilterQuery] = useState('');

    const filteredLogs = useMemo(() => logs.filter(log =>
        log.message.toLowerCase().includes(filterQuery.toLowerCase()),
    ), [logs, filterQuery]);

    // Reset index to top when filter changes
    useEffect(() => {
        setSelectedIndex(0);
    }, [filterQuery]);

    // Clamp index if it's out of bounds after logs change for other reasons
    useEffect(() => {
        if (selectedIndex >= filteredLogs.length) {
            setSelectedIndex(Math.max(0, filteredLogs.length - 1));
        }
    }, [filteredLogs.length, selectedIndex]);

    // Header, borders, footer, filter line
    const { viewOffset, viewportHeight } = useViewport({
        selectedIndex,
        itemCount: filteredLogs.length,
        layoutConfig: UI_CONFIG.layout.debugLog,
    });

    const isOverlayActive = useViewStore.getState().activeOverlay === OVERLAYS.LOG;

    useInput((_input, key) => {
        if (mode === DEBUG_LOG_MODES.FILTER) {
            if (key.escape || key.return) {
                setMode(DEBUG_LOG_MODES.LIST);
            }
        }
    }, { isActive: isOverlayActive && mode === DEBUG_LOG_MODES.FILTER });

    useListNavigator({
        itemCount: filteredLogs.length,
        viewportHeight,
        selectedIndex,
        onIndexChange: setSelectedIndex,
        isActive: isOverlayActive && mode === DEBUG_LOG_MODES.LIST,
        onKey: (input, key) => {
            if (key.escape || key.leftArrow) {
                setActiveOverlay(OVERLAYS.NONE);
                return;
            }
            if (input.toLowerCase() === 'c') {
                clearLogs();
                setFilterQuery('');
                setSelectedIndex(0);
                return;
            }
            if (input.toLowerCase() === 'f') {
                setMode(DEBUG_LOG_MODES.FILTER);
            }
        }
    });

    const logsInView = filteredLogs.slice(viewOffset, viewOffset + viewportHeight);

    return {
        logsInView,
        logCount: logs.length,
        filteredLogCount: filteredLogs.length,
        selectedIndex,
        mode,
        filterQuery,
        setFilterQuery,
        viewOffset,
    };
};
````

## File: src/hooks/useReviewProcessingScreen.tsx
````typescript
import { useState, useEffect, useMemo } from 'react';
import { useInput } from 'ink';
import { useReviewStore } from '../stores/review.store';
import { useTransactionStore, selectSelectedTransaction } from '../stores/transaction.store';

export const useReviewProcessingScreen = () => {
    const {
        applySteps,
        processingStartTime,
        isCancelling,
        patchStatus,
        actions: { cancelProcessing, skipCurrentStep },
    } = useReviewStore();

    const transaction = useTransactionStore(selectSelectedTransaction);
    const isProcessing = processingStartTime !== null;

    const [now, setNow] = useState(Date.now());

    useEffect(() => {
        if (!isProcessing) return;
        const timer = setInterval(() => setNow(Date.now()), 100);
        return () => clearInterval(timer);
    }, [isProcessing]);

    const elapsedTime = isProcessing ? (now - processingStartTime) / 1000 : 0;

    const isSkippable = useMemo(() => {
        const activeStep = applySteps.find(step => step.status === 'active');
        return activeStep?.id === 'post-command';
    }, [applySteps]);

    // --- Input Handling ---

    // Handle Ctrl+C by listening to stdin. This is more reliable than useInput for Ctrl+C,
    // as it prevents the default terminal behavior of exiting the process.
    useEffect(() => {
        const onData = (data: Buffer) => {
            // Check for Ctrl+C
            if (data.toString() === '\u0003') {
                cancelProcessing();
            }
        };

        if (isProcessing && !isCancelling) {
            process.stdin.on('data', onData);
            return () => {
                process.stdin.removeListener('data', onData);
            };
        }
    }, [isProcessing, isCancelling, cancelProcessing]);

    useInput(
        (input) => {
            if (input.toLowerCase() === 's' && isSkippable) {
                skipCurrentStep();
            }
        },
        { isActive: isProcessing && !isCancelling },
    );

    return {
        transaction,
        applySteps,
        isProcessing,
        isCancelling,
        patchStatus,
        elapsedTime,
        now,
        isSkippable,
    };
};
````

## File: src/hooks/useReviewScreen.tsx
````typescript
import { useMemo } from 'react';
import { useInput, type Key } from 'ink';
import { useReviewStore } from '../stores/review.store';
import { useAppStore } from '../stores/app.store';
import { useNotificationStore } from '../stores/notification.store';
import { useCopyStore } from '../stores/copy.store';
import { useTransactionStore, selectSelectedTransaction } from '../stores/transaction.store';
import type { FileItem } from '../types/domain.types';
import { useLayout } from './useLayout';
import { useContentViewport } from './useContentViewport';
import { UI_CONFIG } from '../config/ui.config';
import { REVIEW_BODY_VIEWS } from '../constants/review.constants';
import { useListNavigator } from './useListNavigator';
import type { ReviewBodyView } from '../stores/review.store';
import { useViewport } from './useViewport';

type NavigableItem =
    | { type: 'commit_message' }
    | { type: 'prompt' }
    | { type: 'reasoning' }
    | { type: 'script'; id: string }
    | { type: 'file'; id: string };

export const useReviewScreen = () => { // eslint-disable-line max-lines-per-function
    const store = useReviewStore();
    const {
        selectedItemIndex,
        bodyView,
        patchStatus,
        selectedBulkRepairOptionIndex,
        selectedBulkInstructOptionIndex,
    } = store;

    const transaction = useTransactionStore(selectSelectedTransaction);
    const { showDashboardScreen } = useAppStore(s => s.actions);

    const scriptCount = transaction?.scripts?.length || 0;
    const fileCount = transaction?.files?.length || 0;

    const layout = UI_CONFIG.layout.review;

    // Layout for the main navigable item list (prompt, reasoning, files, etc.)
    const mainListLayoutConfig = useMemo(() => ({
        header: layout.header,
        fixedRows: layout.fixedRows,
        marginsY: layout.marginsY,
        separators: layout.separators,
        footer: layout.footer,
        dynamicRows: {
            count: bodyView !== REVIEW_BODY_VIEWS.NONE ? layout.bodyHeightReservation : 0,
        },
    }), [bodyView, layout]);

    const { remainingHeight: listViewportHeight } = useLayout(mainListLayoutConfig);
    const { viewOffset } = useViewport({
        selectedIndex: selectedItemIndex,
        itemCount: 100,
        layoutConfig: mainListLayoutConfig,
    });

    // Layout for the body content (diff, reasoning, etc.)
    const bodyLayoutConfig = useMemo(() => ({
        header: layout.header,
        separators: layout.separators,
        fixedRows: 2, // meta
        marginsY: 1 + 1 + 1, // meta, scripts, files
        footer: 2,
        dynamicRows: { count: 2 + scriptCount + 1 + fileCount }, // prompt, reasoning, scripts, 'FILES' header, files
    }), [layout, scriptCount, fileCount]);

    const { remainingHeight: availableBodyHeight } = useLayout(bodyLayoutConfig);

    const navigableItems = useMemo((): NavigableItem[] => {
        if (!transaction) return [];
        const scriptItems: NavigableItem[] = (transaction.scripts || []).map(s => ({ type: 'script', id: s.command }));
        const fileItems: NavigableItem[] = (transaction.files || []).map(f => ({ type: 'file', id: f.id }));
        return [{ type: 'commit_message' }, { type: 'prompt' }, { type: 'reasoning' }, ...scriptItems, ...fileItems];
    }, [transaction]);

    const contentLineCount = useMemo(() => {
        const currentItem = navigableItems[selectedItemIndex];
        switch (bodyView) { //
            case REVIEW_BODY_VIEWS.COMMIT_MESSAGE:
                return (transaction?.message || '').split('\n').length;
            case REVIEW_BODY_VIEWS.REASONING:
                return (transaction?.reasoning || '').split('\n').length;
            case REVIEW_BODY_VIEWS.PROMPT:
                return (transaction?.prompt || '').split('\n').length;
            case REVIEW_BODY_VIEWS.DIFF: {
                if (currentItem?.type !== 'file') return 0;
                const selectedFile = (transaction?.files || []).find(f => f.id === currentItem.id);
                return (selectedFile?.diff || '').split('\n').length;
            }
            case REVIEW_BODY_VIEWS.SCRIPT_OUTPUT: {
                if (currentItem?.type !== 'script') return 0;
                const selectedScript = (transaction?.scripts || []).find(s => s.command === currentItem.id);
                return (selectedScript?.output || '').split('\n').length;
            }
            default: return 0;
        }
    }, [bodyView, navigableItems, selectedItemIndex, transaction]);
    const contentViewport = useContentViewport({ contentLineCount, viewportHeight: availableBodyHeight });

    const navigableItemsInView = navigableItems.slice(viewOffset, viewOffset + listViewportHeight);

    // Memoize files to prevent re-renders, fixing the exhaustive-deps lint warning.
    const files: FileItem[] = useMemo(() => transaction?.files || [], [transaction]);
    const fileReviewStates = useReviewStore(s => s.fileReviewStates);

    const reviewStats = useMemo(() => {
        const approvedFiles = files.filter(f => fileReviewStates.get(f.id)?.status === 'APPROVED');
        return {
            totalFiles: files.length,
            totalLinesAdded: files.reduce((sum, f) => sum + f.linesAdded, 0),
            totalLinesRemoved: files.reduce((sum, f) => sum + f.linesRemoved, 0),
            numFiles: files.length,
            approvedFilesCount: approvedFiles.length,
        };
    }, [files, fileReviewStates]);

    const hasRejectedFiles = useMemo(() => {
        if (!fileReviewStates) return false;
        return Array.from(fileReviewStates.values()).some(s => s.status === 'REJECTED');
    }, [fileReviewStates]);

    const { approvedFilesCount } = reviewStats;

    const isFileSelected = navigableItems[selectedItemIndex]?.type === 'file';

    const scripts = transaction?.scripts || [];

    const {
        setSelectedItemIndex, toggleBodyView, setBodyView, approve,
        rejectTransaction, tryRepairFile, tryInstruct, showBulkRepair, showBulkInstruct,
        executeBulkRepairOption, executeBulkInstructOption, confirmHandoff,
        navigateScriptErrorUp, navigateScriptErrorDown, toggleFileApproval,
        rejectAllFiles, navigateBulkRepairUp, navigateBulkRepairDown,
        navigateBulkInstructUp, navigateBulkInstructDown,
    } = store.actions;

    const openCopyMode = () => {
        if (!transaction) return;
        const currentItem = navigableItems[selectedItemIndex];
        const selectedFile = currentItem?.type === 'file' ? files.find(f => f.id === currentItem.id) : undefined;
        useCopyStore.getState().actions.openForReview(transaction, transaction.files || [], selectedFile);
    };

    const handleIndexChange = (newIndex: number) => {
        setSelectedItemIndex(newIndex);
        contentViewport.actions.resetScroll();
    };

    const navigateToNextFile = () => {
        const nextFileIndex = navigableItems.findIndex(
            (item, index) => index > selectedItemIndex && item.type === 'file',
        );
        if (nextFileIndex !== -1) {
            setSelectedItemIndex(nextFileIndex);
        }
    };

    const navigateToPreviousFile = () => {
        // Find the last index of a file before the current one
        const prevFileIndex = navigableItems
            .slice(0, selectedItemIndex)
            .findLastIndex(item => item.type === 'file');

        if (prevFileIndex !== -1) {
            setSelectedItemIndex(prevFileIndex);
        }
    };

    // --- Input Handlers ---

    const handleGlobalInput = (input: string, key: Key): boolean => {
          // The 'q' (quit/back) is now handled by the global hotkey hook.

        const currentItem = navigableItems[selectedItemIndex];
        if (input.toLowerCase() === 'd' && currentItem?.type === 'file') {
            toggleBodyView(REVIEW_BODY_VIEWS.DIFF);
            return true;
        }

        if (key.escape) {
            switch (bodyView) {
                case REVIEW_BODY_VIEWS.BULK_REPAIR:
                case REVIEW_BODY_VIEWS.CONFIRM_HANDOFF:
                case REVIEW_BODY_VIEWS.BULK_INSTRUCT:
                    toggleBodyView(bodyView);
                    break;
                default:
                    if (bodyView !== REVIEW_BODY_VIEWS.NONE) {
                        setBodyView(REVIEW_BODY_VIEWS.NONE);
                    }
                    break;
            }
            return true;
        }
        return false;
    };

    const handleHandoffConfirmInput = (_input: string, key: Key): void => {
        if (key.return) confirmHandoff();
    };

    const handleBulkRepairInput = (input: string, key: Key): void => {
        if (key.upArrow) navigateBulkRepairUp();
        if (key.downArrow) navigateBulkRepairDown();
        if (key.return) {
            executeBulkRepairOption(selectedBulkRepairOptionIndex + 1); // Options are 1-based
            return;
        }

        if (input >= '1' && input <= '5') {
            executeBulkRepairOption(parseInt(input));
        }
    };
    
    const handleBulkInstructInput = (input: string, key: Key): void => {
        if (key.upArrow) navigateBulkInstructUp();
        if (key.downArrow) navigateBulkInstructDown();
        if (key.return) {
            executeBulkInstructOption(selectedBulkInstructOptionIndex + 1); // Options are 1-based
            return;
        }

        if (input >= '1' && input <= '3') {
            executeBulkInstructOption(parseInt(input));
        }
    };

    const handleContentScrollInput = (key: Key): boolean => {
        const contentViews: ReviewBodyView[] = [
            REVIEW_BODY_VIEWS.REASONING,
            REVIEW_BODY_VIEWS.SCRIPT_OUTPUT,
            REVIEW_BODY_VIEWS.DIFF,
            REVIEW_BODY_VIEWS.PROMPT,
        ];
        if (!contentViews.includes(bodyView)) return false;

        if (key.pageUp) { contentViewport.actions.pageUp(); return true; }
        if (key.pageDown) { contentViewport.actions.pageDown(); return true; }
        return false;
    };

    const handleReasoningInput = (input: string, _key: Key): void => {
        if (input.toLowerCase() === 'r') toggleBodyView(REVIEW_BODY_VIEWS.REASONING);
    };

    const handleScriptOutputInput = (input: string, _key: Key): void => {
        if (input.toLowerCase() === 'j') navigateScriptErrorDown();
        if (input.toLowerCase() === 'k') navigateScriptErrorUp();
        if (input.toLowerCase() === 'c') { // TODO: this copy logic is not great.
            const currentItem = navigableItems[selectedItemIndex];
            const selectedScript = currentItem?.type === 'script' ? scripts.find(s => s.command === currentItem.id) : undefined;
            if (selectedScript) {
                useNotificationStore.getState().actions.show({
                    type: 'success',
                    title: 'Copied to Clipboard',
                    message: `Copied script output for: ${selectedScript.command}`,
                });
            }
        }
    };

    const handleDiffInput = (input: string, key: Key) => {
        if (key.upArrow) {
            navigateToPreviousFile();
            return;
        }
        if (key.downArrow) {
            navigateToNextFile();
            return;
        }
        if (input.toLowerCase() === 'd') toggleBodyView('diff');
    };

    const handleMainNavigationInput = (input: string, key: Key): void => {
        if (key.leftArrow) {
            showDashboardScreen();
            return;
        }

        // Handle Shift+R for reject all
        if (key.shift && input.toLowerCase() === 'r') {
            if (approvedFilesCount > 0 && transaction) {
                rejectAllFiles();
            }
            return;
        }

        const currentItem = navigableItems[selectedItemIndex];

        if (input === ' ') {
            if (currentItem?.type === 'file') {
                const fileState = fileReviewStates.get(currentItem.id);
                if (fileState && fileState.status !== 'FAILED') {
                    toggleFileApproval(currentItem.id);
                }
            }
        }

        if (input.toLowerCase() === 'm') {
            toggleBodyView(REVIEW_BODY_VIEWS.COMMIT_MESSAGE);
        }

        if (input.toLowerCase() === 'p') {
            toggleBodyView(REVIEW_BODY_VIEWS.PROMPT);
        }

        if (input.toLowerCase() === 'r') {
            toggleBodyView(REVIEW_BODY_VIEWS.REASONING);
        }

        if (key.return) { // Enter key
            if (currentItem?.type === 'file') {
                toggleBodyView(REVIEW_BODY_VIEWS.DIFF);
            } else if (currentItem?.type === 'commit_message') {
                toggleBodyView(REVIEW_BODY_VIEWS.COMMIT_MESSAGE);
            } else if (currentItem?.type === 'prompt') {
                toggleBodyView(REVIEW_BODY_VIEWS.PROMPT);
            } else if (currentItem?.type === 'reasoning') {
                toggleBodyView(REVIEW_BODY_VIEWS.REASONING);
            } else if (currentItem?.type === 'script') {
                toggleBodyView(REVIEW_BODY_VIEWS.SCRIPT_OUTPUT);
            }
        }

        if (input.toLowerCase() === 'a') {
            if (approvedFilesCount > 0) {
                approve();
                showDashboardScreen();
            }
        }

        if (input.toLowerCase() === 'x') {
            rejectTransaction();
        }

        if (input.toLowerCase() === 'c') {
            openCopyMode();
        }

        if (input.toLowerCase() === 't') {
            if (key.shift) {
                const hasFailedFiles = Array.from(fileReviewStates.values()).some(s => s.status === 'FAILED');
                if (hasFailedFiles) showBulkRepair();
            } else if (currentItem?.type === 'file') {
                const fileState = fileReviewStates.get(currentItem.id);
                if (fileState?.status === 'FAILED') tryRepairFile(currentItem.id);
            }
        }

        if (input.toLowerCase() === 'i') {
            if (key.shift) {
                if (hasRejectedFiles) showBulkInstruct();
            } else if (currentItem?.type === 'file') {
                const fileState = fileReviewStates.get(currentItem.id);
                if (fileState?.status === 'REJECTED') {
                    tryInstruct(currentItem.id);
                }
            }
        }
    };

    const listNavigableBodyViews: ReviewBodyView[] = [
        REVIEW_BODY_VIEWS.PROMPT,
        REVIEW_BODY_VIEWS.REASONING,
        REVIEW_BODY_VIEWS.SCRIPT_OUTPUT,
    ];
    const isListNavigationActive = bodyView === REVIEW_BODY_VIEWS.NONE || listNavigableBodyViews.includes(bodyView);
    const arePageKeysForListNav = bodyView === REVIEW_BODY_VIEWS.NONE;

    useListNavigator({
        itemCount: navigableItems.length,
        viewportHeight: listViewportHeight,
        selectedIndex: selectedItemIndex,
        onIndexChange: handleIndexChange,
        isActive: isListNavigationActive,
        disablePageKeys: !arePageKeysForListNav,
        onKey: arePageKeysForListNav ? handleMainNavigationInput : undefined,
    });

    useInput((input: string, key: Key) => {
        if (handleGlobalInput(input, key)) return;

        if (key.leftArrow) {
            // Allow left arrow to collapse any open body view
            setBodyView(REVIEW_BODY_VIEWS.NONE);
            return;
        }

        // Global "Enter to collapse" handler for non-modal views
        if (key.return) {
            if (
                bodyView !== REVIEW_BODY_VIEWS.BULK_REPAIR &&
                bodyView !== REVIEW_BODY_VIEWS.BULK_INSTRUCT &&
                bodyView !== REVIEW_BODY_VIEWS.CONFIRM_HANDOFF &&
                bodyView !== REVIEW_BODY_VIEWS.NONE
            ) {
                setBodyView(REVIEW_BODY_VIEWS.NONE);
                return;
            }
        }
        // Handle content scrolling (PgUp/PgDn)
        if (handleContentScrollInput(key)) return;

        switch (bodyView) {
            case REVIEW_BODY_VIEWS.CONFIRM_HANDOFF: return handleHandoffConfirmInput(input, key);
            case REVIEW_BODY_VIEWS.BULK_REPAIR: return handleBulkRepairInput(input, key);
            case REVIEW_BODY_VIEWS.BULK_INSTRUCT: return handleBulkInstructInput(input, key);
            case REVIEW_BODY_VIEWS.REASONING: return handleReasoningInput(input, key);
            case REVIEW_BODY_VIEWS.SCRIPT_OUTPUT: return handleScriptOutputInput(input, key);
            case REVIEW_BODY_VIEWS.DIFF: return handleDiffInput(input, key);
        }
    }, { isActive: bodyView !== REVIEW_BODY_VIEWS.NONE });

    return {
        ...store,
        fileReviewStates,
        selectedItemIndex,
        transaction,
        files,
        scripts,
        patchStatus,
        navigableItems,
        isFileSelected,
        navigableItemsInView,
        viewOffset,
        contentScrollIndex: contentViewport.scrollIndex,
        availableBodyHeight,
        selectedBulkRepairOptionIndex,
        selectedBulkInstructOptionIndex,
        ...reviewStats,
        hasRejectedFiles,
    };
};
````

## File: src/services/fs.service.ts
````typescript
import { promises as fs } from 'fs';
import path from 'path';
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
    if (error instanceof Error && 'code' in error && ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ENOTDIR')) {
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
        if (error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'EXDEV') {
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
        ((error as NodeJS.ErrnoException).code === 'ENOENT' || (error as NodeJS.ErrnoException).code === 'ENOTDIR'))) {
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
): Promise<void> => {
  // To correctly handle renames, we process rename operations first.
  const renameOps = operations.filter((op): op is Extract<FileOperation, {type: 'rename'}> => op.type === 'rename');
  for (const op of renameOps) {
    await renameFile(op.from, op.to, cwd);
  }

  // Apply writes and deletes, which can be done in parallel.
  const fsPromises: Promise<void>[] = [];
  const allPaths = new Set([...originalFiles.keys(), ...newFileStates.keys()]);
  const renamedFromPaths = new Set(renameOps.map(op => op.from));

  for (const path of allPaths) {
    if (renamedFromPaths.has(path)) continue; // This path was a source of a rename, it's already handled.

    const oldContent = originalFiles.get(path);
    const newContent = newFileStates.get(path);

    if (oldContent !== newContent) {
        if (newContent == null) { // == null checks for both null and undefined
            fsPromises.push(deleteFile(path, cwd));
        } else {
            fsPromises.push(writeFileContent(path, newContent, cwd));
        }
    }
  }
  await Promise.all(fsPromises);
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
````

## File: src/services/logger.service.ts
````typescript
import { useLogStore } from '../stores/log.store';
import { logger as coreLogger } from 'relaycode-core';

type CoreLogLevel = 'debug' | 'info' | 'warn' | 'error';

const isCoreLogLevel = (level: string): level is CoreLogLevel => {
    return ['debug', 'info', 'warn', 'error'].includes(level);
};

const debug = (message: string) => useLogStore.getState().actions.addLog('DEBUG', message);
const info = (message: string) => useLogStore.getState().actions.addLog('INFO', message);
const warn = (message: string) => useLogStore.getState().actions.addLog('WARN', message);
const error = (message: string) => useLogStore.getState().actions.addLog('ERROR', message);

/**
 * Initializes the relaycode-core logger to match the application's log level.
 * @param level The application log level (e.g., 'debug', 'info').
 */
const initCoreLogger = (level: string) => {
    const lowerLevel = level.toLowerCase();
    if (isCoreLogLevel(lowerLevel) && 'setLevel' in coreLogger) {
        (coreLogger as { setLevel: (level: CoreLogLevel) => void }).setLevel(lowerLevel);
    }
};

export const LoggerService = {
    debug,
    info,
    warn,
    error,
    initCoreLogger,
};
````

## File: src/services/review.service.ts
````typescript
import { useTransactionStore } from '../stores/transaction.store';
import { useNotificationStore } from '../stores/notification.store';
import type { ApplyUpdate, PatchStatus, SimulationResult } from '../stores/review.store';
import type { Transaction, FileItem, FileReviewStatus, ScriptResult } from '../types/domain.types';
import { applyPatch } from './patch.service';

const generateBulkRepairPrompt = (failedFiles: FileItem[]): string => {
    return `The previous patch failed to apply to MULTIPLE files. Please generate a new, corrected patch that addresses all the files listed below.

IMPORTANT: The response MUST contain a complete code block for EACH file that needs to be fixed.

${failedFiles.map(file => `--- FILE: ${file.path} ---
Strategy: ${file.strategy}
Error: Hunk #1 failed to apply // This is a mock error

ORIGINAL CONTENT:
---
// ... original content of ${file.path} ...
---

FAILED PATCH:
---
${file.diff || '// ... failed diff ...'}
---
`).join('\n')}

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
${failedFiles.map(f => `- FAILED: ${f.path} (Error: ${fileReviewStates.get(f.id)?.error})`).join('\n')}

Your job is to now work with me to fix the FAILED files and achieve the original goal of the transaction. Please start by asking me which file you should work on first.`;
};

const performHandoff = (hash: string) => {
    // This is a bit of a hack to find the right transaction to update in the demo
    const txToUpdate = useTransactionStore.getState().transactions.find(tx => tx.hash === hash);
    if (txToUpdate) {
        useTransactionStore.getState().actions.updateTransactionStatus(txToUpdate.id, 'HANDOFF');
    }

    useAppStore.getState().actions.showDashboardScreen();
};

async function* startPatchApplicationProcess(
    transactionId: string,
): AsyncGenerator<ApplyUpdate, SimulationResult> {
    const transaction = useTransactionStore.getState().transactions.find(t => t.id === transactionId);
    if (!transaction) {
        return { patchStatus: 'PARTIAL_FAILURE' as const, fileReviewStates: new Map() };
    }
    
    const patchGenerator = applyPatch(transaction);
    let result = await patchGenerator.next();
    while (!result.done) {
        yield result.value;
        result = await patchGenerator.next();
    }
    return result.value; // The return value is in `value` when `done` is true
}

// --- Prompts & Handoff (will be refactored later) ---
// The rest of the functions are kept for now to avoid breaking other parts of the UI,
// but their logic will be moved or replaced.
import { useAppStore } from '../stores/app.store';

const generateSingleFileRepairPrompt = (file: FileItem, error?: string): string => {
    return `The patch failed to apply to ${file.path}. Please generate a corrected patch.

Error: ${error || 'Unknown error'}
Strategy: ${file.strategy}

ORIGINAL CONTENT:
---
// ... original file content would be here ...
---

FAILED PATCH:
---
${file.diff || '// ... failed diff would be here ...'}
---

Please provide a corrected patch that addresses the error.`;
};

const tryRepairFile = (file: FileItem, error?: string): FileItem => {
    generateSingleFileRepairPrompt(file, error);
    // Mock clipboard write and show notification
    useNotificationStore.getState().actions.show({
        type: 'success',
        title: 'Copied Repair Prompt',
        message: `A repair prompt for ${file.path} has been copied to your clipboard.`,
    });
    return file;
};

const generateSingleFileInstructPrompt = (file: FileItem, transaction: Transaction): string => {
    return `The user REJECTED the last proposed change for the file \`${file.path}\`.

The original high-level goal was:
---
${transaction.prompt || transaction.message}
---

The rejected change was:
---
${file.diff || '// ... rejected diff would be here ...'}
---

Please provide an alternative solution for \`${file.path}\` that still accomplishes the original goal.
The response MUST be a complete, corrected patch for this file.`;
};

const tryInstructFile = (file: FileItem, transaction: Transaction): void => {
    generateSingleFileInstructPrompt(file, transaction);
    // Mock clipboard write and show notification
    useNotificationStore.getState().actions.show({
        type: 'success',
        title: 'Copied Instruction Prompt',
        message: `An instruction prompt for ${file.path} has been copied to your clipboard.`,
    });
};

const generateBulkInstructPrompt = (rejectedFiles: FileItem[], transaction: Transaction): string => {
    // Mock implementation for demo. In a real scenario, this would generate a more complex prompt.
    const fileList = rejectedFiles.map(f => `- ${f.path}`).join('\n');
    useNotificationStore.getState().actions.show({
        type: 'success',
        title: 'Copied to Clipboard',
        message: `Copied bulk instruction prompt for ${rejectedFiles.length} files.`,
        duration: 3,
    });
    return `The user has rejected changes in multiple files for the goal: "${transaction.message}".\n\nThe rejected files are:\n${fileList}\n\nPlease provide an alternative patch for all of them.`;
};

const runBulkReapply = async (
    failedFiles: FileItem[],
): Promise<{ id: string; status: FileReviewStatus; error?: string }[]> => {
    await sleep(1500); // Simulate re-apply

    // Mock a mixed result
    let first = true;
    return failedFiles.map(file => {
        if (first) {
            first = false;
            return { id: file.id, status: 'APPROVED' as const };
        } else {
            return {
                id: file.id,
                status: 'FAILED' as const,
                error: "'replace' failed: markers not found",
            };
        }
    });
};

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
export const ReviewService = {
    generateBulkRepairPrompt,
    generateBulkInstructPrompt,
    generateHandoffPrompt,
    performHandoff,
    startPatchApplicationProcess,
    generateSingleFileRepairPrompt,
    tryRepairFile,
    generateSingleFileInstructPrompt,
    tryInstructFile,
    runBulkReapply,
    startPatchApplicationProcess,
};
````

## File: src/services/shell.service.ts
````typescript
import { spawn } from 'child_process';
import path from 'path';
import { LoggerService } from './logger.service';

type ExecutionResult = {
  exitCode: number;
  stdout: string;
  stderr: string;
};

const executeShellCommand = (command: string, cwd = process.cwd()): Promise<ExecutionResult> => {
  if (!command || command.trim() === '') {
    return Promise.resolve({ exitCode: 0, stdout: '', stderr: '' });
  }

  const normalizedCwd = path.resolve(cwd);

  return new Promise((resolve) => {
    LoggerService.debug(`Executing command: ${command} in directory: ${normalizedCwd}`);

    const child = spawn(command, {
      cwd: normalizedCwd,
      shell: true, // Use shell to interpret the command
      stdio: ['ignore', 'pipe', 'pipe'], // stdin, stdout, stderr
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (data) => {
      stdout += data.toString();
    });

    child.stderr.on('data', (data) => {
      stderr += data.toString();
    });

    child.on('close', (code) => {
      resolve({
        exitCode: code ?? 1,
        stdout: stdout.trim(),
        stderr: stderr.trim(),
      });
    });

    child.on('error', (err) => {
      resolve({
        exitCode: 1,
        stdout: '',
        stderr: err.message,
      });
    });
  });
};

const getErrorCount = async (linterCommand: string, cwd = process.cwd()): Promise<number> => {
  if (!linterCommand || linterCommand.trim() === '') {
    return 0;
  }

  const { exitCode, stderr } = await executeShellCommand(linterCommand, cwd);
  if (exitCode === 0) return 0;

  // Try to extract a number of errors from stderr or assume 1 if non-zero exit code
  const errorMatches = stderr.match(/(\d+) error/i);
  if (errorMatches && errorMatches[1]) {
    return parseInt(errorMatches[1], 10);
  }
  // Assume at least one error if exit code is non-zero and we can't parse stderr.
  return 1;
};


export const ShellService = {
    executeShellCommand,
    getErrorCount,
};
````

## File: src/services/transaction.service.ts
````typescript
import { PersistenceService } from './persistence.service';
import type { Transaction, FileItem, FileChangeType, TransactionStatus } from '../types/domain.types';
import {
    type StateFile,
    type FileOperation,
    normalizeGitCommitMsg,
    applyOperations as applyOperationsCore,
    calculateLineChanges as calculateLineChangesCore,
} from 'relaycode-core';
import { createHash } from 'crypto';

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
        default: return 'FAILED'; // Should not happen for loaded tx
    }
}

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


const getAllTransactions = async (): Promise<Transaction[]> => {
    const stateFiles = await PersistenceService.readAllStateFiles();
    const transactions = await Promise.all(stateFiles.map(stateFileToTransaction));
    return transactions;
};

export const TransactionService = {
    getAllTransactions,
};
````

## File: src/stores/app.store.ts
````typescript
import { create } from 'zustand';
import type { AppScreen } from '../types/view.types';
import { SCREENS_WITH_DASHBOARD_BACK_ACTION } from '../constants/app.constants';

interface AppState {
    currentScreen: AppScreen;
    splashScreenDebugState: 'default' | 'update-failed';
    actions: {
        showAiProcessingScreen: () => void;
        showInitScreen: () => void;
        showReviewProcessingScreen: () => void;
        showSettingsScreen: () => void;
        showDashboardScreen: () => void;
        showReviewScreen: () => void;
        showGitCommitScreen: () => void;
        showSplashScreen: () => void;
        showTransactionHistoryScreen: () => void;
        showTransactionDetailScreen: () => void;
        navigateBack: () => void;
        setSplashScreenDebugState: (state: 'default' | 'update-failed') => void;
    };
}

export const useAppStore = create<AppState>((set, get) => ({
    currentScreen: 'splash',
    splashScreenDebugState: 'default',
    actions: {
        showAiProcessingScreen: () => set({ currentScreen: 'ai-processing' }),
        showInitScreen: () => set({ currentScreen: 'init' }),
        showReviewProcessingScreen: () => set({ currentScreen: 'review-processing' }),
        showSettingsScreen: () => set({ currentScreen: 'settings' }),
        showDashboardScreen: () => set({ currentScreen: 'dashboard' }),
        showReviewScreen: () => set({ currentScreen: 'review' }),
        showGitCommitScreen: () => set({ currentScreen: 'git-commit' }),
        showSplashScreen: () => set({ currentScreen: 'splash' }),
        showTransactionHistoryScreen: () => set({ currentScreen: 'transaction-history' }),
        showTransactionDetailScreen: () => set({ currentScreen: 'transaction-detail' }),
        navigateBack: () => {
            const { currentScreen } = get();
            if ((SCREENS_WITH_DASHBOARD_BACK_ACTION as readonly string[]).includes(currentScreen)) {
                get().actions.showDashboardScreen();
            }
        },
        setSplashScreenDebugState: (state) => set({ splashScreenDebugState: state }),
    },
}));
````

## File: src/stores/detail.store.ts
````typescript
import { create } from 'zustand';
import { useTransactionStore } from './transaction.store';
import { useViewStore } from './view.store';
import { NAVIGATOR_SECTIONS, DETAIL_BODY_VIEWS } from '../constants/detail.constants';
import { findNextPath, findPrevPath, getParentPath } from './navigation.utils';

type ObjectValues<T> = T[keyof T];

export type NavigatorSection = ObjectValues<typeof NAVIGATOR_SECTIONS>;
export type DetailBodyView = ObjectValues<typeof DETAIL_BODY_VIEWS>;

// Omit 'actions' from state type for partial updates
type DetailStateData = Omit<DetailState, 'actions'>;
 
interface DetailState {
    focusedItemPath: string; // e.g., 'PROMPT', 'FILES', 'FILES/1-1'
    expandedItemPaths: Set<string>;
    bodyView: DetailBodyView;
    actions: {
        load: (transactionId: string, initialState?: Partial<DetailStateData>) => void;
        navigateUp: () => void;
        navigateDown: () => void;
        expandOrDrillDown: () => void;
        collapseOrBubbleUp: () => void;
        toggleRevertConfirm: () => void;
        confirmRevert: () => void;
    };
}

const getVisibleItemPaths = (expandedItemPaths: Set<string>): string[] => {
    const { selectedTransactionId } = useViewStore.getState();
    const transaction = useTransactionStore.getState().transactions.find(tx => tx.id === selectedTransactionId);
    if (!transaction) return [];

    const paths: string[] = [NAVIGATOR_SECTIONS.PROMPT, NAVIGATOR_SECTIONS.REASONING, NAVIGATOR_SECTIONS.FILES];
    if (expandedItemPaths.has(NAVIGATOR_SECTIONS.FILES) && transaction.files) {
        for (const file of transaction.files) {
            paths.push(`${NAVIGATOR_SECTIONS.FILES}/${file.id}`);
        }
    }
    return paths;
};

export const useDetailStore = create<DetailState>((set, get) => ({
    focusedItemPath: NAVIGATOR_SECTIONS.PROMPT,
    expandedItemPaths: new Set(),
    bodyView: DETAIL_BODY_VIEWS.NONE,
    actions: {
        load: (transactionId, initialState) => {
            useViewStore.getState().actions.setSelectedTransactionId(transactionId);
            set({
                focusedItemPath: NAVIGATOR_SECTIONS.PROMPT,
                expandedItemPaths: new Set(),
                bodyView: DETAIL_BODY_VIEWS.NONE,
                ...initialState,
            });
        },
        navigateUp: () => {
            const { expandedItemPaths, focusedItemPath } = get();
            const visibleItems = getVisibleItemPaths(expandedItemPaths);
            set({ focusedItemPath: findPrevPath(focusedItemPath, visibleItems) });
        },
        navigateDown: () => {
            const { expandedItemPaths, focusedItemPath } = get();
            const visibleItems = getVisibleItemPaths(expandedItemPaths);
            set({ focusedItemPath: findNextPath(focusedItemPath, visibleItems) });
        },
        expandOrDrillDown: () => set(state => { //
            const { focusedItemPath, expandedItemPaths, bodyView } = state;

            // Smart back-out: If already in a terminal view (like diff), go back.
            if (bodyView === DETAIL_BODY_VIEWS.DIFF_VIEW) {
                return { bodyView: DETAIL_BODY_VIEWS.FILES_LIST };
            }

            const newExpandedPaths = new Set(expandedItemPaths);
            
            if (focusedItemPath.startsWith(`${NAVIGATOR_SECTIONS.FILES}/`)) { // Is a file
                return { bodyView: DETAIL_BODY_VIEWS.DIFF_VIEW };
            }

            // Is a section header
            if (newExpandedPaths.has(focusedItemPath)) {
                // Already expanded, try to drill deeper (only for FILES section)
                if (focusedItemPath === NAVIGATOR_SECTIONS.FILES) {
                    const visibleItems = getVisibleItemPaths(newExpandedPaths);
                    const firstFile = visibleItems.find(item => item.startsWith(`${NAVIGATOR_SECTIONS.FILES}/`));
                    if (firstFile) {
                        return { focusedItemPath: firstFile, bodyView: DETAIL_BODY_VIEWS.FILES_LIST };
                    }
                }
                // Cannot drill down further, so collapse (smart back-out)
                newExpandedPaths.delete(focusedItemPath);
                return { expandedItemPaths: newExpandedPaths, bodyView: DETAIL_BODY_VIEWS.NONE };
            } else {
                // Not expanded, so expand it
                newExpandedPaths.add(focusedItemPath);
                let newBodyView: DetailBodyView = DETAIL_BODY_VIEWS.NONE;
                if (focusedItemPath === NAVIGATOR_SECTIONS.PROMPT) newBodyView = DETAIL_BODY_VIEWS.PROMPT;
                if (focusedItemPath === NAVIGATOR_SECTIONS.REASONING) newBodyView = DETAIL_BODY_VIEWS.REASONING;
                if (focusedItemPath === NAVIGATOR_SECTIONS.FILES) newBodyView = DETAIL_BODY_VIEWS.FILES_LIST;
                return { expandedItemPaths: newExpandedPaths, bodyView: newBodyView };
            }
        }),
        collapseOrBubbleUp: () => set(state => {
            const { focusedItemPath, expandedItemPaths, bodyView } = state;
            
            if (bodyView === DETAIL_BODY_VIEWS.DIFF_VIEW) {
                return { bodyView: DETAIL_BODY_VIEWS.FILES_LIST };
            }

            if (getParentPath(focusedItemPath)) { // Is a file
                return { focusedItemPath: NAVIGATOR_SECTIONS.FILES, bodyView: DETAIL_BODY_VIEWS.FILES_LIST };
            }
            
            // Is a section header
            if (expandedItemPaths.has(focusedItemPath)) {
                const newExpandedPaths = new Set(expandedItemPaths);
                newExpandedPaths.delete(focusedItemPath);
                return { expandedItemPaths: newExpandedPaths, bodyView: DETAIL_BODY_VIEWS.NONE };
            }
            
            return {}; // No-op if not expanded (global back will handle)
        }),
        toggleRevertConfirm: () => set(state => ({
            bodyView: state.bodyView === DETAIL_BODY_VIEWS.REVERT_CONFIRM
                ? DETAIL_BODY_VIEWS.NONE
                : DETAIL_BODY_VIEWS.REVERT_CONFIRM,
        })),
        confirmRevert: () => {
            const { selectedTransactionId } = useViewStore.getState();
            if (!selectedTransactionId) return;
            // TransactionService.revertTransaction(selectedTransactionId); // TODO: Implement revert logic
            useTransactionStore.getState().actions.updateTransactionStatus(selectedTransactionId, 'REVERTED');
            set({ bodyView: DETAIL_BODY_VIEWS.NONE });
        },
    },
}));
````

## File: src/stores/review.store.ts
````typescript
import { create } from 'zustand';
import { useAppStore } from './app.store';
import { useTransactionStore } from './transaction.store';
import { useViewStore } from './view.store';
import { AiService } from '../services/ai.service';
import { ReviewService } from '../services/review.service';
import { INITIAL_APPLY_STEPS, PATCH_STATUS, REVIEW_BODY_VIEWS, BULK_INSTRUCT_OPTIONS, BULK_REPAIR_OPTIONS, INITIAL_AI_PROCESSING_STEPS } from '../constants/review.constants';
import type { FileReviewStatus, ScriptResult } from '../types/domain.types';

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export interface ApplyStep {
    id: string;
    title: string;
    status: 'pending' | 'active' | 'done' | 'failed' | 'skipped';
    details?: string;
    substeps?: ApplyStep[];
    startTime?: number;
    duration?: number;
}

export type ReviewBodyView = (typeof REVIEW_BODY_VIEWS)[keyof typeof REVIEW_BODY_VIEWS];
export type PatchStatus = (typeof PATCH_STATUS)[keyof typeof PATCH_STATUS];
export type ApplyUpdate =
    | { type: 'UPDATE_STEP'; payload: { id: string; status: ApplyStep['status']; duration?: number; details?: string } }
    | { type: 'ADD_SUBSTEP'; payload: { parentId: string; substep: Omit<ApplyStep, 'substeps'> } }
    | { type: 'UPDATE_SUBSTEP'; payload: { parentId: string; substepId: string; status: ApplyStep['status']; title?: string } };

export interface SimulationResult {
    patchStatus: PatchStatus;
    fileReviewStates: Map<string, { status: FileReviewStatus; error?: string }>;
    scriptResults?: ScriptResult[];
}

interface ReviewState {
    patchStatus: PatchStatus;
    applySteps: ApplyStep[];
    selectedItemIndex: number;
    bodyView: ReviewBodyView;
    scriptErrorIndex: number;
    processingStartTime: number | null;
    fileReviewStates: Map<string, { status: FileReviewStatus; error?: string; details?: string }>;

    selectedBulkRepairOptionIndex: number;
    selectedBulkInstructOptionIndex: number;
    isCancelling: boolean;
    isSkipping: boolean;

    // AI auto-repair state
    aiProcessingSteps: ApplyStep[];
    aiProcessingStartTime: number | null;

    actions: {
        load: (transactionId: string, initialState?: Partial<Pick<ReviewState, 'bodyView' | 'selectedBulkRepairOptionIndex'>>) => void;
        setSelectedItemIndex: (index: number) => void;
        toggleBodyView: (view: Extract<
            ReviewBodyView, 'prompt' | 'bulk_instruct' | 'commit_message' |
            'diff' | 'reasoning' | 'script_output' | 'bulk_repair' | 'confirm_handoff'
        >) => void;
        setBodyView: (view: ReviewBodyView) => void;
        approve: () => void;
        rejectTransaction: () => void;
        startProcessing: (transactionId: string) => void;
        tryRepairFile: (fileId: string) => void;
        showBulkRepair: () => void;
        executeBulkRepairOption: (option: number) => Promise<void>;
        skipCurrentStep: () => void;
        resetSkip: () => void;
        tryInstruct: (fileId: string) => void;
        cancelProcessing: () => void;
        startAiAutoFix: () => void;
        showBulkInstruct: () => void;
        executeBulkInstructOption: (option: number) => Promise<void>;
        confirmHandoff: () => void;
        navigateScriptErrorUp: () => void;
        navigateScriptErrorDown: () => void;
        updateApplyStep: (id: string, status: ApplyStep['status'], details?: string) => void;
        addApplySubstep: (parentId: string, substep: Omit<ApplyStep, 'substeps'>) => void;
        updateApplySubstep: (parentId: string, substepId: string, status: ApplyStep['status'], title?: string) => void;
        updateAiProcessingStep: (id: string, status: ApplyStep['status'], details?: string) => void;
        addAiProcessingSubstep: (parentId: string, substep: Omit<ApplyStep, 'substeps'>) => void;
        updateAiProcessingSubstep: (parentId: string, substepId: string, status: ApplyStep['status'], title?: string) => void;
        updateFileReviewStatus: (fileId: string, status: FileReviewStatus, error?: string, details?: string) => void;
        toggleFileApproval: (fileId: string) => void;
        rejectAllFiles: () => void;
        navigateBulkRepairUp: () => void;
        navigateBulkRepairDown: () => void;
        navigateBulkInstructUp: () => void;
        navigateBulkInstructDown: () => void;
    };
}

export const useReviewStore = create<ReviewState>((set, get) => ({
    patchStatus: PATCH_STATUS.SUCCESS,
    applySteps: INITIAL_APPLY_STEPS,
    selectedItemIndex: 0,
    bodyView: REVIEW_BODY_VIEWS.NONE,
    scriptErrorIndex: 0,
    processingStartTime: null,
    fileReviewStates: new Map(),
    selectedBulkRepairOptionIndex: 0,
    selectedBulkInstructOptionIndex: 0,
    isCancelling: false,
    isSkipping: false,
    aiProcessingSteps: [],
    aiProcessingStartTime: null,

    actions: {
        load: (transactionId, initialState) => {
            const transaction = useTransactionStore.getState().transactions.find(t => t.id === transactionId);
            if (!transaction) return;

            // This logic is preserved from the deleted `prepareTransactionForReview`
            // to allow debug screens to jump directly to a pre-populated review state
            // without running the full simulation.
            const isFailureCase = transaction.id === '1';
            const fileReviewStates = new Map<string, { status: FileReviewStatus; error?: string }>();
            (transaction.files || []).forEach((file, index) => {
                if (isFailureCase) {
                    const isFailedFile = index > 0;
                    const status = isFailedFile ? 'FAILED' : 'APPROVED';
                    const error = isFailedFile ? (index === 1 ? 'Hunk #1 failed to apply' : 'Context mismatch at line 92') : undefined;
                    fileReviewStates.set(file.id, { status, error });
                } else {
                    fileReviewStates.set(file.id, { status: 'APPROVED' });
                }
            });
            const patchStatus = isFailureCase ? 'PARTIAL_FAILURE' : 'SUCCESS';
            useViewStore.getState().actions.setSelectedTransactionId(transaction.id);
            set({
                patchStatus,
                fileReviewStates,
                processingStartTime: null,
                selectedItemIndex: 0,
                bodyView: initialState?.bodyView ?? REVIEW_BODY_VIEWS.NONE,
                scriptErrorIndex: 0,
                applySteps: JSON.parse(JSON.stringify(INITIAL_APPLY_STEPS)),
                selectedBulkRepairOptionIndex: 0,
                selectedBulkInstructOptionIndex: 0,
                ...initialState,
            });
        },
        setSelectedItemIndex: (index) => set({ selectedItemIndex: index }),
        toggleBodyView: (view) => set(state => {
            const transactionId = useViewStore.getState().selectedTransactionId;
            const tx = useTransactionStore.getState().transactions.find(t => t.id === transactionId);
            const files = tx?.files || [];
            if (view === 'diff' && state.selectedItemIndex >= files.length) return {};
            return {
                bodyView: state.bodyView === view ? REVIEW_BODY_VIEWS.NONE : view,
            };
        }),
        setBodyView: (view) => set({ bodyView: view }),
        approve: () => {
            const { selectedTransactionId } = useViewStore.getState();
            if (selectedTransactionId) {
                useTransactionStore.getState().actions.updateTransactionStatus(selectedTransactionId, 'APPLIED');
                useAppStore.getState().actions.showDashboardScreen();
            }
        },
        rejectTransaction: () => {
            const { selectedTransactionId } = useViewStore.getState();
            if (selectedTransactionId) {
                useTransactionStore.getState().actions.updateTransactionStatus(selectedTransactionId, 'REJECTED');
                useAppStore.getState().actions.showDashboardScreen();
            }
        },
        startProcessing: async (transactionId) => {
            const transaction = useTransactionStore.getState().transactions.find(t => t.id === transactionId);
            if (!transaction) return;

            const { showReviewProcessingScreen, showReviewScreen } = useAppStore.getState().actions;
            const { updateApplyStep, addApplySubstep, updateApplySubstep } = get().actions;
            const { updateTransaction } = useTransactionStore.getState().actions;

            useViewStore.getState().actions.setSelectedTransactionId(transaction.id);
            set({
                applySteps: JSON.parse(JSON.stringify(INITIAL_APPLY_STEPS)),
                processingStartTime: Date.now(),
                isCancelling: false,
                isSkipping: false,
                fileReviewStates: new Map(), // Clear previous states
            });

            showReviewProcessingScreen();
            const simulationGenerator = ReviewService.startPatchApplicationProcess(transactionId);
            let simulationResult: SimulationResult;

            // Manually iterate to get the return value from the async generator
            const iterator = simulationGenerator[Symbol.asyncIterator]();
            while (true) {
                const { value, done } = await iterator.next();
                if (done) {
                    simulationResult = value as SimulationResult;
                    break;
                }
                const update = value;
                if (update.type === 'UPDATE_STEP') {
                    updateApplyStep(update.payload.id, update.payload.status, update.payload.details);
                } else if (update.type === 'ADD_SUBSTEP') {
                    addApplySubstep(update.payload.parentId, update.payload.substep);
                } else if (update.type === 'UPDATE_SUBSTEP') {
                    updateApplySubstep(update.payload.parentId, update.payload.substepId, update.payload.status, update.payload.title);
                }
            }

            // await sleep(1000); // UI delay removed for now
            set({
                processingStartTime: null,
                fileReviewStates: simulationResult.fileReviewStates,
                patchStatus: simulationResult.patchStatus,
            });
            if (simulationResult.scriptResults) {
                updateTransaction(transactionId, { scripts: simulationResult.scriptResults });
            }
            showReviewScreen();
        },
        tryRepairFile: (fileId) => {
            const selectedTransactionId = useViewStore.getState().selectedTransactionId;
            const { fileReviewStates } = get();
            if (!selectedTransactionId) return;
            const tx = useTransactionStore.getState().transactions.find(t => t.id === selectedTransactionId);
            const file = tx?.files?.find(f => f.id === fileId);
            if (!file) return;

            const { status, error } = fileReviewStates.get(file.id) || {};
            if (status !== 'FAILED') return;
            
            ReviewService.tryRepairFile(file, error);
            get().actions.updateFileReviewStatus(file.id, 'AWAITING');
        },
        tryInstruct: (fileId) => {
            const selectedTransactionId = useViewStore.getState().selectedTransactionId;
            const { fileReviewStates } = get();
            if (!selectedTransactionId) return;
            const tx = useTransactionStore.getState().transactions.find(t => t.id === selectedTransactionId);
            const file = tx?.files?.find(f => f.id === fileId);
            if (!tx || !file) return;

            const { status } = fileReviewStates.get(file.id) || {};
            if (status !== 'REJECTED') return;
            
            ReviewService.tryInstructFile(file, tx);
            get().actions.updateFileReviewStatus(file.id, 'AWAITING', undefined, 'Instruction prompt copied!');
        },
        showBulkInstruct: () => get().actions.setBodyView('bulk_instruct'),
        cancelProcessing: () => set({ isCancelling: true }),
        startAiAutoFix: async () => {
            const { selectedTransactionId } = useViewStore.getState();
            const tx = useTransactionStore.getState().transactions.find(t => t.id === selectedTransactionId);
            if (!tx || !tx.files) return;

            const failedFiles = tx.files.filter(f => get().fileReviewStates.get(f.id)?.status === 'FAILED');
            if (failedFiles.length === 0) return;

            const { showAiProcessingScreen, showReviewScreen } = useAppStore.getState().actions;
            const { updateAiProcessingStep, addAiProcessingSubstep, updateAiProcessingSubstep } = get().actions;

            set({
                bodyView: REVIEW_BODY_VIEWS.NONE,
                aiProcessingSteps: JSON.parse(JSON.stringify(INITIAL_AI_PROCESSING_STEPS)),
                aiProcessingStartTime: Date.now(),
            });

            showAiProcessingScreen();

            const autoFixGenerator = AiService.runAutoFix(failedFiles, tx);

            const iterator = autoFixGenerator[Symbol.asyncIterator]();
            while (true) {
                const { value, done } = await iterator.next();
                if (done) {
                    break;
                }
                const update = value;
                if (update.type === 'UPDATE_STEP') {
                    updateAiProcessingStep(update.payload.id, update.payload.status, update.payload.details);
                } else if (update.type === 'ADD_SUBSTEP') {
                    addAiProcessingSubstep(update.payload.parentId, update.payload.substep);
                } else if (update.type === 'UPDATE_SUBSTEP') {
                    updateAiProcessingSubstep(update.payload.parentId, update.payload.substepId, update.payload.status, update.payload.title);
                }
            }

            await sleep(1500); // Give user time to see final state
            set({ aiProcessingStartTime: null });
            showReviewScreen();
        },
        skipCurrentStep: () => set({ isSkipping: true }),
        resetSkip: () => set({ isSkipping: false }),
        executeBulkInstructOption: async (option) => {
            const selectedTransactionId = useViewStore.getState().selectedTransactionId;
            const tx = useTransactionStore.getState().transactions.find(t => t.id === selectedTransactionId);
            if (!tx?.files) return;

            const rejectedFiles = tx.files.filter(
                f => get().fileReviewStates.get(f.id)?.status === 'REJECTED',
            );
            if (rejectedFiles.length === 0) {
                set({ bodyView: REVIEW_BODY_VIEWS.NONE });
                return;
            }

            switch (option) {
                case 1:
                    ReviewService.generateBulkInstructPrompt(rejectedFiles, tx);
                    set({ bodyView: REVIEW_BODY_VIEWS.NONE });
                    break;
                case 2:
                    get().actions.setBodyView('confirm_handoff');
                    break;
                case 3:
                    rejectedFiles.forEach(file => {
                        get().actions.updateFileReviewStatus(file.id, 'APPROVED');
                    });
                    set({ bodyView: REVIEW_BODY_VIEWS.NONE });
                    break;
                case 5:
                    get().actions.startAiAutoFix();
                    break;
                default:
                    set({ bodyView: REVIEW_BODY_VIEWS.NONE });
            }
        },

        showBulkRepair: () => get().actions.toggleBodyView('bulk_repair'),
        executeBulkRepairOption: async (option) => {
            const selectedTransactionId = useViewStore.getState().selectedTransactionId;
            const tx = useTransactionStore.getState().transactions.find(t => t.id === selectedTransactionId);
            if (!tx?.files) return;

            const failedFiles = tx.files.filter(
                f => get().fileReviewStates.get(f.id)?.status === 'FAILED',
            );
            if (failedFiles.length === 0) {
                set({ bodyView: REVIEW_BODY_VIEWS.NONE });
                return;
            }

            switch (option) {
                case 1:
                    ReviewService.generateBulkRepairPrompt(failedFiles);
                    set({ bodyView: REVIEW_BODY_VIEWS.NONE });
                    break;
                case 2: {
                    set({ bodyView: REVIEW_BODY_VIEWS.NONE });
                    failedFiles.forEach(f => get().actions.updateFileReviewStatus(f.id, 'RE_APPLYING'));
                    const results = await ReviewService.runBulkReapply(failedFiles);
                    results.forEach((result: { id: string; status: FileReviewStatus; error?: string }) => {
                        get().actions.updateFileReviewStatus(
                            result.id, result.status, result.error,
                        );
                    });
                    break;
                }
                case 3:
                    get().actions.setBodyView('confirm_handoff');
                    break;
                case 4:
                    failedFiles.forEach(file => {
                        get().actions.updateFileReviewStatus(file.id, 'REJECTED');
                    });
                    set({ bodyView: REVIEW_BODY_VIEWS.NONE });
                    break;
                case 5: // AI Auto-repair
                    get().actions.startAiAutoFix();
                    break;
                default:
                    set({ bodyView: REVIEW_BODY_VIEWS.NONE });
            }
        },
        confirmHandoff: () => {
            const transactionId = useViewStore.getState().selectedTransactionId;
            const tx = useTransactionStore.getState().transactions.find(t => t.id === transactionId);
            if (!tx?.files) return;
            const { fileReviewStates } = get();
            ReviewService.generateHandoffPrompt(tx, fileReviewStates);
            ReviewService.performHandoff(tx.hash);
        },
        navigateScriptErrorUp: () => set(state => ({ scriptErrorIndex: Math.max(0, state.scriptErrorIndex - 1) })),
        navigateScriptErrorDown: () => set(state => {
            const transactionId = useViewStore.getState().selectedTransactionId;
            const tx = useTransactionStore.getState().transactions.find(t => t.id === transactionId);
            if (!tx?.scripts || !tx?.files) return {};
            const selectedScript = tx.scripts[state.selectedItemIndex - tx.files.length];
            if (selectedScript?.output) {
                const errorLines = selectedScript.output
                    .split('\n')
                    .filter(line => line.includes('Error') || line.includes('Warning'));
                return { scriptErrorIndex: Math.min(errorLines.length - 1, state.scriptErrorIndex + 1) };
            }
            return {};
        }),
        updateApplyStep: (id, status, details) => {
            set(state => {
                const newSteps = state.applySteps.map(s => {
                    if (s.id === id) {
                        const newStep: ApplyStep = { ...s, status };
                        if (status === 'active') {
                            newStep.startTime = Date.now();
                        } else if ((status === 'done' || status === 'failed' || status === 'skipped') && s.startTime) {
                            newStep.duration = (Date.now() - s.startTime) / 1000;
                        }
                        if (details !== undefined) newStep.details = details;
                        return newStep;
                    }
                    return s;
                });
                return { applySteps: newSteps };
            });
        },
        updateApplySubstep: (parentId, substepId, status, title) => {
            set(state => ({
                applySteps: state.applySteps.map(s => {
                    if (s.id === parentId && s.substeps) {
                        const newSubsteps = s.substeps.map(sub => {
                            if (sub.id === substepId) {
                                const newSub: ApplyStep = { ...sub, status };
                                if (status === 'active') {
                                    newSub.startTime = Date.now();
                                } else if ((status === 'done' || status === 'failed') && sub.startTime) {
                                    newSub.duration = (Date.now() - sub.startTime) / 1000;
                                }
                                if (title) newSub.title = title;
                                return newSub;
                            }
                            return sub;
                        });
                        return { ...s, substeps: newSubsteps };
                    }
                    return s;
                }),
            }));
        },
        addApplySubstep: (parentId, substep) => {
            set(state => ({
                applySteps: state.applySteps.map(s => {
                    if (s.id === parentId) {
                        const newSubsteps = [...(s.substeps || []), substep as ApplyStep];
                        return { ...s, substeps: newSubsteps };
                    }
                    return s;
                }),
            }));
        },
        updateAiProcessingStep: (id, status, details) => {
            set(state => {
                const newSteps = state.aiProcessingSteps.map(s => {
                    if (s.id === id) {
                        const newStep: ApplyStep = { ...s, status };
                        if (status === 'active') {
                            newStep.startTime = Date.now();
                        } else if ((status === 'done' || status === 'failed' || status === 'skipped') && s.startTime) {
                            newStep.duration = (Date.now() - s.startTime) / 1000;
                        }
                        if (details !== undefined) newStep.details = details;
                        return newStep;
                    }
                    return s;
                });
                return { aiProcessingSteps: newSteps };
            });
        },
        updateAiProcessingSubstep: (parentId, substepId, status, title) => {
            set(state => ({
                aiProcessingSteps: state.aiProcessingSteps.map(s => {
                    if (s.id === parentId && s.substeps) {
                        const newSubsteps = s.substeps.map(sub => {
                            if (sub.id === substepId) {
                                const newSub: ApplyStep = { ...sub, status };
                                if (status === 'active') {
                                    newSub.startTime = Date.now();
                                } else if ((status === 'done' || status === 'failed') && sub.startTime) {
                                    newSub.duration = (Date.now() - sub.startTime) / 1000;
                                }
                                if (title) newSub.title = title;
                                return newSub;
                            }
                            return sub;
                        });
                        return { ...s, substeps: newSubsteps };
                    }
                    return s;
                }),
            }));
        },
        addAiProcessingSubstep: (parentId, substep) => {
            set(state => ({
                aiProcessingSteps: state.aiProcessingSteps.map(s => {
                    if (s.id === parentId) {
                        const newSubsteps = [...(s.substeps || []), substep as ApplyStep];
                        return { ...s, substeps: newSubsteps };
                    }
                    return s;
                }),
            }));
        },
        updateFileReviewStatus: (fileId, status, error, details) => {
            set(state => {
                const newStates = new Map(state.fileReviewStates);
                newStates.set(fileId, { status, error, details });
                return { fileReviewStates: newStates };
            });
        },
        toggleFileApproval: (fileId) => {
            set(state => {
                const newStates = new Map(state.fileReviewStates);
                const current = newStates.get(fileId);
                if (current) {
                    const newStatus: FileReviewStatus = current.status === 'APPROVED' ? 'REJECTED' : 'APPROVED';
                    newStates.set(fileId, { status: newStatus, error: undefined, details: undefined });
                }
                return { fileReviewStates: newStates };
            });
        },
        rejectAllFiles: () => {
            set(state => {
                const newStates = new Map(state.fileReviewStates);
                for (const [fileId, reviewState] of newStates.entries()) {
                    if (reviewState.status === 'APPROVED') {
                        newStates.set(fileId, { status: 'REJECTED', error: undefined, details: undefined });
                    }
                }
                return { fileReviewStates: newStates };
            });
        },
        navigateBulkRepairUp: () => set(state => ({
            selectedBulkRepairOptionIndex: (state.selectedBulkRepairOptionIndex - 1 + BULK_REPAIR_OPTIONS.length) % BULK_REPAIR_OPTIONS.length,
        })),
        navigateBulkRepairDown: () => set(state => ({
            selectedBulkRepairOptionIndex: (state.selectedBulkRepairOptionIndex + 1) % BULK_REPAIR_OPTIONS.length,
        })),
        navigateBulkInstructUp: () => set(state => ({
            selectedBulkInstructOptionIndex: (state.selectedBulkInstructOptionIndex - 1 + BULK_INSTRUCT_OPTIONS.length) % BULK_INSTRUCT_OPTIONS.length,
        })),
        navigateBulkInstructDown: () => set(state => ({
            selectedBulkInstructOptionIndex: (state.selectedBulkInstructOptionIndex + 1) % BULK_INSTRUCT_OPTIONS.length,
        })),
    },
}));
````

## File: src/stores/transaction.store.ts
````typescript
import { create } from 'zustand';
import { TransactionService } from '../services/transaction.service';
import { useViewStore } from './view.store';
import { useDashboardStore } from './dashboard.store';
import type { Transaction, TransactionStatus } from '../types/domain.types';

export type { Transaction };

interface TransactionState {
    transactions: Transaction[];
    actions: {
        loadTransactions: () => Promise<void>;
        updateTransactionStatus: (id: string, status: TransactionStatus) => void;
        updateTransaction: (id: string, updates: Partial<Transaction>) => void;
        addTransaction: (transaction: Transaction) => void;
        clearTransactions: () => void;
    };
}

export const useTransactionStore = create<TransactionState>((set) => ({
    transactions: [],
    actions: {
        loadTransactions: async () => {
            const transactions = await TransactionService.getAllTransactions();
            set({ transactions });
        },
        updateTransactionStatus: (id, status) => {
            set(state => ({
                transactions: state.transactions.map(tx =>
                    tx.id === id ? { ...tx, status, timestamp: Date.now() } : tx,
                ),
            }));
        },
        updateTransaction: (id, updates) => {
            set(state => ({
                transactions: state.transactions.map(tx =>
                    tx.id === id ? { ...tx, ...updates } : tx,
                ),
            }));
        },
        addTransaction: (transaction) => {
            set(state => ({
                transactions: [transaction, ...state.transactions],
            }));
            useDashboardStore.getState().actions.setSelectedIndex(0);
        },
        clearTransactions: () => set({ transactions: [] }),
    },
}));

// --- Selectors ---

/** Selects transactions by their status. */
export const selectTransactionsByStatus = (status: TransactionStatus) => (state: TransactionState) =>
    state.transactions.filter(tx => tx.status === status);

/** Selects the transaction currently targeted by the view store. */
export const selectSelectedTransaction = (state: TransactionState): Transaction | undefined => {
    const { selectedTransactionId } = useViewStore.getState();
    return state.transactions.find(t => t.id === selectedTransactionId);
};
````

## File: src/types/domain.types.ts
````typescript
import type { FileOperation } from 'relaycode-core';

// --- Core Domain Models ---

/** The type of change applied to a file. */
export type FileChangeType = 'MOD' | 'ADD' | 'DEL' | 'REN';

/** The review status of a file within a transaction. */
export type FileReviewStatus = 'FAILED' | 'APPROVED' | 'REJECTED' | 'AWAITING' | 'RE_APPLYING';

/** The result of a script execution. */
export interface ScriptResult {
    command: string;
    success: boolean;
    duration: number;
    summary: string;
    output: string;
}

/** The unified representation of a file change within a transaction. */
export interface FileItem {
    id: string;
    path: string;
    diff: string;
    linesAdded: number;
    linesRemoved: number;
    type: FileChangeType;
    strategy?: 'replace' | 'standard-diff' | 'search-replace';
}

/** The lifecycle status of a transaction. */
export type TransactionStatus =
    | 'PENDING'
    | 'APPLIED'
    | 'COMMITTING'
    | 'COMMITTED'
    | 'FAILED'
    | 'REVERTED'
    | 'IN-PROGRESS'
    | 'HANDOFF'
    | 'REJECTED';

/** The central data model for a code modification transaction. */
export interface Transaction {
    id: string;
    timestamp: number;
    status: TransactionStatus;
    hash: string;
    message: string;
    prompt?: string;
    reasoning?: string;
    error?: string;
    files?: FileItem[];
    scripts?: ScriptResult[];
    stats?: {
        files: number;
        linesAdded: number;
        linesRemoved: number;
    };
    operations?: FileOperation[];
}
````

## File: index.tsx
````typescript
import { render } from 'ink';
import App from './src/App';
import { useAppStore } from './src/stores/app.store';
import { useViewStore } from './src/stores/view.store';
import { useDetailStore } from './src/stores/detail.store';
import { useHistoryStore } from './src/stores/history.store';
import { useReviewStore } from './src/stores/review.store';
import { useTransactionStore } from './src/stores/transaction.store';
import { useCommitStore } from './src/stores/commit.store';
import { useNotificationStore } from './src/stores/notification.store';

const main = async () => {
    // Initialize stores
    await useTransactionStore.getState().actions.loadTransactions();
    const args = process.argv.slice(2);

    if (args[0] === 'debug-screen' && args[1]) {
        const screenName = args[1].replace(/\.tsx$/, '');
        const { actions: appActions } = useAppStore.getState();

        switch (screenName) {
            case 'DashboardScreen':
                appActions.showDashboardScreen();
                break;
            case 'GitCommitScreen':
                useCommitStore.getState().actions.prepareCommitScreen();
                appActions.showGitCommitScreen();
                break;
            case 'ReviewProcessingScreen':
                useReviewStore.getState().actions.load('1'); // Tx '1' is failure case
                useReviewStore.getState().actions.startProcessing('1');
                break;
            case 'ReviewScreen':
                useReviewStore.getState().actions.load('1');
                appActions.showReviewScreen();
                break;
            case 'TransactionDetailScreen':
                useDetailStore.getState().actions.load('3');
                appActions.showTransactionDetailScreen();
                break;
            case 'TransactionHistoryScreen':
                useHistoryStore.getState().actions.load();
                appActions.showTransactionHistoryScreen();
                break;
            case 'InitializationScreen':
                 appActions.showInitScreen();
                 break;
            case 'SplashScreen':
                 appActions.showSplashScreen();
                 break;
            case 'DebugMenu':
                appActions.showDashboardScreen();
                useViewStore.getState().actions.setActiveOverlay('debug');
                break;
            case 'DebugLogScreen':
                appActions.showDashboardScreen();
                useViewStore.getState().actions.setActiveOverlay('log');
                break;
            case 'NotificationScreen':
                appActions.showDashboardScreen();
                useNotificationStore.getState().actions.show({
                    type: 'success', title: 'DEBUG', message: 'This is a test notification.',
                });
                break;
            case 'SettingsScreen':
                appActions.showSettingsScreen();
                break;
            case 'AiProcessingScreen':
                useReviewStore.getState().actions.load('1'); // load failure case
                useReviewStore.getState().actions.startAiAutoFix();
                break;
            default:
                process.stderr.write(`Unknown debug screen: ${args[1]}\n`);
                process.exit(1);
        }
    }

    // Check if we're running in an interactive terminal
    if (process.stdin.isTTY && process.stdout.isTTY) {
        // eslint-disable-next-line no-console
        console.clear();
        render(<App />);
    } else {
        process.stderr.write('Interactive terminal required. Please run in a terminal that supports raw input mode.\n');
        process.exit(1);
    }
};

main().catch((err) => {
    // eslint-disable-next-line no-console
    console.error('Unhandled error during application startup:', err);
    process.exit(1);
});
````

## File: package.json
````json
{
  "name": "relaycode-tui",
  "module": "index.tsx",
  "type": "module",
  "private": true,
  "scripts": {
    "start": "bun run index.tsx",
    "dev": "bun run --watch index.tsx",
    "debug-screen": "bun run index.tsx debug-screen",
    "lint": "eslint .",
    "lint:fix": "eslint . --fix"
  },
  "dependencies": {
    "apply-multi-diff": "0.1.2",
    "clipboardy": "^4.0.0",
    "ink": "^6.3.1",
    "ink-select-input": "^4.2.2",
    "ink-spinner": "^5.0.0",
    "ink-text-input": "^6.0.0",
    "js-yaml": "^4.1.0",
    "konro": "0.1.17",
    "react": "^19.1.1",
    "relaycode-core": "0.1.3",
    "zustand": "^4.5.7"
  },
  "devDependencies": {
    "@types/bun": "latest",
    "@types/js-yaml": "^4.0.9",
    "@types/node": "^20.19.17",
    "@types/react": "^18.3.24",
    "@typescript-eslint/eslint-plugin": "^8.44.0",
    "@typescript-eslint/parser": "^8.44.0",
    "eslint": "^9.36.0",
    "eslint-plugin-react": "^7.37.5",
    "eslint-plugin-react-hooks": "^5.2.0",
    "typescript": "^5.9.2"
  }
}
````

## File: src/hooks/useDebugMenu.tsx
````typescript
import { useState } from 'react';
import { useAppStore } from '../stores/app.store';
import { useViewStore } from '../stores/view.store';
import { useDashboardStore } from '../stores/dashboard.store';
import { useReviewStore } from '../stores/review.store';
import { useDetailStore } from '../stores/detail.store';
import { useHistoryStore } from '../stores/history.store';
import { useInitStore } from '../stores/init.store';
import { useNotificationStore } from '../stores/notification.store';
import { useCommitStore } from '../stores/commit.store';
import { useCopyStore } from '../stores/copy.store';
import { CopyService } from '../services/copy.service';
import type { MenuItem } from '../types/debug.types';
import { useTransactionStore, selectTransactionsByStatus } from '../stores/transaction.store';
import { ClipboardService } from '../services/clipboard.service';
import { INITIAL_ANALYZE_TASKS, INITIAL_CONFIGURE_TASKS } from '../constants/init.constants';
import { UI_CONFIG } from '../config/ui.config';
import { OVERLAYS } from '../constants/view.constants';
import { useViewport } from './useViewport';
import { useListNavigator } from './useListNavigator';
export type { MenuItem } from '../types/debug.types';

const useDebugMenuActions = () => {
    const { actions: appActions } = useAppStore();
    const { actions: initActions } = useInitStore();
    const { actions: notificationActions } = useNotificationStore();
    const { actions: commitActions } = useCommitStore();
    const { actions: dashboardActions } = useDashboardStore();
    const { actions: reviewActions } = useReviewStore();
    const { actions: detailActions } = useDetailStore();
    const { actions: historyActions } = useHistoryStore();

    const menuItems: MenuItem[] = [
        {
            title: 'Simulate Pasting Valid Patch',
            action: () => ClipboardService.processClipboardContent(true),
        },
        {
            title: 'Simulate Pasting Invalid Text',
            action: () => ClipboardService.processClipboardContent(false),
        },
        {
            title: 'View Debug Log',
            action: () => useViewStore.getState().actions.setActiveOverlay(OVERLAYS.LOG),
        },
        {
            title: 'Show Success Notification',
            action: () => notificationActions.show({
                type: 'success',
                title: 'Operation Successful',
                message: 'The requested operation completed without errors.',
            }),
        },
        {
            title: 'Show Error Notification',
            action: () => notificationActions.show({
                type: 'error',
                title: 'Operation Failed',
                message: 'An unexpected error occurred. Check the debug log for details.',
            }),
        },
        {
            title: 'Show Info Notification',
            action: () => notificationActions.show({
                type: 'info',
                title: 'Information',
                message: 'This is an informational message for the user.',
            }),
        },
        {
            title: 'Show Warning Notification',
            action: () => notificationActions.show({
                type: 'warning',
                title: 'Warning',
                message: 'This action may have unintended side effects.',
            }),
        },
        {
            title: 'Splash Screen',
            action: () => appActions.showSplashScreen(),
        },
        {
            title: 'Splash Screen: Update Failed',
            action: () => {
                appActions.setSplashScreenDebugState('update-failed');
                appActions.showSplashScreen();
            },
        },
        {
            title: 'Init: Analyze Phase',
            action: () => {
                initActions.setPhase('ANALYZE');
                appActions.showInitScreen();
            },
        },
        {
            title: 'Init: Git Not Found Prompt',
            action: () => {
                initActions.resetInit();
                initActions.setTasks(INITIAL_ANALYZE_TASKS, INITIAL_CONFIGURE_TASKS);
                initActions.setAnalysisResults('relaycode-tui', true, false, false);
                initActions.setPhase('GIT_INIT_PROMPT');
                appActions.showInitScreen();
            },
        },
        {
            title: 'Init: Interactive Phase',
            action: () => {
                initActions.setPhase('INTERACTIVE');
                appActions.showInitScreen();
            },
        },
        {
            title: 'Init: Finalize Phase',
            action: () => {
                initActions.setPhase('FINALIZE');
                appActions.showInitScreen();
            },
        },
        {
            title: 'Dashboard: Listening',
            action: () => {
                dashboardActions.setStatus('LISTENING');
                appActions.showDashboardScreen();
            },
        },
        {
            title: 'Dashboard: Confirm Approve',
            action: () => {
                dashboardActions.startApproveAll();
                appActions.showDashboardScreen();
            },
        },
        {
            title: 'Dashboard: Approving',
            action: () => {
                dashboardActions.setStatus('APPROVING');
                appActions.showDashboardScreen();
            },
        },
        {
            title: 'Dashboard: Expanded View',
            action: () => {
                dashboardActions.setStatus('LISTENING');
                dashboardActions.setExpandedTransactionId('1');
                appActions.showDashboardScreen();
            },
        },
        {
            title: 'Review: Partial Failure (Default)',
            action: () => {
                reviewActions.load('1');
                appActions.showReviewScreen();
            },
        },
        {
            title: 'Review: Success',
            action: () => {
                reviewActions.load('2');
                appActions.showReviewScreen();
            },
        },
        {
            title: 'Review: Diff View',
            action: () => {
                reviewActions.load('1');
                reviewActions.setBodyView('diff');
                appActions.showReviewScreen();
            },
        },
        {
            title: 'Review: Reasoning View',
            action: () => {
                reviewActions.load('1', { bodyView: 'reasoning' });
                appActions.showReviewScreen();
            },
        },
        {
            title: 'Review: Copy Mode',
            action: () => {
                reviewActions.load('1');
                appActions.showReviewScreen();
                const tx = useTransactionStore.getState().transactions.find(t => t.id === '1');
                if (!tx) return;
                // On load, selected index is 0, so we can assume the first file.
                const selectedFile = tx.files && tx.files.length > 0
                    ? tx.files[0]
                    : undefined;
                useCopyStore.getState().actions.openForReview(tx, tx.files || [], selectedFile);
            },
        },
        {
            title: 'Review: Script Output',
            action: () => {
                reviewActions.load('2');
                appActions.showReviewScreen();
                reviewActions.setBodyView('script_output');
            },
        },
        {
            title: 'Review: Bulk Repair',
            action: () => {
                reviewActions.load('1', { bodyView: 'bulk_repair' });
                appActions.showReviewScreen();
            },
        },
        {
            title: 'Review: Bulk Repair (Navigable)',
            action: () => {
                reviewActions.load('1', { bodyView: 'bulk_repair', selectedBulkRepairOptionIndex: 1 });
                appActions.showReviewScreen();
            },
        },
        {
            title: 'Review: Bulk Instruct',
            action: () => {
                reviewActions.load('2'); // Load success case
                // Reject some files to enable the workflow
                reviewActions.toggleFileApproval('2-1');
                reviewActions.toggleFileApproval('2-2');
                reviewActions.showBulkInstruct();
                appActions.showReviewScreen();
            },
        },
        {
            title: 'Review: Handoff Confirm',
            action: () => {
                reviewActions.load('1', { bodyView: 'confirm_handoff' });
                appActions.showReviewScreen();
            },
        },
        {
            title: 'Review Processing (Success)',
            action: () => {
                // Use tx '2' which is the success case in prepareTransactionForReview
                reviewActions.load('2');
                reviewActions.startProcessing('2');
            },
        },
        {
            title: 'Review Processing (Failure)',
            action: () => {
                // Use tx '1' which is the failure case in prepareTransactionForReview
                reviewActions.load('1');
                reviewActions.startProcessing('1');
            },
        },
        {
            title: 'AI Processing Screen (Simulated)',
            action: () => {
                // Use tx '1' which is the failure case
                reviewActions.load('1');
                reviewActions.startAiAutoFix();
            },
        },
        {
            title: 'Git Commit Screen',
            action: () => {
                commitActions.prepareCommitScreen();
                appActions.showGitCommitScreen();
            },
        },
        {
            title: 'Git Commit Screen (Failure State)',
            action: () => {
                commitActions.prepareCommitScreen();
                appActions.showGitCommitScreen();
                // Fire-and-forget, the UI will update from the store
                commitActions.commit(true);
            },
        },
        {
            title: 'Git Commit: Copy Mode',
            action: () => {
                commitActions.prepareCommitScreen();
                appActions.showGitCommitScreen();
                const transactionsToCommit = selectTransactionsByStatus('APPLIED')(useTransactionStore.getState());
                const { finalCommitMessage } = useCommitStore.getState();
                const items = CopyService.getCopyItemsForCommit(
                    transactionsToCommit,
                    finalCommitMessage,
                );
                useCopyStore.getState().actions.open('Select data to copy from commit:', items);
            },
        },
        {
            title: 'Transaction Detail Screen',
            action: () => {
                // The dashboard store has transactions, we'll just pick one.
                detailActions.load('3'); // 'feat: implement new dashboard UI'
                appActions.showTransactionDetailScreen();
            },
        },
        {
            title: 'Detail: Copy Mode',
            action: () => {
                detailActions.load('3');
                appActions.showTransactionDetailScreen();
                const tx = useTransactionStore.getState().transactions.find(t => t.id === '3');
                if (!tx) return;
                const selectedFile = tx.files?.[0];
                useCopyStore.getState().actions.openForDetail(tx, selectedFile);
            },
        },
        {
            title: 'Detail: Diff View (for File Open action)',
            action: () => {
                detailActions.load('3', {
                    focusedItemPath: 'FILES/3-1',
                    bodyView: 'DIFF_VIEW',
                    expandedItemPaths: new Set(['FILES']),
                });
                appActions.showTransactionDetailScreen();
            },
        },
        {
            title: 'Detail: Revert Confirm',
            action: () => {
                detailActions.load('3', { bodyView: 'REVERT_CONFIRM' });
                appActions.showTransactionDetailScreen();
            },
        },
        {
            title: 'Transaction History Screen',
            action: () => {
                historyActions.load();
                appActions.showTransactionHistoryScreen();
            },
        },
        {
            title: 'History: L1 Drilldown (Content)',
            action: () => {
                historyActions.prepareDebugState('l1-drill-content');
                appActions.showTransactionHistoryScreen();
            },
        },
        {
            title: 'History: L2 Drilldown (Reasoning)',
            action: () => {
                historyActions.prepareDebugState('l2-drill-reasoning');
                appActions.showTransactionHistoryScreen();
            },
        },
        {
            title: 'History: L2 Drilldown (for File Open action)',
            action: () => {
                historyActions.prepareDebugState('l2-drill-diff');
                appActions.showTransactionHistoryScreen();
            },
        },
        {
            title: 'History: Filter Mode',
            action: () => {
                historyActions.prepareDebugState('filter');
                appActions.showTransactionHistoryScreen();
            },
        },
        {
            title: 'History: Copy Mode',
            action: () => {
                historyActions.prepareDebugState('copy');
                appActions.showTransactionHistoryScreen();
                const { transactions } = useTransactionStore.getState();
                const { selectedForAction } = useHistoryStore.getState();
                const txsToCopy = transactions.filter(tx => selectedForAction.has(tx.id));
                useCopyStore.getState().actions.openForHistory(txsToCopy);
            },
        },
        {
            title: 'History: Bulk Actions Mode',
            action: () => {
                historyActions.prepareDebugState('bulk');
                appActions.showTransactionHistoryScreen();
            },
        },
        {
            title: 'Settings Screen',
            action: () => {
                appActions.showSettingsScreen();
            },
        },
    ];
    return { menuItems };
};

export const useDebugMenu = () => {
    const [selectedIndex, setSelectedIndex] = useState(0);
    const { menuItems } = useDebugMenuActions();

    const { viewOffset, viewportHeight } = useViewport({
        selectedIndex,
        itemCount: menuItems.length,
        layoutConfig: UI_CONFIG.layout.debugMenu,
    });
    
    useListNavigator({
        itemCount: menuItems.length,
        viewportHeight,
        selectedIndex,
        onIndexChange: setSelectedIndex,
        isActive: useViewStore.getState().activeOverlay === OVERLAYS.DEBUG,
        onKey: (input, key) => {
            if (key.return) {
                const item = menuItems[selectedIndex];
                if (item) {
                    useViewStore.getState().actions.setActiveOverlay(OVERLAYS.NONE);
                    item.action();
                }
                return;
            }
            if (key.escape || key.leftArrow) {
                useViewStore.getState().actions.setActiveOverlay(OVERLAYS.NONE);
                return;
            }

            // No ctrl/meta keys for selection shortcuts, and only single characters
            if (key.ctrl || key.meta || input.length !== 1) return;

            if (input >= '1' && input <= '9') {
                const targetIndex = parseInt(input, 10) - 1;
                if (targetIndex < menuItems.length) {
                    setSelectedIndex(targetIndex);
                }
            } else if (input.toLowerCase() >= 'a' && input.toLowerCase() <= 'z') {
                const targetIndex = 9 + (input.toLowerCase().charCodeAt(0) - 'a'.charCodeAt(0));
                if (targetIndex < menuItems.length) {
                    setSelectedIndex(targetIndex);
                }
            }
        },
    });

    const menuItemsInView = menuItems.slice(viewOffset, viewOffset + viewportHeight);

    return {
        selectedIndex,
        menuItems: menuItemsInView,
        viewOffset,
        totalItems: menuItems.length,
    };
};
````

## File: src/services/clipboard.service.ts
````typescript
import { useTransactionStore, type Transaction } from '../stores/transaction.store';
import { useNotificationStore } from '../stores/notification.store';
import { useInitStore } from '../stores/init.store';
import { useReviewStore } from '../stores/review.store';
import { LoggerService } from './logger.service';
import clipboardy from 'clipboardy';

const MOCK_VALID_PATCH = `diff --git a/src/components/Button.tsx b/src/components/Button.tsx
index 12345..67890 100644
--- a/src/components/Button.tsx
+++ b/src/components/Button.tsx
@@ -1,5 +1,6 @@
-import React from 'react';
+import React, { useState } from 'react';

 const Button = () => <button>Click Me</button>;

 export default Button;
`;

const MOCK_INVALID_TEXT = 'This is just some regular text, not a patch.';

const createTransactionFromPatch = (patchContent: string): Transaction => {
    // In a real app, we would parse this. For demo, we'll create a mock.
    const lines = patchContent.split('\n');
    const linesAdded = lines.filter(l => l.startsWith('+')).length;
    const linesRemoved = lines.filter(l => l.startsWith('-')).length;
    const filePath = lines.find(l => l.startsWith('--- a/'))?.split(' a/')[1] || 'unknown/file.ts';

    return {
        id: (Math.random() * 1000).toFixed(0),
        timestamp: Date.now(),
        status: 'PENDING',
        hash: Math.random().toString(16).substring(2, 10),
        message: 'feat: apply patch from clipboard',
        prompt: 'A patch was manually pasted into the application.',
        reasoning: 'The user pasted clipboard content which was identified as a valid patch and processed into a new transaction.',
        files: [
            {
                id: `${(Math.random() * 1000).toFixed(0)}-1`,
                type: 'MOD',
                path: filePath,
                linesAdded,
                linesRemoved,
                diff: patchContent,
                strategy: 'standard-diff',
            },
        ],
        stats: {
            files: 1,
            linesAdded,
            linesRemoved,
        },
    };
};

import { getSystemPrompt } from './prompt.service';

const copySystemPrompt = async (projectId?: string | null) => {
    try {
        const id = projectId || useInitStore.getState().projectId;
        if (!id) throw new Error('Project ID not available to generate system prompt.');
        const prompt = getSystemPrompt(id);
        await clipboardy.write(prompt);
        LoggerService.info('System prompt copied to clipboard.');
        useNotificationStore.getState().actions.show({
            type: 'success',
            title: 'Clipboard Updated',
            message: 'System prompt has been copied to your clipboard.',
            duration: 2,
        });
    } catch (error) {
        LoggerService.error(`Failed to copy system prompt to clipboard: ${error}`);
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Clipboard Error',
            message: 'Could not copy system prompt to clipboard.',
            duration: 3,
        });
    }
};

/**
 * Simulates processing the clipboard content.
 * @param forceValidPatch For debug purposes, force the outcome. If undefined, it will be random.
 */
const processClipboardContent = async (forceValidPatch?: boolean) => {
    LoggerService.info('Manual paste detected. Processing clipboard content...');
    
    // Simulate reading from clipboardy
    const isActuallyValid = forceValidPatch === true || (forceValidPatch === undefined && Math.random() > 0.5);
    const clipboardContent = isActuallyValid ? MOCK_VALID_PATCH : MOCK_INVALID_TEXT;

    // Simulate checking if it's a valid patch
    if (clipboardContent.includes('diff --git')) {
        LoggerService.debug('Valid patch detected in clipboard. Creating transaction.');
        const newTransaction = createTransactionFromPatch(clipboardContent);

        // Add to store so it exists for the review process
        useTransactionStore.getState().actions.addTransaction(newTransaction);

        // Immediately start the review simulation
        LoggerService.debug(`Starting apply simulation for new transaction ${newTransaction.id}`);
        // Forcing 'success' scenario for pasted patches. The simulation itself can
        // result in a failure state which is then handled by the review screen.
        useReviewStore.getState().actions.startProcessing(newTransaction.id);

        useNotificationStore.getState().actions.show({
            type: 'info',
            title: 'Processing Pasted Patch',
            message: `Applying new transaction "${newTransaction.hash}"...`,
            duration: 2,
        });
    } else {
        LoggerService.debug('No valid patch detected in clipboard content.');
        useNotificationStore.getState().actions.show({
            type: 'info',
            title: 'Clipboard Ignored',
            message: 'Pasted content was not a valid patch.',
            duration: 3,
        });
    }
};

export const ClipboardService = {
    processClipboardContent,
    copySystemPrompt,
};
````

## File: src/services/init.service.ts
````typescript
import { promises as fs } from 'fs';
import path from 'path';
import { useInitStore } from '../stores/init.store';
import { INITIAL_ANALYZE_TASKS, INITIAL_CONFIGURE_TASKS } from '../constants/init.constants';
import { CONFIG_FILE_NAME_JSON, STATE_DIRECTORY_NAME, GITIGNORE_FILE_NAME, GITIGNORE_COMMENT, SYSTEM_PROMPT_FILE_NAME } from '../constants/fs.constants';
import { LoggerService } from './logger.service';
import { ShellService } from './shell.service';
import { getSystemPrompt } from './prompt.service';
import { ClipboardService } from './clipboard.service';

const CWD = process.cwd();

// --- UX Helpers ---
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// --- File System & Git Helpers ---

const fileExists = async (filePath: string): Promise<boolean> => {
    try {
        await fs.access(path.join(CWD, filePath));
        return true;
    } catch {
        return false;
    }
};

const getProjectId = async (): Promise<{ id: string, from: 'package.json' | 'directory' }> => {
    try {
        if (await fileExists('package.json')) {
            const pkgJsonPath = path.join(CWD, 'package.json');
            const fileContent = await fs.readFile(pkgJsonPath, 'utf-8');
            const pkgJson = JSON.parse(fileContent);
            if (pkgJson.name && typeof pkgJson.name === 'string') {
                return { id: pkgJson.name, from: 'package.json' };
            }
        }
    } catch (e) {
        LoggerService.warn(`Could not read project name from package.json: ${e instanceof Error ? e.message : String(e)}`);
    }
    return { id: path.basename(CWD), from: 'directory' };
};

const isGitRepository = async (): Promise<boolean> => {
    const gitCheck = await ShellService.executeShellCommand('git rev-parse --is-inside-work-tree', CWD);
    return gitCheck.exitCode === 0;
};

// --- Main Service Logic ---

const runInitializationProcess = async () => {
    LoggerService.info('Starting initialization process...');
    const { actions } = useInitStore.getState();
    actions.resetInit();
    actions.setTasks(INITIAL_ANALYZE_TASKS, INITIAL_CONFIGURE_TASKS);

    actions.setPhase('ANALYZE');
    LoggerService.debug('Phase set to ANALYZE');

    await delay(200);

    // 1. Analyze project
    actions.updateAnalyzeTask('scan', 'active');
    await delay(300);
    const { id: projectId, from: projectIdFrom } = await getProjectId();
    actions.updateAnalyzeTask('scan', 'done');
    LoggerService.debug(`Scan complete. Project ID is ${projectId} from ${projectIdFrom}`);

    await delay(150);
    actions.updateAnalyzeTask('project-id', 'active');
    await delay(300);
    actions.updateAnalyzeTask('project-id', 'done', `Using '${projectId}' (from ${projectIdFrom})`);

    await delay(150);
    actions.updateAnalyzeTask('config', 'active');
    await delay(300);
    const configFound = await fileExists(CONFIG_FILE_NAME_JSON);
    actions.updateAnalyzeTask('config', 'done', configFound ? 'Found' : 'Not found');
    LoggerService.debug(`Config file found: ${configFound}`);

    await delay(150);
    actions.updateAnalyzeTask('gitignore', 'active');
    await delay(300);
    const gitignoreFound = await fileExists(GITIGNORE_FILE_NAME);
    actions.updateAnalyzeTask('gitignore', 'done', gitignoreFound ? 'Found' : 'Not found');
    LoggerService.debug(`.gitignore file found: ${gitignoreFound}`);

    await delay(150);
    actions.updateAnalyzeTask('git', 'active');
    await delay(300);
    const gitInitialized = await isGitRepository();
    actions.updateAnalyzeTask('git', 'done', gitInitialized ? 'Found' : 'Not found');
    LoggerService.debug(`Git repository found: ${gitInitialized}`);

    actions.setAnalysisResults(projectId, gitignoreFound, gitInitialized, configFound);

    const relayDirExists = await fileExists(STATE_DIRECTORY_NAME);
    if (configFound && gitInitialized && relayDirExists) {
        await delay(300);
        actions.setPhase('ALREADY_INITIALIZED');
        LoggerService.info('Project appears to be already initialized.');
        return;
    }

    if (!gitInitialized) {
        await delay(300);
        actions.setPhase('GIT_INIT_PROMPT');
        LoggerService.debug('Phase set to GIT_INIT_PROMPT');
        return;
    }

    // If git is initialized, we can start configuration immediately before asking about .relay
    await resumeInitializationProcess();
};

const resumeInitializationProcess = async () => {
    const { gitInitChoice, interactiveChoice, actions, projectId, configFound } = useInitStore.getState();

    await delay(200);

    // This function handles the linear flow of initialization after analysis.
    
    // Step 1: Handle git initialization if needed.
    if (gitInitChoice !== null && interactiveChoice === null) {
        if (gitInitChoice === 'init') {
            LoggerService.info('User chose to initialize git repository.');
            const result = await ShellService.executeShellCommand('git init', CWD);
            if (result.exitCode === 0) {
                LoggerService.info('Git repository initialized successfully.');
                useInitStore.getState().actions.setGitInitialized(true);
            } else {
                LoggerService.error(`Failed to initialize git repository: ${result.stderr}`);
            }
        } else {
            LoggerService.info('User chose to not initialize git repository.');
        }
        await delay(200);
        // Fall through to start configuration.
    }

    // Step 2: Run pre-interactive configuration tasks. This runs after git choice, or immediately if git exists.
    if (interactiveChoice === null) {
        actions.setPhase('CONFIGURE');
        if (!projectId) return LoggerService.error('Project ID not found. Cannot configure.');

        // Task: Create relay.config.json
        await delay(150);
        actions.updateConfigureTask('config', 'active');
        await delay(300);
        if (!configFound) {
            const defaultConfig = {
                $schema: 'https://relay.noca.pro/schema.json',
                projectId,
                watcher: {
                    preferredStrategy: 'auto',
                },
                git: {
                    autoCommit: false,
                    autoGitBranch: {
                        enabled: false,
                        pattern: 'relay/{short_hash}',
                    },
                },
                patch: {
                    minFileChanges: 0,
                    maxFileChanges: null,
                    linter: { command: '', maxErrors: 0 },
                    scripts: { pre: '', post: '' },
                    autoApprove: false,
                },
            };
            await fs.writeFile(path.join(CWD, CONFIG_FILE_NAME_JSON), JSON.stringify(defaultConfig, null, 2));
            LoggerService.info(`Created ${CONFIG_FILE_NAME_JSON}`);
        }
        actions.updateConfigureTask('config', 'done');

        // Task: Initialize .relay state directory
        await delay(150);
        actions.updateConfigureTask('state-dir', 'active');
        await delay(300);
        const stateDir = path.join(CWD, STATE_DIRECTORY_NAME);
        await fs.mkdir(path.join(stateDir, 'prompts'), { recursive: true });
        await fs.mkdir(path.join(stateDir, 'transaction'), { recursive: true });
        LoggerService.info(`Initialized directory ${STATE_DIRECTORY_NAME}/`);
        actions.updateConfigureTask('state-dir', 'done');
        
        await delay(300);
        actions.setPhase('INTERACTIVE');
        return; // Pause for user input
    }
    
    // Step 3: Run post-interactive configuration tasks.
    if (interactiveChoice !== null) {
        actions.setPhase('CONFIGURE');
        await delay(200);

        // Task: Generate system prompt
        actions.updateConfigureTask('prompt', 'active');
        await delay(300);
        const systemPrompt = getSystemPrompt(projectId!);
        const systemPromptPath = path.join(CWD, STATE_DIRECTORY_NAME, 'prompts', SYSTEM_PROMPT_FILE_NAME);
        await fs.writeFile(systemPromptPath, systemPrompt);
        LoggerService.info(`Generated system prompt at ${systemPromptPath}`);
        actions.updateConfigureTask('prompt', 'done');

        // Task: Update .gitignore
        await delay(150);
        if (interactiveChoice === 'ignore') {
            actions.updateConfigureTask('gitignore', 'active');
            await delay(300);
            const gitignorePath = path.join(CWD, GITIGNORE_FILE_NAME);
            const entry = `\n${GITIGNORE_COMMENT}\n/${STATE_DIRECTORY_NAME}/\n`;
            try {
                if (await fileExists(GITIGNORE_FILE_NAME)) {
                    const content = await fs.readFile(gitignorePath, 'utf-8');
                    if (!content.includes(STATE_DIRECTORY_NAME)) {
                        await fs.appendFile(gitignorePath, entry);
                        LoggerService.info(`Updated ${GITIGNORE_FILE_NAME}`);
                    }
                } else {
                    await fs.writeFile(gitignorePath, entry.trim());
                    LoggerService.info(`Created ${GITIGNORE_FILE_NAME}`);
                }
            } catch (e) {
                 LoggerService.error(`Failed to update ${GITIGNORE_FILE_NAME}: ${e instanceof Error ? e.message : String(e)}`);
            }
             actions.updateConfigureTask('gitignore', 'done');
        } else {
            actions.updateConfigureTask('gitignore', 'done');
        }

        await delay(500);
        actions.setPhase('FINALIZE');
        LoggerService.info('Initialization process finalized.');
        await ClipboardService.copySystemPrompt(projectId);
    }
};

export const InitService = {
    runInitializationProcess,
    resumeInitializationProcess,
};
````

## File: eslint.config.js
````javascript
import js from "@eslint/js";
import reactPlugin from "eslint-plugin-react";
import reactHooksPlugin from "eslint-plugin-react-hooks";
import tseslint from "@typescript-eslint/eslint-plugin";
import tsparser from "@typescript-eslint/parser";

export default [
  js.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      parser: tsparser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: {
          jsx: true,
        },
      },
      globals: {
        React: "readonly",
        console: "readonly",
        process: "readonly",
        Buffer: "readonly",
        __dirname: "readonly",
        __filename: "readonly",
        global: "readonly",
        module: "readonly",
        require: "readonly",
        exports: "readonly",
        setTimeout: "readonly",
        clearTimeout: "readonly",
        setInterval: "readonly",
        clearInterval: "readonly",
        setImmediate: "readonly",
        clearImmediate: "readonly",
        describe: "readonly",
        it: "readonly",
        test: "readonly",
        expect: "readonly",
        beforeEach: "readonly",
        afterEach: "readonly",
        beforeAll: "readonly",
        afterAll: "readonly",
      },
    },
    plugins: {
      react: reactPlugin,
      "react-hooks": reactHooksPlugin,
      "@typescript-eslint": tseslint,
    },
    rules: {
      // TypeScript rules
      "no-unused-vars": "off", // Must be disabled to use the @typescript-eslint version
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/explicit-function-return-type": "off",
      "@typescript-eslint/explicit-module-boundary-types": "off",
      "@typescript-eslint/no-empty-interface": "off",
      "@typescript-eslint/no-empty-function": "off",

      // React rules
      "react/react-in-jsx-scope": "off", // Not needed with React 17+ JSX transform
      "react/prop-types": "off", // Using TypeScript
      "react/jsx-uses-react": "off", // Not needed with React 17+ JSX transform
      "react/jsx-uses-vars": "error",
      "react/jsx-key": "error",
      "react/no-unescaped-entities": "warn",
      "react/display-name": "off", // Often not needed in Ink components

      // React Hooks rules
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",

      // General rules
      "no-console": "warn",
      "no-debugger": "error",
      "prefer-const": "error",
      "no-var": "error",
      "object-shorthand": "error",
      "prefer-template": "error",
      "template-curly-spacing": "error",
      "no-multiple-empty-lines": ["error", { max: 1 }],
      quotes: ["error", "single", { avoidEscape: true }],
      semi: ["error", "always"],
      "comma-dangle": ["warn", "always-multiline"],
      indent: "off", // Disabled due to stack overflow issues
      "max-len": [
        "warn",
        {
          code: 120,
          ignoreUrls: true,
          ignoreStrings: true,
          ignoreTemplateLiterals: true,
        },
      ],
    },
    settings: {
      react: {
        version: "detect",
      },
    },
  },
  {
    files: ["**/*.js"],
    languageOptions: {
      ecmaVersion: "latest",
      sourceType: "module",
    },
    rules: {
      "no-unused-vars": "error",
      "no-console": "warn",
    },
  },
  {
    ignores: [
      "node_modules/**",
      "dist/**",
      "build/**",
      "*.min.js",
      "coverage/**",
      "relaycode.old",
    ],
  },
];
````

## File: tsconfig.json
````json
{
  "compilerOptions": {
    // Environment setup & latest features
    "lib": ["ESNext"],
    "target": "ESNext",
    "module": "Preserve",
    "moduleDetection": "force",
    "jsx": "react-jsx",
    "allowJs": true,

    // Bundler mode
    "moduleResolution": "bundler",
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "noEmit": true,

    // Best practices
    "strict": true,
    "skipLibCheck": true,
    "noFallthroughCasesInSwitch": true,
    "noUncheckedIndexedAccess": true,
    "noImplicitOverride": true,

    // Some stricter flags
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "noPropertyAccessFromIndexSignature": false
  },
  "exclude": ["relaycode.old"]
}
````
