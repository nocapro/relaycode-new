# Directory Structure
```
relaycode.old/
  src/
    commands/
      init.ts
      watch.ts
    core/
      config.ts
      db.ts
      prompt-generator.ts
      state.ts
      transaction.ts
    utils/
      fs.ts
      shell.ts
src/
  components/
    InitializationScreen.tsx
  constants/
    review.constants.ts
  hooks/
    useDebugMenu.tsx
  services/
    clipboard.service.ts
    config.service.ts
    fs.service.ts
    init.service.ts
    logger.service.ts
    patch.service.ts
    persistence.service.ts
    prompt.service.ts
    review.service.ts
    shell.service.ts
    transaction.service.ts
  stores/
    config.store.ts
    notification.store.ts
    review.store.ts
    transaction.store.ts
  types/
    config.types.ts
    domain.types.ts
    notification.types.ts
eslint.config.js
index.tsx
package.json
relay.config.json
tsconfig.json
```

# Files

## File: src/services/config.service.ts
```typescript
import { z } from 'zod';
import path from 'path';
import { promises as fs } from 'fs';
import type { Config } from '../types/config.types';
import { ConfigSchema } from '../types/config.types';
import { LoggerService } from './logger.service';

const CONFIG_FILE_NAMES = ['relay.config.json', '.relayrc.json', 'relay.json'];

const isEnoentError = (error: unknown): error is NodeJS.ErrnoException => {
  return (error as NodeJS.ErrnoException).code === 'ENOENT';
};

export const findConfigPath = async (cwd: string = process.cwd()): Promise<string | null> => {
  for (const fileName of CONFIG_FILE_NAMES) {
    const configPath = path.join(cwd, fileName);
    try {
      await fs.access(configPath);
      return configPath;
    } catch (error) {
      if (!isEnoentError(error)) {
        // ignore other errors for now to keep searching
      }
    }
  }
  return null;
};

export const loadConfig = async (cwd: string = process.cwd()): Promise<Config | null> => {
  const configPath = await findConfigPath(cwd);
  if (!configPath) {
    return null;
  }
  try {
    const stats = await fs.stat(configPath);
    if (stats.isDirectory()) {
      return null; // Path is a directory, not a file
    }
    const fileContent = await fs.readFile(configPath, 'utf-8');
    const configJson = JSON.parse(fileContent);
    return ConfigSchema.parse(configJson);
  } catch (error) {
    if (isEnoentError(error)) {
      return null;
    }
    if (error instanceof z.ZodError) {
      LoggerService.error(`Invalid configuration in ${path.basename(configPath)}: ${error.message}`);
      throw new Error(`Invalid configuration in ${path.basename(configPath)}: ${error.message}`);
    }
    throw error;
  }
};

export const getProjectId = async (cwd: string = process.cwd()): Promise<string> => {
    try {
      const pkgJsonPath = path.join(cwd, 'package.json');
      const stats = await fs.stat(pkgJsonPath);
      if (stats.isDirectory()) {
        throw new Error('Path is a directory, not a file');
      }
      const fileContent = await fs.readFile(pkgJsonPath, 'utf-8');
      const pkgJson = JSON.parse(fileContent);
      if (pkgJson.name && typeof pkgJson.name === 'string') {
        return pkgJson.name;
      }
    } catch (e) {
      // Ignore if package.json doesn't exist or is invalid
    }
    return path.basename(cwd);
};

/**
 * Provides a default configuration object, deriving the projectId from the environment.
 * This is useful for initialization or as a fallback.
 * @param cwd The current working directory.
 * @returns A promise that resolves to a default Config object.
 */
export const getDefaultConfig = async (cwd: string = process.cwd()): Promise<Config> => {
    const projectId = await getProjectId(cwd);
    // Use parse to apply defaults from the schema
    return ConfigSchema.parse({ projectId });
};


export const ConfigService = {
  findConfigPath,
  loadConfig,
  getDefaultConfig,
  getProjectId,
};
```

## File: src/stores/config.store.ts
```typescript
import { create } from 'zustand';
import type { Config } from '../types/config.types';
import { ConfigService } from '../services/config.service';

interface ConfigState {
    config: Config | null;
    isInitialized: boolean;
    actions: {
        initializeConfig: (cwd?: string) => Promise<void>;
    };
}

export const useConfigStore = create<ConfigState>((set) => ({
    config: null,
    isInitialized: false,
    actions: {
        initializeConfig: async (cwd: string = process.cwd()) => {
            const loadedConfig = await ConfigService.loadConfig(cwd);
            if (loadedConfig) {
                set({ config: loadedConfig, isInitialized: true });
            } else {
                // In a real app, we might want to handle this more gracefully,
                // perhaps by setting a default config or an "isError" state.
                // For now, we'll assume a config might not exist if `init` hasn't run.
                set({ config: null, isInitialized: true });
            }
        },
    },
}));
```

## File: relaycode.old/src/commands/init.ts
```typescript
import { promises as fs } from 'fs';
import path from 'path';
import { findConfig, createConfig, getProjectId, getStateDirectory } from '../core/config';
import { logger, getErrorMessage, isEnoentError } from '../utils/logger';
import {
  STATE_DIRECTORY_NAME,
  GITIGNORE_FILE_NAME,
  GITIGNORE_COMMENT,
  CONFIG_FILE_NAME_JSON,
} from '../utils/constants';
import chalk from 'chalk';
import { getSystemPrompt } from '../core/prompt-generator';

const PROMPT_FILE_NAME = 'system-prompt.md';

const getInitMessage = (projectId: string, promptFilePath: string): string => `
${chalk.green('✅ relaycode has been initialized for this project.')}

Configuration file created: ${chalk.cyan(CONFIG_FILE_NAME_JSON)}
Default system prompt created: ${chalk.cyan(promptFilePath)}

Project ID: ${chalk.cyan(projectId)}

${chalk.bold('Next steps:')}
${chalk.gray('1.')} (Optional) Open ${chalk.cyan(CONFIG_FILE_NAME_JSON)} to customize settings. The config is organized into sections:
   - In ${chalk.yellow("'watcher'")}, you can set ${chalk.yellow("'preferredStrategy'")} to control AI patch generation ('auto', 'standard-diff', 'search-replace', etc.).
   - In ${chalk.yellow("'git'")}, you can enable ${chalk.yellow("'git.autoGitBranch'")} to create a new branch for each transaction.
   - In ${chalk.yellow("'patch'")}, you can configure the linter, pre/post commands, and approval behavior.

${chalk.gray('2.')} (Optional) You can customize the AI instructions by editing ${chalk.cyan(promptFilePath)}.

${chalk.gray('3.')} Run ${chalk.magenta("'relay watch'")} in your terminal. It will automatically copy the system prompt to your clipboard.

${chalk.gray('4.')} Paste the system prompt into your AI assistant's "System Prompt" or "Custom Instructions".
`;


const updateGitignore = async (cwd: string): Promise<void> => {
  const gitignorePath = path.join(cwd, GITIGNORE_FILE_NAME);
  const entry = `\n${GITIGNORE_COMMENT}\n/${STATE_DIRECTORY_NAME}/\n`;

  try {
    const stats = await fs.stat(gitignorePath);
    if (stats.isDirectory()) {
      throw new Error('Path is a directory, not a file');
    }
    let content = await fs.readFile(gitignorePath, 'utf-8');
    if (!content.includes(STATE_DIRECTORY_NAME)) {
      content += entry;
      await fs.writeFile(gitignorePath, content);
      logger.info(`Updated ${chalk.cyan(GITIGNORE_FILE_NAME)} to ignore ${chalk.cyan(STATE_DIRECTORY_NAME)}/`);
    }
  } catch (error) {
    if (isEnoentError(error)) {
      await fs.writeFile(gitignorePath, entry.trim());
      logger.info(`Created ${chalk.cyan(GITIGNORE_FILE_NAME)} and added ${chalk.cyan(STATE_DIRECTORY_NAME)}/`);
    } else {
      logger.error(`Failed to update ${chalk.cyan(GITIGNORE_FILE_NAME)}: ${getErrorMessage(error)}`);
    }
  }
};

export const initCommand = async (cwd: string = process.cwd()): Promise<void> => {
  logger.info('Initializing relaycode in this project...');

  let config = await findConfig(cwd);
  let isNewProject = false;

  if (!config) {
    isNewProject = true;
    const projectId = await getProjectId(cwd);
    config = await createConfig(projectId, cwd);
    logger.success(`Created configuration file: ${chalk.cyan(CONFIG_FILE_NAME_JSON)}`);
  } else {
    logger.info(`Configuration file found. Verifying project setup...`);
  }

  const projectId = config.projectId;

  // Explicitly create the transaction directory so `log` command doesn't fail on a fresh init
  const stateDir = getStateDirectory(cwd);
  await fs.mkdir(path.join(stateDir, 'transaction'), { recursive: true });
  if (isNewProject) {
    logger.success(`Created state directory: ${STATE_DIRECTORY_NAME}/`);
  }

  // Create system prompt file if it doesn't exist
  const promptsDir = path.join(stateDir, 'prompts');
  await fs.mkdir(promptsDir, { recursive: true });
  const systemPromptPath = path.join(promptsDir, PROMPT_FILE_NAME);
  const relativePromptPath = path.join(STATE_DIRECTORY_NAME, 'prompts', PROMPT_FILE_NAME);
  
  let promptFileExists = false;
  try {
      await fs.access(systemPromptPath);
      promptFileExists = true;
  } catch (e) {
      // file doesn't exist
  }

  if (!promptFileExists) {
    const systemPrompt = getSystemPrompt(projectId, config.watcher.preferredStrategy, config.patch);
    await fs.writeFile(systemPromptPath, systemPrompt);
    logger.success(`Created default system prompt: ${chalk.cyan(relativePromptPath)}`);
  }

  await updateGitignore(cwd);

  if (isNewProject) {
      logger.log(getInitMessage(projectId, relativePromptPath));
  } else {
      logger.success('✅ Project setup verified. Your project is ready.');
      logger.info(`You can now run ${chalk.magenta("'relay watch'")}.`);
  }
};
```

## File: relaycode.old/src/commands/watch.ts
```typescript
import {
  findConfig,
  loadConfigOrExit,
  findConfigPath,
  getStateDirectory,
} from '../core/config';
import { createClipboardWatcher, createBulkClipboardWatcher } from '../core/clipboard';
import chalk from 'chalk';
import {
  parseLLMResponse,
  type ParsedLLMResponse,
  logger as coreLogger,
} from 'relaycode-core';
import { processPatch, processPatchesBulk } from '../core/transaction';
import { logger, getErrorMessage } from '../utils/logger';
import { type Config } from 'relaycode-core';
import fs from 'fs';
import path from 'path';
import clipboardy from 'clipboardy';


export const watchCommand = async (options: { yes?: boolean } = {}, cwd: string = process.cwd()): Promise<{ stop: () => void }> => {
  let clipboardWatcher: { stop: () => void } | null = null;
  let configWatcher: fs.FSWatcher | null = null;
  let debounceTimer: NodeJS.Timeout | null = null;

  const startServices = async (config: Config) => {
    // Stop existing watcher if it's running
    if (clipboardWatcher) {
      clipboardWatcher.stop();
    }

    logger.setLevel(config.core.logLevel);
    if (config.core.logLevel === 'debug') {
      coreLogger.setLevel('debug');
    }
    logger.debug(`Log level set to: ${config.core.logLevel}`);
    logger.debug(`Preferred strategy set to: ${config.watcher.preferredStrategy}`);

    const systemPromptPath = path.join(getStateDirectory(cwd), 'prompts', 'system-prompt.md');
    try {
      const systemPrompt = await fs.promises.readFile(systemPromptPath, 'utf-8');
      await clipboardy.write(systemPrompt);
      logger.success('✅ System prompt copied to clipboard.');
      logger.info(
        `Paste it into your LLM's "System Prompt" or "Custom Instructions" section.`
      );
    } catch (error) {
      logger.error(
        `Could not read or copy system prompt from ${chalk.cyan(systemPromptPath)}.`
      );
      logger.info(
        `Please run ${chalk.magenta("'relay init'")} to generate it, or create it manually.`
      );
      logger.debug(`Error details: ${getErrorMessage(error)}`);
    }

    // Use bulk clipboard watcher if bulk mode is enabled
    if (config.watcher.enableBulkProcessing) {
      clipboardWatcher = createBulkClipboardWatcher(
        config.watcher.clipboardPollInterval,
        async (contents) => {
          logger.info(`Processing ${contents.length} clipboard items in bulk mode...`);

          const parsedResponses: ParsedLLMResponse[] = [];
          for (const content of contents) {
            const parsedResponse = parseLLMResponse(content);
            if (parsedResponse) {
              if (parsedResponse.ignoredBlocks && parsedResponse.ignoredBlocks.length > 0) {
                parsedResponse.ignoredBlocks.forEach(block => {
                  logger.warn(`${chalk.yellow('⚠ Ignored block:')} ${block.reason}`);
                });
              }
              // Only add responses that have operations to process
              if (parsedResponse.operations.length > 0) {
                parsedResponses.push(parsedResponse);
              }
            }
          }

          if (parsedResponses.length === 0) {
            logger.warn('No operations to process from clipboard items.');
            return;
          }

          await processPatchesBulk(config, parsedResponses, { cwd, notifyOnStart: true, yes: options.yes });
          logger.info(chalk.gray(`\n[relay] Watching for patches...`));
        },
        config.watcher.bulkSize || 5,
        config.watcher.bulkTimeout || 30000
      );
    } else {
      clipboardWatcher = createClipboardWatcher(config.watcher.clipboardPollInterval, async (content) => {
        logger.debug('New clipboard content detected. Attempting to parse...');
        const parsedResponse = parseLLMResponse(content);

        if (!parsedResponse) {
          logger.debug('Clipboard content is not a valid relaycode patch. Ignoring.');
          return;
        }
        
        // Check project ID before notifying and processing.
        if (parsedResponse.control.projectId !== config.projectId) {
          logger.debug(`Ignoring patch for different project (expected '${config.projectId}', got '${parsedResponse.control.projectId}').`);
          return;
        }

        if (parsedResponse.ignoredBlocks && parsedResponse.ignoredBlocks.length > 0) {
            parsedResponse.ignoredBlocks.forEach(block => {
                logger.warn(`${chalk.yellow('⚠ Ignored block:')} ${block.reason}`);
            });
        }
        if (parsedResponse.operations.length === 0) {
            return; // Silently return, user has been notified of ignored blocks if any.
        }

        await processPatch(config, parsedResponse, { cwd, notifyOnStart: true, yes: options.yes });
        logger.info(chalk.gray(`\n[relay] Watching for patches...`));
      });
    }
  };

  const handleConfigChange = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(async () => {
      logger.info(`Configuration file change detected. Reloading...`);
      try {
        const newConfig = await findConfig(cwd);
        if (newConfig) {
          logger.success('Configuration reloaded. Restarting services...');
          await startServices(newConfig);
        } else {
          logger.error(`Configuration file is invalid or has been deleted. Services paused.`);
          if (clipboardWatcher) {
            clipboardWatcher.stop();
            clipboardWatcher = null;
          }
        }
      } catch (error) {
        logger.error(`Error reloading configuration: ${error instanceof Error ? error.message : String(error)}`);
      }
    }, 250);
  };

  // Initial startup
  const initialConfig = await loadConfigOrExit(cwd);
  const configPath = await findConfigPath(cwd);
  
  const { clipboardPollInterval } = initialConfig.watcher;
  logger.info(
    chalk.gray(
      `[relay] Watching for patches... (project: ${initialConfig.projectId}, approval: ${initialConfig.patch.approvalMode}, poll: ${clipboardPollInterval}ms)`
    )
  );
  
  logger.success('Configuration loaded. Starting relaycode watch...');
  await startServices(initialConfig);

  // Watch for changes after initial setup
  if (initialConfig.core.watchConfig && configPath) {
    configWatcher = fs.watch(configPath, handleConfigChange);
  } else {
    logger.info('Configuration file watching is disabled. Changes to config will require a restart to take effect.');
  }

  const stopAll = () => {
    if (clipboardWatcher) {
      clipboardWatcher.stop();
    }
    if (configWatcher) {
      configWatcher.close();
      logger.info('Configuration file watcher stopped.');
    }
    if (debounceTimer) {
      clearTimeout(debounceTimer);
    }
  };
  return { stop: stopAll };
};
```

## File: relaycode.old/src/core/config.ts
```typescript
import { z } from 'zod';
import path from 'path';
import { promises as fs } from 'fs';
import { type Config, ConfigSchema } from 'relaycode-core';
import { CONFIG_FILE_NAMES, STATE_DIRECTORY_NAME, CONFIG_FILE_NAME_JSON } from '../utils/constants';
import { logger, isEnoentError } from '../utils/logger';
import chalk from 'chalk';

export const findConfigPath = async (cwd: string = process.cwd()): Promise<string | null> => {
  for (const fileName of CONFIG_FILE_NAMES) {
    const configPath = path.join(cwd, fileName);
    try {
      await fs.access(configPath);
      return configPath;
    } catch (error) {
      if (!isEnoentError(error)) {
        // ignore other errors for now to keep searching
      }
    }
  }
  return null;
};

export const findConfig = async (cwd: string = process.cwd()): Promise<Config | null> => {
  const configPath = await findConfigPath(cwd);
  if (!configPath) {
    return null;
  }
  try {
    const stats = await fs.stat(configPath);
    if (stats.isDirectory()) {
      return null; // Path is a directory, not a file
    }
    const fileContent = await fs.readFile(configPath, 'utf-8');
    const configJson = JSON.parse(fileContent);
    return ConfigSchema.parse(configJson);
  } catch (error) {
    if (isEnoentError(error)) {
      return null;
    }
    if (error instanceof z.ZodError) {
      throw new Error(`Invalid configuration in ${path.basename(configPath)}: ${error.message}`);
    }
    throw error;
  }
};

export const loadConfigOrExit = async (cwd: string = process.cwd()): Promise<Config> => {
  const config = await findConfig(cwd);
  if (!config) {
    logger.error(`Configuration file ('${chalk.cyan(CONFIG_FILE_NAME_JSON)}') not found.`);
    logger.info(`Please run ${chalk.magenta("'relay init'")} to create one.`);
    process.exit(1);
  }
  return config;
};

const stateDirectoryCache = new Map<string, boolean>();

export const getStateDirectory = (cwd: string) => path.resolve(cwd, STATE_DIRECTORY_NAME);

export const ensureStateDirExists = async (cwd: string = process.cwd()): Promise<void> => {
  const stateDirPath = getStateDirectory(cwd);
  if (!stateDirectoryCache.has(stateDirPath)) {
    await fs.mkdir(stateDirPath, { recursive: true });
    stateDirectoryCache.set(stateDirPath, true);
  }
};

export const createConfig = async (projectId: string, cwd: string = process.cwd()): Promise<Config> => {

  const defaultConfig = ConfigSchema.parse({ projectId });

  const configContent = {
    $schema: "https://relay.noca.pro/schema.json",
    ...defaultConfig
  };

  const configPath = path.join(cwd, CONFIG_FILE_NAME_JSON);
  await fs.writeFile(configPath, JSON.stringify(configContent, null, 2));

  return configContent;
};

export const getProjectId = async (cwd: string = process.cwd()): Promise<string> => {
  try {
    const pkgJsonPath = path.join(cwd, 'package.json');
    const stats = await fs.stat(pkgJsonPath);
    if (stats.isDirectory()) {
      throw new Error('Path is a directory, not a file');
    }
    const fileContent = await fs.readFile(pkgJsonPath, 'utf-8');
    const pkgJson = JSON.parse(fileContent);
    if (pkgJson.name && typeof pkgJson.name === 'string') {
      return pkgJson.name;
    }
  } catch (e) {
    // Ignore if package.json doesn't exist or is invalid
  }
  return path.basename(cwd);
};
```

## File: relaycode.old/src/core/db.ts
```typescript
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
```

## File: relaycode.old/src/core/prompt-generator.ts
```typescript
import { type Config } from 'relaycode-core';

export const getSystemPrompt = (
  projectId: string,
  preferredStrategy: Config['watcher']['preferredStrategy'],
  patchConfig: Config['patch'],
): string => {
  const intro = `You are an expert AI programmer. To modify a file, you MUST use a code block with a specified patch strategy.`;

  const syntaxAuto = `
**Syntax:**
\`\`\`typescript // filePath {patchStrategy}
... content ...
\`\`\`
- \`filePath\`: The path to the file. **If the path contains spaces, it MUST be enclosed in double quotes.**
- \`patchStrategy\`: (Optional) One of \`standard-diff\`, \`search-replace\`. If omitted, the entire file is replaced (this is the \`replace\` strategy).

**Examples:**
\`\`\`typescript // src/components/Button.tsx
...
\`\`\`
\`\`\`typescript // "src/components/My Component.tsx" standard-diff
...
\`\`\``;

  const syntaxReplace = `
**Syntax:**
\`\`\`typescript // filePath
... content ...
\`\`\`
- \`filePath\`: The path to the file. **If the path contains spaces, it MUST be enclosed in double quotes.**
- Only the \`replace\` strategy is enabled. This means you must provide the ENTIRE file content for any change. This is suitable for creating new files or making changes to small files.`;

  const syntaxStandardDiff = `
**Syntax:**
\`\`\`typescript // filePath standard-diff
... diff content ...
\`\`\`
- \`filePath\`: The path to the file. **If the path contains spaces, it MUST be enclosed in double quotes.**
- You must use the \`standard-diff\` patch strategy for all modifications.`;

  const syntaxSearchReplace = `
**Syntax:**
\`\`\`typescript // filePath search-replace
... diff content ...
\`\`\`
- \`filePath\`: The path to the file. **If the path contains spaces, it MUST be enclosed in double quotes.**
- You must use the \`search-replace\` patch strategy for all modifications.`;

  const sectionStandardDiff = `---

### Strategy 1: Advanced Unified Diff (\`standard-diff\`) - RECOMMENDED

Use for most changes, like refactoring, adding features, and fixing bugs. It's resilient to minor changes in the source file.

**Diff Format:**
1.  **File Headers**: Start with \`--- {filePath}\` and \`+++ {filePath}\`.
2.  **Hunk Header**: Use \`@@ ... @@\`. Exact line numbers are not needed.
3.  **Context Lines**: Include 2-3 unchanged lines before and after your change for context.
4.  **Changes**: Mark additions with \`+\` and removals with \`-\`. Maintain indentation.

**Example:**
\`\`\`diff
--- src/utils.ts
+++ src/utils.ts
@@ ... @@
    function calculateTotal(items: number[]): number {
-      return items.reduce((sum, item) => {
-        return sum + item;
-      }, 0);
+      const total = items.reduce((sum, item) => {
+        return sum + item * 1.1;  // Add 10% markup
+      }, 0);
+      return Math.round(total * 100) / 100;  // Round to 2 decimal places
+    }
\`\`\`
`;

  const sectionSearchReplace = `---

### Strategy 2: Search-Replace (\`search-replace\`)

Use for precise, surgical replacements. The \`SEARCH\` block must be an exact match of the content in the file.

**Diff Format:**
Repeat this block for each replacement.
\`\`\`diff
<<<<<<< SEARCH
[exact content to find including whitespace]
=======
[new content to replace with]
>>>>>>> REPLACE
\`\`\`
`;

  const otherOps = `---

### Other Operations

-   **Creating a file**: Use the default \`replace\` strategy (omit the strategy name) and provide the full file content.
-   **Deleting a file**:
    \`\`\`typescript // path/to/file.ts
    //TODO: delete this file
    \`\`\`
    \`\`\`typescript // "path/to/My Old Component.ts"
    //TODO: delete this file
    \`\`\`
-   **Renaming/Moving a file**:
    \`\`\`json // rename-file
    {
      "from": "src/old/path/to/file.ts",
      "to": "src/new/path/to/file.ts"
    }
    \`\`\`
`;

  const finalSteps_rules = [];
  if (patchConfig.minFileChanges > 0) {
    finalSteps_rules.push(`You must modify at least ${patchConfig.minFileChanges} file(s) in this transaction.`);
  }
  if (patchConfig.maxFileChanges) {
    finalSteps_rules.push(`You must not modify more than ${patchConfig.maxFileChanges} file(s) in this transaction.`);
  }

  const finalSteps_list = [
    'Add your step-by-step reasoning in plain text before each code block.',
  ];
  if (finalSteps_rules.length > 0) {
    finalSteps_list.push(`Adhere to file limits: ${finalSteps_rules.join(' ')}`);
  }
  finalSteps_list.push('ALWAYS add the following YAML block at the very end of your response. Use the exact projectId shown here. Generate a new random uuid for each response.');

  const finalSteps_list_string = finalSteps_list.map((item, index) => `${index + 1}.  ${item}`).join('\n');

  const finalSteps = `---

### Final Steps

${finalSteps_list_string}

    \`\`\`yaml
    projectId: ${projectId}
    uuid: (generate a random uuid)
    changeSummary: # A list of key-value pairs for changes
      - edit: src/main.ts
      - new: src/components/Button.tsx
      - delete: src/utils/old-helper.ts
    promptSummary: A brief summary of my request.
    gitCommitMsg: >-
      feat: A concise, imperative git commit message.

      Optionally, provide a longer description here.
    \`\`\`
`;

  const strategyInfo = {
    auto: { syntax: syntaxAuto, details: `${sectionStandardDiff}\n${sectionSearchReplace}` },
    replace: { syntax: syntaxReplace, details: '' },
    'standard-diff': { syntax: syntaxStandardDiff, details: sectionStandardDiff },
    'search-replace': { syntax: syntaxSearchReplace, details: sectionSearchReplace },
  };

  const preferred = strategyInfo[preferredStrategy] ?? strategyInfo.auto;
  const syntax = preferred.syntax;
  const strategyDetails = preferred.details;

  const promptParts = [intro, syntax, strategyDetails, otherOps, finalSteps];
  return promptParts.filter(Boolean).join('\n');
};
```

## File: relaycode.old/src/core/state.ts
```typescript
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
```

## File: relaycode.old/src/core/transaction.ts
```typescript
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
```

## File: relaycode.old/src/utils/fs.ts
```typescript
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
```

## File: relaycode.old/src/utils/shell.ts
```typescript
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
```

## File: src/services/patch.service.ts
```typescript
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
```

## File: src/services/persistence.service.ts
```typescript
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

const readStateFile = async (uuid: string, cwd: string = process.cwd()): Promise<StateFile | null> => {
  const db = getDb(cwd);
  const record = await db.query().from('transactions').where({ uuid, status: 'committed' }).first();
  return record ? toStateFile(record) : null;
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
    hasBeenProcessed,
    readAllStateFiles,
    readStateFile,
};
```

## File: src/services/prompt.service.ts
```typescript
import type { Config } from '../types/config.types';

export const getSystemPrompt = (
  projectId: string,
  config: Config,
): string => {
  const preferredStrategy = config.watcher.preferredStrategy;
  const patchConfig = config.patch;

  const intro = 'You are an expert AI programmer. To modify a file, you MUST use a code block with a specified patch strategy.';

  const syntaxAuto = `
**Syntax:**
\`\`\`typescript // filePath {patchStrategy}
... content ...
\`\`\`
- \`filePath\`: The path to the file. **If the path contains spaces, it MUST be enclosed in double quotes.**
- \`patchStrategy\`: (Optional) One of \`standard-diff\`, \`search-replace\`. If omitted, the entire file is replaced (this is the \`replace\` strategy).

**Examples:**
\`\`\`typescript // src/components/Button.tsx
...
\`\`\`
\`\`\`typescript // "src/components/My Component.tsx" standard-diff
...
\`\`\``;

  const syntaxReplace = `
**Syntax:**
\`\`\`typescript // filePath
... content ...
\`\`\`
- \`filePath\`: The path to the file. **If the path contains spaces, it MUST be enclosed in double quotes.**
- Only the \`replace\` strategy is enabled. This means you must provide the ENTIRE file content for any change. This is suitable for creating new files or making changes to small files.`;

  const syntaxStandardDiff = `
**Syntax:**
\`\`\`typescript // filePath standard-diff
... diff content ...
\`\`\`
- \`filePath\`: The path to the file. **If the path contains spaces, it MUST be enclosed in double quotes.**
- You must use the \`standard-diff\` patch strategy for all modifications.`;

  const syntaxSearchReplace = `
**Syntax:**
\`\`\`typescript // filePath search-replace
... diff content ...
\`\`\`
- \`filePath\`: The path to the file. **If the path contains spaces, it MUST be enclosed in double quotes.**
- You must use the \`search-replace\` patch strategy for all modifications.`;

  const sectionStandardDiff = `---

### Strategy 1: Advanced Unified Diff (\`standard-diff\`) - RECOMMENDED

Use for most changes, like refactoring, adding features, and fixing bugs. It's resilient to minor changes in the source file.

**Diff Format:**
1.  **File Headers**: Start with \`--- {filePath}\` and \`+++ {filePath}\`.
2.  **Hunk Header**: Use \`@@ ... @@\`. Exact line numbers are not needed.
3.  **Context Lines**: Include 2-3 unchanged lines before and after your change for context.
4.  **Changes**: Mark additions with \`+\` and removals with \`-\`. Maintain indentation.

**Example:**
\`\`\`diff
--- src/utils.ts
+++ src/utils.ts
@@ ... @@
    function calculateTotal(items: number[]): number {
-      return items.reduce((sum, item) => {
-        return sum + item;
-      }, 0);
+      const total = items.reduce((sum, item) => {
+        return sum + item * 1.1;  // Add 10% markup
+      }, 0);
+      return Math.round(total * 100) / 100;  // Round to 2 decimal places
+    }
\`\`\`
`;

  const sectionSearchReplace = `---

### Strategy 2: Search-Replace (\`search-replace\`)

Use for precise, surgical replacements. The \`SEARCH\` block must be an exact match of the content in the file.

**Diff Format:**
Repeat this block for each replacement.
\`\`\`diff
<<<<<<< SEARCH
[exact content to find including whitespace]
=======
[new content to replace with]
>>>>>>> REPLACE
\`\`\`
`;

  const otherOps = `---

### Other Operations

-   **Creating a file**: Use the default \`replace\` strategy (omit the strategy name) and provide the full file content.
-   **Deleting a file**:
    \`\`\`typescript // path/to/file.ts
    //TODO: delete this file
    \`\`\`
    \`\`\`typescript // "path/to/My Old Component.ts"
    //TODO: delete this file
    \`\`\`
-   **Renaming/Moving a file**:
    \`\`\`json // rename-file
    {
      "from": "src/old/path/to/file.ts",
      "to": "src/new/path/to/file.ts"
    }
    \`\`\`
`;

  const finalSteps_rules = [];
  if (patchConfig.minFileChanges > 0) {
    finalSteps_rules.push(`You must modify at least ${patchConfig.minFileChanges} file(s) in this transaction.`);
  }
  if (patchConfig.maxFileChanges) {
    finalSteps_rules.push(`You must not modify more than ${patchConfig.maxFileChanges} file(s) in this transaction.`);
  }

  const finalSteps_list = [
    'Add your step-by-step reasoning in plain text before each code block.',
  ];
  if (finalSteps_rules.length > 0) {
    finalSteps_list.push(`Adhere to file limits: ${finalSteps_rules.join(' ')}`);
  }
  finalSteps_list.push('ALWAYS add the following YAML block at the very end of your response. Use the exact projectId shown here. Generate a new random uuid for each response.');

  const finalSteps_list_string = finalSteps_list.map((item, index) => `${index + 1}.  ${item}`).join('\n');

  const finalSteps = `---

### Final Steps

${finalSteps_list_string}

    \`\`\`yaml
    projectId: ${projectId}
    uuid: (generate a random uuid)
    changeSummary: # A list of key-value pairs for changes
      - edit: src/main.ts
      - new: src/components/Button.tsx
      - delete: src/utils/old-helper.ts
    promptSummary: A brief summary of my request.
    gitCommitMsg: >-
      feat: A concise, imperative git commit message.

      Optionally, provide a longer description here.
    \`\`\`
`;

  const strategyInfo = {
    auto: { syntax: syntaxAuto, details: `${sectionStandardDiff}\n${sectionSearchReplace}` },
    replace: { syntax: syntaxReplace, details: '' },
    'standard-diff': { syntax: syntaxStandardDiff, details: sectionStandardDiff },
    'search-replace': { syntax: syntaxSearchReplace, details: sectionSearchReplace },
  };

  const preferred = strategyInfo[preferredStrategy] ?? strategyInfo.auto;
  const syntax = preferred.syntax;
  const strategyDetails = preferred.details;

  const promptParts = [intro, syntax, strategyDetails, otherOps, finalSteps];
  return promptParts.filter(Boolean).join('\n');
};
```

## File: src/stores/notification.store.ts
```typescript
import { create } from 'zustand';
import { useViewStore } from './view.store';
import type { NotificationPayload } from '../types/notification.types';

interface NotificationState {
    isVisible: boolean;
    notification: NotificationPayload | null;
    actions: {
        show: (payload: NotificationPayload) => void;
        hide: () => void;
    };
}

export const useNotificationStore = create<NotificationState>((set) => ({
    isVisible: false,
    notification: null,
    actions: {
        show: (payload) => {
            set({ isVisible: true, notification: payload });
            useViewStore.getState().actions.setActiveOverlay('notification');
        },
        hide: () => {
            set({ isVisible: false, notification: null });
            useViewStore.getState().actions.setActiveOverlay('none');
        },
    },
}));
```

## File: src/types/config.types.ts
```typescript
import { z } from 'zod';

const GitBranchSchema = z.object({
    enabled: z.boolean().default(false),
    pattern: z.string().default('relay/{short_prompt}'),
});

const GitConfigSchema = z.object({
    autoCommit: z.boolean().default(true),
    autoGitBranch: GitBranchSchema.default({}),
});

const LinterConfigSchema = z.object({
    command: z.string().default(''),
    maxErrors: z.number().default(0),
});

const PatchScriptsSchema = z.object({
    pre: z.string().default(''),
    post: z.string().default(''),
});

const PatchConfigSchema = z.object({
    minFileChanges: z.number().default(0),
    maxFileChanges: z.number().nullable().default(10),
    linter: LinterConfigSchema.default({}),
    scripts: PatchScriptsSchema.default({}),
    autoApprove: z.boolean().default(false),
});

const WatcherConfigSchema = z.object({
    preferredStrategy: z.enum(['auto', 'replace', 'standard-diff', 'search-replace']).default('auto'),
});

export const ConfigSchema = z.object({
    projectId: z.string(),
    watcher: WatcherConfigSchema.default({}),
    git: GitConfigSchema.default({}),
    patch: PatchConfigSchema.default({}),
});

export type Config = z.infer<typeof ConfigSchema>;
```

## File: src/types/notification.types.ts
```typescript
/**
 * The type of notification to display.
 */
export type NotificationType = 'success' | 'error' | 'info' | 'warning';

/**
 * The data payload for a notification.
 */
export interface NotificationPayload {
    type: NotificationType;
    title: string;
    message: string;
    duration?: number; // in seconds
}
```

## File: src/components/InitializationScreen.tsx
```typescript
import { Box, Text } from 'ink';
import { useState, useEffect } from 'react';
import Spinner from 'ink-spinner';
import type { Task } from '../stores/init.store';
import { useInitializationScreen } from '../hooks/useInitializationScreen';
import { STATE_DIRECTORY_NAME, CONFIG_FILE_NAME_JSON, GITIGNORE_FILE_NAME } from '../constants/fs.constants';
import ScreenLayout from './layout/ScreenLayout';

const TaskItem = ({ task, doneSymbol = '✓' }: { task: Task; doneSymbol?: string }) => {
	const [isJustDone, setIsJustDone] = useState(false);

	useEffect(() => {
		if (task.status === 'done') {
			setIsJustDone(true);
			const timer = setTimeout(() => setIsJustDone(false), 300);
			return () => clearTimeout(timer);
		}
	}, [task.status]);

	let symbol: React.ReactNode;
	let textColor: string | undefined;

	switch (task.status) {
		case 'pending': symbol = '( )'; break;
		case 'active': symbol = <Text color="cyan"><Spinner type="dots" /> </Text>; break;
		case 'done': 
            symbol = <Text color="green">{doneSymbol}</Text>; 
            textColor = isJustDone ? 'green' : undefined;
            break;
	}

	const titleText = (task.status === 'done' && doneSymbol === '[✓]')
		? <Text color="gray">{task.title}</Text>
		: <Text>{task.title}</Text>;

	return (
		<Box flexDirection="column">
			<Text color={textColor} bold={isJustDone}>
				{symbol} {titleText}
			</Text>
			{task.subtext && task.status !== 'done' && (
				<Text italic color="gray">
					{'     └─ '} {task.subtext}
				</Text>
			)}
		</Box>
	);
};

const InitializationScreen = () => {
    const {
        phase,
        analyzeTasks,
        configureTasks,
        interactiveChoice,
        projectId,
        configFound,
        gitignoreFound,
        gitInitialized,
        footerText,
    } = useInitializationScreen();

    const renderAnalyze = () => (
        <Box flexDirection="column">
            <Text bold>PHASE 1: ANALYZE</Text>
            <Box flexDirection="column" marginTop={1} gap={1}>
                {analyzeTasks.map(t => <TaskItem key={t.id} task={t} />)}
            </Box>
        </Box>
    );

    const renderContext = () => (
        <Box flexDirection="column" marginBottom={1}>
            <Text bold>CONTEXT</Text>
            {projectId && <Text>  <Text color="green">✓</Text> Project ID: '{projectId}'</Text>}
            {configFound !== null && <Text>  <Text color="green">✓</Text> Config: {configFound ? `Found ${CONFIG_FILE_NAME_JSON}` : 'Not found'}</Text>}
            {gitignoreFound !== null && <Text>  <Text color="green">✓</Text> Gitignore:  {gitignoreFound ? 'Found at ./' : 'Not found'}</Text>}
            {gitInitialized !== null && <Text>  <Text color="green">✓</Text> Git Repository: {gitInitialized ? 'Initialized' : 'Not found'}</Text>}
            {interactiveChoice && <Text>  <Text color="green">✓</Text> Share {STATE_DIRECTORY_NAME}: {interactiveChoice === 'share' ? 'Yes' : 'No'} (user choice)</Text>}
        </Box>
    );

    const renderConfigure = () => {
        const tasksToShow = interactiveChoice === 'share'
            ? configureTasks.filter(t => t.id !== 'gitignore')
            : configureTasks;
        
        return (
            <Box flexDirection="column">
                {renderContext()}
                <Text bold>PHASE 2: CONFIGURE</Text>
                <Box flexDirection="column" marginTop={1} gap={1}>
                    {tasksToShow.map(t => <TaskItem key={t.id} task={t} doneSymbol='[✓]' />)}
                </Box>
            </Box>
        );
    };

    const renderGitInitPrompt = () => (
        <Box flexDirection="column">
            <Text bold>PHASE 1: ANALYZE</Text>
            <Box flexDirection="column" marginTop={1} gap={1}>
                {analyzeTasks.map(t => <TaskItem key={t.id} task={t} doneSymbol='[✓]' />)}
            </Box>
            <Box flexDirection="column" marginTop={1}>
                <Text><Text color="cyan">&gt;</Text> No git repository found in the current directory. relaycode works best with version control. Initialize a new repository?</Text>
            </Box>
        </Box>
    );

    const renderInteractive = () => (
        <Box flexDirection="column">
            {renderContext()}
            <Text bold>PHASE 2: CONFIGURE</Text>
            <Box flexDirection="column" marginTop={1} gap={1}>
                 {configureTasks.filter(t => t.status === 'done').map(t => <TaskItem key={t.id} task={t} doneSymbol='[✓]' />)}
                <Box flexDirection="column" marginTop={1} paddingLeft={2}>
                    <Text><Text color="cyan">&gt;</Text> The {STATE_DIRECTORY_NAME}/ directory is usually ignored by git.</Text>
                    <Text>  Do you want to share its state with your team by committing it?</Text>
                </Box>
            </Box>
        </Box>
    );

    const renderFinalize = () => {
        const stateText = interactiveChoice === 'share'
            ? <Text><Text color="cyan">{STATE_DIRECTORY_NAME}/</Text> directory initialized. It will be committed to git.</Text>
            : <Text><Text color="cyan">{STATE_DIRECTORY_NAME}/</Text> directory initialized and added to <Text color="cyan">{GITIGNORE_FILE_NAME}</Text>.</Text>;
        const stateSubText = interactiveChoice === 'share'
            ? 'Shared transaction history will be stored here.'
            : 'Local transaction history will be stored here.';

        return (
            <Box flexDirection="column">
                <Text bold color="green">SYSTEM READY</Text>
                <Box flexDirection="column" marginTop={1} paddingLeft={2} gap={1}>
                    <Box flexDirection="column" >
                        <Text><Text color="green">✓</Text> <Text bold>Config:</Text>   <Text color="cyan">{CONFIG_FILE_NAME_JSON}</Text> created.</Text>
                        <Text color="gray" italic>          › Edit this file to tune linters, git integration, etc.</Text>
                    </Box>
                    <Box flexDirection="column">
                        <Text><Text color="green">✓</Text> <Text bold>State:</Text>    {stateText}</Text>
                        <Text color="gray" italic>          › {stateSubText}</Text>
                    </Box>
                    <Box flexDirection="column" >
                        <Text><Text color="green">✓</Text> <Text bold>Prompt:</Text>   System prompt generated at <Text color="cyan">{STATE_DIRECTORY_NAME}/prompts/system-prompt.md</Text>.</Text>
                        <Text color="green" italic>          › Copied to clipboard. Paste into your AI's custom instructions.</Text>
                    </Box>
                </Box>
            </Box>
        );
    };

    const renderAlreadyInitialized = () => {
        return (
            <Box flexDirection="column">
                <Text bold color="green">SYSTEM ALREADY CONFIGURED</Text>
                <Box flexDirection="column" marginTop={1} paddingLeft={2} gap={1}>
                     <Box flexDirection="column" >
                        <Text><Text color="green">✓</Text> <Text bold>Config:</Text>   <Text color="cyan">{CONFIG_FILE_NAME_JSON}</Text> found and validated.</Text>
                        <Text>          <Text color="gray" italic>› Configuration is up to date.</Text></Text>
                     </Box>
                     <Box flexDirection="column" >
                        <Text><Text color="green">✓</Text> <Text bold>State:</Text>    <Text color="cyan">{STATE_DIRECTORY_NAME}/</Text> directory exists and is properly initialized.</Text>
                        <Text>          <Text color="gray" italic>› Local transaction history is ready.</Text></Text>
                     </Box>
                     <Box flexDirection="column" >
                        <Text><Text color="green">✓</Text> <Text bold>Git:</Text>      Repository already initialized.</Text>
                        <Text>          <Text color="gray" italic>› Version control is active.</Text></Text>
                    </Box>
                </Box>
            </Box>
        );
    };

    const renderPhase = () => {
        switch (phase) {
            case 'ANALYZE': return renderAnalyze();
            case 'CONFIGURE': return renderConfigure();
            case 'GIT_INIT_PROMPT': return renderGitInitPrompt();
            case 'INTERACTIVE': return renderInteractive();
            case 'FINALIZE': return renderFinalize();
            case 'ALREADY_INITIALIZED': return renderAlreadyInitialized();
        }
    };
    
    const titleText = (phase === 'FINALIZE' || phase === 'ALREADY_INITIALIZED') ? 'bootstrap complete' : 'bootstrap';
    const headerTitle = titleText.toUpperCase();

    return (
        <ScreenLayout
            title={headerTitle}
            footer={typeof footerText === 'string' ? <Text color="gray">{footerText}</Text> : footerText}
        >
            {renderPhase()}
        </ScreenLayout>
    );
};

export default InitializationScreen;
```

## File: src/constants/review.constants.ts
```typescript
import type { ApplyStep } from '../stores/review.store';
import type { ActionItem } from '../types/actions.types';

/**
 * Constants for the Review screen and process.
 */
export const INITIAL_APPLY_STEPS: ApplyStep[] = [
    { id: 'pre-command', title: 'Running pre-command script...', status: 'pending', substeps: [] },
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
```

## File: src/services/fs.service.ts
```typescript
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
```

## File: src/services/logger.service.ts
```typescript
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
```

## File: src/services/review.service.ts
```typescript
import { useTransactionStore } from '../stores/transaction.store';
import { useNotificationStore } from '../stores/notification.store';
import type { ApplyUpdate, SimulationResult } from '../stores/review.store';
import type { Transaction, FileItem, FileReviewStatus } from '../types/domain.types';
import type { Config } from '../types/config.types';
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

async function* startPatchApplicationProcess(    transaction: Transaction,
    config: Config,
): AsyncGenerator<ApplyUpdate, SimulationResult> {
    const patchGenerator = applyPatch(transaction, config);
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
};
```

## File: src/services/shell.service.ts
```typescript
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
```

## File: src/services/transaction.service.ts
```typescript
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
        operations: operations, // Store the raw operations for the patch service
    };
}


const getAllTransactions = async (): Promise<Transaction[]> => {
    const stateFiles = await PersistenceService.readAllStateFiles();
    const transactions = await Promise.all(stateFiles.map(stateFileToTransaction));
    return transactions;
};

export const TransactionService = {
    getAllTransactions,
    createTransactionFromParsedResponse,
};
```

## File: src/stores/review.store.ts
```typescript
import { create } from 'zustand';
import { useAppStore } from './app.store';
import { useTransactionStore } from './transaction.store';
import { useViewStore } from './view.store';
import { AiService } from '../services/ai.service';
import { useConfigStore } from './config.store';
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

            const { config } = useConfigStore.getState();
            if (!config) {
                // This should not happen if init logic is correct, but as a safeguard:
                // TODO: use notification store to show error
                get().actions.updateApplyStep('pre-command', 'failed', 'Configuration not loaded.');
                return;
            }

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
            const simulationGenerator = ReviewService.startPatchApplicationProcess(transaction, config);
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
```

## File: src/stores/transaction.store.ts
```typescript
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
```

## File: src/types/domain.types.ts
```typescript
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
```

## File: eslint.config.js
```javascript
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
```

## File: index.tsx
```typescript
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
import { useConfigStore } from './src/stores/config.store';

const main = async () => {
    // Initialize stores
    await useConfigStore.getState().actions.initializeConfig();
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
```

## File: package.json
```json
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
    "zod": "^3.23.8",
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
```

## File: relay.config.json
```json
{
  "$schema": "https://relay.noca.pro/schema.json",
  "projectId": "relaycode-new",
  "core": {
    "logLevel": "info",
    "enableNotifications": true,
    "watchConfig": true
  },
  "watcher": {
    "clipboardPollInterval": 2000,
    "preferredStrategy": "auto",
    "enableBulkProcessing": false,
    "bulkSize": 5,
    "bulkTimeout": 30000
  },
  "patch": {
    "approvalMode": "manual",
    "approvalOnErrorCount": 0,
    "linter": "",
    "preCommand": "",
    "postCommand": "",
    "minFileChanges": 0
  },
  "git": {
    "autoGitBranch": false,
    "gitBranchPrefix": "relay/",
    "gitBranchTemplate": "gitCommitMsg"
  }
}
```

## File: tsconfig.json
```json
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
```

## File: src/hooks/useDebugMenu.tsx
```typescript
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
            action: () => ClipboardService.processClipboardContent(),
        },
        {
            title: 'Simulate Pasting Invalid Text',
            action: () => ClipboardService.processClipboardContent(),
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
```

## File: src/services/clipboard.service.ts
```typescript
import { useTransactionStore } from '../stores/transaction.store';
import { useNotificationStore } from '../stores/notification.store';
import { useConfigStore } from '../stores/config.store';
import { useReviewStore } from '../stores/review.store';
import { LoggerService } from './logger.service';
import clipboardy from 'clipboardy';
import { getSystemPrompt } from './prompt.service';
import { parseLLMResponse } from 'relaycode-core';
import { TransactionService } from './transaction.service';
import { getErrorMessage } from '../utils/errors';

const copySystemPrompt = async (projectId?: string | null) => {
    try {
        const { config } = useConfigStore.getState();
        if (!config) throw new Error('Configuration not loaded. Cannot generate system prompt.');

        const id = projectId || config.projectId;
        if (!id) throw new Error('Project ID not available to generate system prompt.');
        const prompt = getSystemPrompt(id, config);
        await clipboardy.write(prompt);
        LoggerService.info('System prompt copied to clipboard.');
        useNotificationStore.getState().actions.show({
            type: 'success',
            title: 'Clipboard Updated',
            message: 'System prompt has been copied to your clipboard.',
            duration: 2,
        });
    } catch (error) {
        LoggerService.error(`Failed to copy system prompt to clipboard: ${getErrorMessage(error)}`);
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Clipboard Error',
            message: 'Could not copy system prompt to clipboard.',
            duration: 3,
        });
    }
};

/**
 * Processes the clipboard content to find and apply a relaycode patch.
 */
const processClipboardContent = async () => {
    LoggerService.info('Manual paste detected. Processing clipboard content...');

    try {
        const clipboardContent = await clipboardy.read();
        const parsedResponse = parseLLMResponse(clipboardContent);

        if (!parsedResponse) {
            LoggerService.debug('No valid patch detected in clipboard content.');
            useNotificationStore.getState().actions.show({
                type: 'info',
                title: 'Clipboard Ignored',
                message: 'Pasted content was not a valid patch.',
                duration: 3,
            });
            return;
        }

        if (parsedResponse.operations.length === 0) {
            LoggerService.warn('Parsed response has no operations to process.');
            useNotificationStore.getState().actions.show({
                type: 'warning',
                title: 'Empty Patch',
                message: 'The patch has no file operations to apply.',
                duration: 3,
            });
            return;
        }

        LoggerService.debug('Valid patch detected in clipboard. Creating transaction.');
        const newTransaction = await TransactionService.createTransactionFromParsedResponse(parsedResponse);

        // Add to store so it exists for the review process
        useTransactionStore.getState().actions.addTransaction(newTransaction);

        // Immediately start the review process
        LoggerService.debug(`Starting apply process for new transaction ${newTransaction.id}`);
        useReviewStore.getState().actions.startProcessing(newTransaction.id);

        useNotificationStore.getState().actions.show({
            type: 'info',
            title: 'Processing Pasted Patch',
            message: `Applying new transaction "${newTransaction.hash}"...`,
            duration: 2,
        });
    } catch (error) {
        LoggerService.error(`Failed to process clipboard content: ${getErrorMessage(error)}`);
        useNotificationStore.getState().actions.show({
            type: 'error',
            title: 'Clipboard Error',
            message: 'Could not process clipboard content.',
            duration: 3,
        });
    }
};

export const ClipboardService = {
    processClipboardContent,
    copySystemPrompt,
};
```

## File: src/services/init.service.ts
```typescript
import { promises as fs } from 'fs';
import path from 'path';
import { useInitStore } from '../stores/init.store';
import { useConfigStore } from '../stores/config.store';
import { INITIAL_ANALYZE_TASKS, INITIAL_CONFIGURE_TASKS } from '../constants/init.constants';
import { CONFIG_FILE_NAME_JSON, STATE_DIRECTORY_NAME, GITIGNORE_FILE_NAME, GITIGNORE_COMMENT, SYSTEM_PROMPT_FILE_NAME } from '../constants/fs.constants';
import { LoggerService } from './logger.service';
import { ConfigService } from './config.service';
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
        const configForPrompt = await ConfigService.loadConfig(CWD);

        if (configForPrompt) {
            const systemPrompt = getSystemPrompt(projectId!, configForPrompt);
            const systemPromptPath = path.join(CWD, STATE_DIRECTORY_NAME, 'prompts', SYSTEM_PROMPT_FILE_NAME);
            await fs.writeFile(systemPromptPath, systemPrompt);
            LoggerService.info(`Generated system prompt at ${systemPromptPath}`);
            actions.updateConfigureTask('prompt', 'done');
        } else {
            LoggerService.error('Failed to load configuration file for prompt generation.');
        }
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
        await useConfigStore.getState().actions.initializeConfig();
    }
};

export const InitService = {
    runInitializationProcess,
    resumeInitializationProcess,
};
```
