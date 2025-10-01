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
                  clipboardPollInterval: 2000,
                  enableBulkProcessing: false,
                  bulkSize: 5,
                  bulkTimeout: 30000,
                },
                git: {
                  autoCommit: false,
                  autoGitBranch: {
                    enabled: false,
                    prefix: 'relay/',
                    pattern: 'relay/{short_prompt}',
                  },
                },
                patch: {
                  minFileChanges: 0,
                  maxFileChanges: 10,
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