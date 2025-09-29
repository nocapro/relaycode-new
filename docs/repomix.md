# Directory Structure
```
docs/
  relaycode-tui/
    initialization-screen.readme.md
relaycode.old/
  src/
    commands/
      git-commit.ts
      init.ts
    core/
      config.ts
      prompt-generator.ts
    utils/
      constants.ts
      fs.ts
      shell.ts
src/
  components/
    layout/
      ScreenLayout.tsx
    InitializationScreen.tsx
  constants/
    fs.constants.ts
    init.constants.ts
  hooks/
    useDebugMenu.tsx
    useInitializationScreen.tsx
  services/
    clipboard.service.ts
    init.service.ts
    logger.service.ts
    prompt.service.ts
    shell.service.ts
  stores/
    init.store.ts
  types/
    config.types.ts
    domain.types.ts
  App.tsx
eslint.config.js
index.tsx
package.json
tsconfig.json
```

# Files

## File: src/constants/fs.constants.ts
````typescript
export const CONFIG_FILE_NAME_JSON = 'relay.config.json';
export const STATE_DIRECTORY_NAME = '.relay';
export const GITIGNORE_FILE_NAME = '.gitignore';
export const GITIGNORE_COMMENT = '# relay state';
export const SYSTEM_PROMPT_FILE_NAME = 'system-prompt.md';
````

## File: src/services/prompt.service.ts
````typescript
import type { Config } from '../types/config.types';

const getDefaultConfig = (): Omit<Config, 'projectId'> => ({
    watcher: {
        preferredStrategy: 'auto',
    },
    patch: {
        minFileChanges: 0,
        maxFileChanges: null,
    },
});

export const getSystemPrompt = (
  projectId: string,
): string => {
  const defaultConfig = getDefaultConfig();
  const preferredStrategy = defaultConfig.watcher.preferredStrategy;
  const patchConfig = defaultConfig.patch;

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
````

## File: src/services/shell.service.ts
````typescript
import { spawn } from 'child_process';
import path from 'path';

export interface ExecutionResult {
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
    const child = spawn(command, {
      cwd: normalizedCwd,
      shell: true,
      stdio: ['ignore', 'pipe', 'pipe'],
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
````

## File: src/types/config.types.ts
````typescript
export interface Config {
    projectId: string;
    watcher: {
        preferredStrategy: 'auto' | 'replace' | 'standard-diff' | 'search-replace';
    };
    patch: {
        minFileChanges: number;
        maxFileChanges: number | null;
    };
}
````

## File: docs/relaycode-tui/initialization-screen.readme.md
````markdown
# INITIALIZATION-SCREEN.README.MD

## Relaycode TUI: The Stateful Initialization Screen

This document specifies the design and behavior of the stateful initialization screen for Relaycode, triggered by the `relay init` command.

### 1. Core Philosophy

The initialization process is the user's first true impression of the Relaycode application. It must be more than a simple script that prints sequential log lines. Our philosophy is to treat it as a **guided bootstrap sequence**.

-   **Application-like Experience:** The screen has a persistent frame, and content updates in-place, creating the feel of a desktop installer rather than a command-line utility.
-   **Transparency and Confidence:** The user sees what the system is analyzing, what it's about to do, and the results of its actions in real-time. This builds trust and demystifies the setup process.
-   **Stateful Context:** Information discovered in early phases (like the Project ID) is persisted on-screen, providing context for later steps.
-   **Interactive & Intelligent:** The process can pause to ask for user input on key decisions, using sensible defaults and providing clear choices.

### 2. UI Layout Components

The screen maintains a consistent single-column layout, divided into three key regions:

1.  **Header:** `▲ relaycode bootstrap` - A static title that changes to `▲ relaycode bootstrap complete` upon success.
2.  **Body:** The primary dynamic content area. It displays the current phase, analysis results, interactive prompts, and the final summary report.
3.  **Footer / Status Bar:** A single line at the bottom that provides context on the current operation or displays the available keyboard actions.

### 3. The State Machine: A Five-Phase Flow

The initialization process is a state machine that progresses through five distinct phases.

---

#### **Phase 1: Analyze**

The sequence begins by scanning the project environment to gather context. The UI shows this as a live checklist.

**State 1.1: Initial Analysis**
```
 ▲ relaycode bootstrap
 ──────────────────────────────────────────────────────────────────────────────
 PHASE 1: ANALYZE

 (●) Scanning project structure...
     └─ Finding package.json
 ( ) Determining Project ID
 ( ) Checking for existing .gitignore

 ──────────────────────────────────────────────────────────────────────────────
 This utility will configure relaycode for your project.
```
-   **Behavior:** The system performs its initial checks. The `(●)` symbol can act as a spinner or simply indicate the current task.
-   **Transition:** Upon completion, the screen seamlessly transitions to Phase 2.

---

#### **Phase 2: Configure**

The results from the analysis are now displayed in a persistent `CONTEXT` panel. The body of the screen updates to show the configuration tasks the system is now performing.

**State 2.1: Configuration in Progress**
```
 ▲ relaycode bootstrap
 ──────────────────────────────────────────────────────────────────────────────
 CONTEXT
   ✓ Project ID: 'relaycode' (from package.json)
   ✓ Gitignore:  Found at ./

 PHASE 2: CONFIGURE

 (●) Creating relay.config.json...
     └─ Writing default configuration with Project ID
 ( ) Initializing .relay state directory
 ( ) Generating system prompt template

 ──────────────────────────────────────────────────────────────────────────────
 Applying configuration based on project analysis...
```
-   **Behavior:** The `CONTEXT` panel shows the outcome of Phase 1. The main list shows the file system modifications as they happen.
-   **Transition:** If Git repository initialization is needed, transitions to Phase 2. Otherwise, may pause for user input (Phase 4) or proceed directly to Phase 5.

---

---

#### **Phase 2: Git Repository Init**

This phase handles Git repository initialization when no `.git` directory is detected. It provides an intelligent prompt to help users set up version control.

**State 2.1: Git Init Prompt**
```
 ▲ relaycode bootstrap
 ──────────────────────────────────────────────────────────────────────────────
 CONTEXT
   ✓ Project ID: 'relaycode' (from package.json)
   ✓ Gitignore:  Found at ./

 PHASE 1: ANALYZE

 [✓] Scanning project structure...
 [✓] Determining Project ID
 [✓] Checking for existing .gitignore
 [✓] Checking git repository
 > No git repository found in the current directory. relaycode works best with version control. Initialize a new repository?

 ──────────────────────────────────────────────────────────────────────────────
 (Enter) Ignore (default)      (I) Initialize repository
```
-   **Behavior:** The system detects the absence of a Git repository and prompts the user to initialize one. The focus shifts to the prompt, indicated by `>`.
-   **Transition:** Resumes the flow to Phase 3 after receiving valid user input (`Enter` to ignore or `I` to initialize).

---

#### **Phase 3: Interactive Choice**

This is a blocking state that halts the automated process to request user input. This makes the tool feel intelligent and respectful of user preferences.

**State 3.1: Awaiting User Input**
```
 ▲ relaycode bootstrap
 ──────────────────────────────────────────────────────────────────────────────
 CONTEXT
   ✓ Project ID: 'relaycode'
   ✓ Gitignore:  Found at ./
   ✓ Git Repository: Initialized

 PHASE 3: CONFIGURE

 [✓] Created relay.config.json
 [✓] Initialized .relay state directory
 > The .relay/ directory is usually ignored by git.
   Do you want to share its state with your team by committing it?

 ──────────────────────────────────────────────────────────────────────────────
 (Enter) No, ignore it (default)      (S) Yes, share it
```
-   **Behavior:** The focus shifts to the prompt, indicated by `>`. The footer transforms into a contextual action bar, clearly showing the default action (`Enter`) and alternative keyboard shortcuts.
-   **Transition:** Resumes the flow to Phase 4 after receiving valid user input (`Enter` or `S`).

---

---

#### **Phase 4: Configure**

This phase handles the actual configuration of relaycode files and directories after all user decisions have been made.

**State 4.1: Configuration in Progress**
```
 ▲ relaycode bootstrap
 ──────────────────────────────────────────────────────────────────────────────
 CONTEXT
   ✓ Project ID: 'relaycode' (from package.json)
   ✓ Gitignore:  Found at ./
   ✓ Git Repository: Initialized
   ✓ Share .relay: No (user choice)

 PHASE 4: CONFIGURE

 (●) Creating relay.config.json...
     └─ Writing default configuration with Project ID
 ( ) Initializing .relay state directory
 ( ) Generating system prompt template

 ──────────────────────────────────────────────────────────────────────────────
 Applying configuration based on project analysis...
```
-   **Behavior:** The `CONTEXT` panel shows all user decisions and analysis results. The main list shows the file system modifications as they happen.
-   **Transition:** Proceeds automatically to Phase 5 upon completion.

---

#### **Phase 5: Finalize & Hand-off**

The final state. The screen transforms into a summary report, providing confirmation of the setup and clear instructions for the user's next steps. The content of this report is *dynamically generated* based on the choices made in previous phases.

**State 5.1: Success Report (Default Choice)**
```
 ▲ relaycode bootstrap complete
 ──────────────────────────────────────────────────────────────────────────────
  SYSTEM READY

  ✓ Config:   relay.config.json created.
              › Edit this file to tune linters, git integration, etc.

  ✓ State:    .relay/ directory initialized and added to .gitignore.
              › Local transaction history will be stored here.

  ✓ Prompt:   System prompt generated at .relay/prompts/system-prompt.md.
              › Copied to clipboard. Paste into your AI's custom instructions.

 ──────────────────────────────────────────────────────────────────────────────
 (W)atch for Patches · (L)View Logs · (Q)uit
```
-   **Behavior:** The header updates to `...complete`. The Body provides a scannable summary. Crucially, the footer now becomes a menu, guiding the user to the next logical actions within the Relaycode ecosystem.
-   **Dynamic Content:** If the user had chosen to *share* the state in Phase 3, the `State` line would dynamically change to: `✓ State: .relay/ directory initialized. It will be committed to git.`

### 4. Debug Menu Integration

The initialization screen includes comprehensive debug capabilities accessible via the application debug menu. These test states allow developers and testers to verify all initialization scenarios without requiring actual file system modifications.

#### **Available Debug States**

-   **Init: Git Not Found Prompt** - Simulates missing Git repository scenario
-   **Init: Analyze Phase** - Tests the initial project analysis workflow
-   **Init: Git Init Prompt** - Tests the Git repository initialization prompt
-   **Init: Interactive Choice** - Tests the .relay directory sharing decision
-   **Init: Finalize Phase** - Tests the completion summary screen
-   **Init: All Phases** - Runs through the complete initialization sequence

#### **Debug Features**

-   **Phase Isolation**: Each debug state allows testing of specific phases independently
-   **State Preservation**: Debug states maintain proper context and user choices
-   **Error Simulation**: Test edge cases like missing files or permissions
-   **Quick Navigation**: Jump to any phase for targeted testing
-   **Performance Testing**: Validate timing and animations

### 5. Handling Pre-existing Conditions

The initialization screen is designed to be idempotent and intelligent about detecting when certain steps have already been completed in previous runs. This ensures a smooth user experience even when relaycode is run multiple times on the same project.

#### **Scenario: Complete Setup Already Exists**

When all initialization steps have been completed in a previous run, the system provides a verification flow rather than repeating the setup:

**State 5.1: Verification Mode**
```
 ▲ relaycode bootstrap complete
 ──────────────────────────────────────────────────────────────────────────────
  SYSTEM ALREADY CONFIGURED

  ✓ Config:   relay.config.json found and validated.
              › Configuration is up to date.

  ✓ State:    .relay/ directory exists and is properly initialized.
              › Local transaction history is ready.

  ✓ Git:      Repository already initialized.
              › Version control is active.

  ✓ Prompt:   System prompt exists at .relay/prompts/system-prompt.md.
              › AI integration is ready.

 ──────────────────────────────────────────────────────────────────────────────
 (W)atch for Patches · (L)View Logs · (Q)uit
```

#### **Scenario: Partial Setup Detected**

The system intelligently detects which steps have been completed and skips unnecessary operations while still verifying existing configurations:

**State 2.1: Partial Configuration Detected**
```
 ▲ relaycode bootstrap
 ──────────────────────────────────────────────────────────────────────────────
 CONTEXT
   ✓ Project ID: 'relaycode' (from package.json)
   ✓ Gitignore:  Found at ./
   ✓ Git Repository: Already initialized
   ✓ Config: relay.config.json exists (verifying...)

 PHASE 2: CONFIGURE

 [✓] Verifying relay.config.json...
     └─ Configuration is valid and up to date
 (●) Checking .relay state directory
 ( ) Validating system prompt template

 ──────────────────────────────────────────────────────────────────────────────
 Updating existing configuration...
```

#### **Scenario: Git Repository Already Exists**

When a Git repository is already present, the system skips the Git initialization prompt and proceeds to the next steps:

**State 2.2: Git Repository Pre-existing**
```
 ▲ relaycode bootstrap
 ──────────────────────────────────────────────────────────────────────────────
 CONTEXT
   ✓ Project ID: 'relaycode' (from package.json)
   ✓ Gitignore:  Found at ./
   ✓ Git Repository: Already exists (active branch: main)

 PHASE 1: ANALYZE

 [✓] Scanning project structure...
 [✓] Determining Project ID
 [✓] Checking for existing .gitignore
 [✓] Checking git repository (found, skipping init)

 ──────────────────────────────────────────────────────────────────────────────
 Git repository detected, continuing with configuration...
```

#### **Scenario: Configuration File with Updates**

When an existing configuration file is found but may need updates, the system provides clear options:

**State 3.1: Configuration Update Prompt**
```
 ▲ relaycode bootstrap
 ──────────────────────────────────────────────────────────────────────────────
 CONTEXT
   ✓ Project ID: 'relaycode' (from package.json)
   ✓ Gitignore:  Found at ./
   ✓ Git Repository: Already initialized

 PHASE 3: CONFIGURE

 [✓] Found existing relay.config.json
 > Existing configuration detected. Your config may need updates.
   Choose how to handle the existing configuration:

 ──────────────────────────────────────────────────────────────────────────────
 (Enter) Keep existing (default)      (U) Update with new defaults      (R) Replace
```

#### **Scenario: Migration from Previous Version**

The system can detect and handle migrations from previous versions of relaycode:

**State 4.1: Migration Mode**
```
 ▲ relaycode bootstrap
 ──────────────────────────────────────────────────────────────────────────────
 CONTEXT
   ✓ Project ID: 'relaycode' (from package.json)
   ✓ Gitignore:  Found at ./
   ✓ Git Repository: Already initialized
   ✓ Legacy Config: Found v1.0 configuration

 PHASE 4: MIGRATE

 (●) Backing up existing configuration...
     └─ Created backup at .relay/backup/config-v1.0.json
 (●) Migrating to v2.0 format...
     └─ Converting configuration structure
 (●) Updating state directory...
     └─ Restructuring .relay/ directory layout

 ──────────────────────────────────────────────────────────────────────────────
 Migrating from v1.0 to v2.0...
```

### 6. State Persistence & Detection

The initialization system maintains state awareness through several mechanisms:

#### **Configuration Detection**
- **File Existence Checks**: Detects existing `relay.config.json`, `.relay/` directory, and other artifacts
- **Content Validation**: Verifies that existing files contain valid, up-to-date configurations
- **Version Detection**: Identifies configuration file versions and determines if updates are needed
- **Integrity Checks**: Ensures existing state is not corrupted and is properly structured

#### **Git Repository Detection**
- **Directory Check**: Looks for `.git/` directory to determine if repository exists
- **Repository Status**: Checks if repository is properly initialized with valid HEAD
- **Remote Detection**: Identifies if repository has remote origins configured
- **Branch Status**: Determines current branch and working tree status

#### **User Preference Memory**
- **Previous Choices**: Remembers user decisions from previous runs (e.g., .relay sharing preference)
- **Default Preservation**: Maintains existing user preferences unless explicitly changed
- **Choice Validation**: Ensures previous choices are still valid in current context
- **Smart Defaults**: Uses previous choices as defaults for new installations

### 7. Edge Cases & Alternate Flows

A robust TUI must gracefully handle pre-existing conditions.

-   **Scenario: Config File Already Exists**
    -   In Phase 1, the analysis will detect `relay.config.json`.
    -   The flow skips creating the file and instead verifies its contents.
    -   The final report will reflect this: `✓ Config: relay.config.json verified.` The header might say `bootstrap verified`.

-   **Scenario: `package.json` Not Found**
    -   In Phase 1, the analysis fails to find `package.json`.
    -   The system falls back to using the current directory name as the Project ID.
    -   The `CONTEXT` panel in Phase 2 will display: `✓ Project ID: 'my-project' (from directory name)`.

### 8. Keyboard Shortcuts & Actions

#### **Global Navigation**
- `Q` - Quit the initialization process at any time
- `Esc` - Cancel current operation or go back (when available)

#### **Phase-Specific Actions**

**Git Init Prompt (Phase 2)**
- `Enter` - Ignore Git initialization (default)
- `I` - Initialize new Git repository

**Interactive Choice (Phase 3)**
- `Enter` - No, ignore .relay directory (default)
- `S` - Yes, share .relay directory by committing it

**Configuration Update Prompt (Phase 3)**
- `Enter` - Keep existing configuration (default)
- `U` - Update with new defaults
- `R` - Replace configuration

**Finalize & Hand-off (Phase 5)**
- `W` - Watch for patches (start monitoring)
- `L` - View logs
- `Q` - Quit application

#### **Navigation Principles**
- **Default Safety**: Enter always provides the safe/default option
- **Context Awareness**: Footer actions change based on current phase
- **Clear Indicators**: Active choices are highlighted with `>` symbol
- **Consistent Layout**: Actions are always displayed in the footer bar

### 9. UI Symbol Legend

| Symbol | Meaning | State |
| :--- | :--- | :--- |
| `▲` | Application Header | Static |
| `( )` | Task Pending | In-Progress |
| `(●)` | Task Active / In-Progress | In-Progress |
| `[✓]` | Task Completed (File Operation) | In-Progress |
| `✓` | Item OK / Verified / Completed | Static / Final |
| `>` | Focused Item / User Prompt | Interactive |
| `›` | Informational Sub-point | Static |
| `─` | Horizontal Separator | Static |

### 10. Implementation Details

#### **Technical Architecture**

The initialization screen is built using React with TypeScript and follows a component-based architecture:

- **State Management**: Zustand store for phase tracking and user choices
- **UI Components**: Reusable React components with consistent styling
- **Service Layer**: Backend logic for file operations and process control
- **Input Handling**: Custom hooks for keyboard navigation and user interactions
- **Debug Integration**: Comprehensive testing capabilities via debug menu

#### **Key Files**

- `src/components/InitializationScreen.tsx` - Main UI component
- `src/stores/init.store.ts` - State management and phase tracking
- `src/hooks/useInitializationScreen.tsx` - Input handling and phase transitions
- `src/services/init.service.ts` - Backend logic and process control
- `src/hooks/useDebugMenu.tsx` - Debug state integration

#### **Design System**

The initialization screen follows a consistent design system with:
- **Color Palette**: Cyan for active elements, green for completed items, yellow for warnings
- **Typography**: Bold headers, italic subtext, clear visual hierarchy
- **Spacing**: Consistent padding and margins throughout all phases
- **Animation**: Smooth transitions between phases with loading indicators
- **Accessibility**: High contrast, keyboard navigation, clear visual feedback

#### **Performance Considerations**

- **Efficient Rendering**: Component memoization to prevent unnecessary re-renders
- **State Optimization**: Minimal state updates with proper cleanup
- **Resource Management**: Proper cleanup of event listeners and timers
- **Memory Usage**: Optimized data structures for task tracking and phase management
````

## File: relaycode.old/src/commands/git-commit.ts
````typescript
import { readAllStateFiles, markTransactionsAsGitCommitted } from '../core/state';
import { logger } from '../utils/logger';
import { executeShellCommand } from '../utils/shell';
import { createConfirmationHandler, type Prompter } from '../utils/prompt';
import { formatTransactionDetails } from '../utils/formatters';
import { normalizeGitCommitMsg } from 'relaycode-core';
import chalk from 'chalk';

export const gitCommitCommand = async (options: { yes?: boolean } = {}, cwd: string = process.cwd(), prompter?: Prompter): Promise<void> => {
    const getConfirmation = createConfirmationHandler(options, prompter);

    logger.info('Looking for new transactions to commit...');

    // 1. Check if it's a git repository
    const gitCheck = await executeShellCommand('git rev-parse --is-inside-work-tree', cwd);
    if (gitCheck.exitCode !== 0) {
        logger.error('This does not appear to be a git repository. Aborting commit.');
        return;
    }

    // 2. Get the timestamp of the last commit
    const lastCommitTimeResult = await executeShellCommand('git log -1 --format=%ct', cwd);
    const lastCommitTimestamp = lastCommitTimeResult.exitCode === 0 ? parseInt(lastCommitTimeResult.stdout, 10) * 1000 : 0;
    
    // 3. Find all transactions newer than the last commit that haven't been git-committed yet
    const allTransactions = await readAllStateFiles(cwd) ?? [];
    const newTransactions = allTransactions
        .filter(tx => {
            // Only include transactions that:
            // 1. Are newer than the last git commit, OR
            // 2. Have never been git-committed (for new repos with no commits)
            const isNewerThanLastCommit = new Date(tx.createdAt).getTime() > lastCommitTimestamp;
            const hasNotBeenGitCommitted = !(tx as any).gitCommittedAt;
            return (isNewerThanLastCommit || lastCommitTimestamp === 0) && hasNotBeenGitCommitted;
        })
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()); // Sort oldest to newest

    if (newTransactions.length === 0) {
        logger.info('No new transactions to commit since the last git commit.');
        return;
    }

    const commitMessages = newTransactions.map(tx => normalizeGitCommitMsg(tx.gitCommitMsg)).filter((msg): msg is string => !!msg);

    if (commitMessages.length === 0) {
        logger.warn('No new transactions with git commit messages found.');
        return;
    }

    // 4. Merge commit messages with proper spacing
    const mergedCommitMessage = commitMessages
        .map(msg => msg.trim()) // Clean up whitespace
        .filter(msg => msg.length > 0) // Remove empty messages
        .join('\n\n');

    logger.log('Found new transactions to commit:');
    newTransactions.forEach(tx => {
        formatTransactionDetails(tx).forEach(line => logger.log(line));
    });

    const commitMessagePreview = mergedCommitMessage.split('\n').map(line => `    ${line}`).join('\n');
    const confirmed = await getConfirmation(`\nDo you want to run 'git add .' and commit with the following message?\n\n${chalk.yellow(commitMessagePreview)}\n\n(y/N)`);

    if (!confirmed) {
        logger.info('Commit operation cancelled.');
        return;
    }

    // 5. Execute git commands
    logger.info(`Running ${chalk.magenta("'git add .'")}...`);
    const addResult = await executeShellCommand('git add .', cwd);
    if (addResult.exitCode !== 0) {
        logger.error(`${chalk.magenta("'git add .'")} failed with exit code ${chalk.red(addResult.exitCode)}.`);
        logger.error(addResult.stderr);
        return;
    }
    logger.success(`${chalk.magenta("'git add .'")} completed successfully.`);

    // Use git commit with multiple -m flags to avoid shell escaping issues
    const commitCmd = `git commit${mergedCommitMessage.split('\n\n').map(msg => ` -m "${msg.replace(/"/g, '\\"')}"`).join('')}`;
    logger.info(`Running commit command...`);
    const commitResult = await executeShellCommand(commitCmd, cwd);

    if (commitResult.exitCode !== 0) {
        logger.error(`${chalk.magenta("'git commit'")} failed with exit code ${chalk.red(commitResult.exitCode)}.`);
        logger.error(commitResult.stderr);
        if (commitResult.stdout) logger.log(commitResult.stdout);
        logger.warn('You may need to resolve commit issues manually.');
        return;
    }
    
    // 6. Mark transactions as git-committed
    const transactionUuids = newTransactions.map(tx => tx.uuid);
    await markTransactionsAsGitCommitted(cwd, transactionUuids);
    
    logger.success('✅ Git commit successful!');
    logger.log(commitResult.stdout);
};
````

## File: relaycode.old/src/commands/init.ts
````typescript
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
````

## File: relaycode.old/src/core/config.ts
````typescript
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
````

## File: relaycode.old/src/core/prompt-generator.ts
````typescript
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
````

## File: relaycode.old/src/utils/constants.ts
````typescript
export const APP_NAME = 'Relaycode';
export const COMMAND_NAME = 'relay';

export const CONFIG_FILE_NAME_JSON = 'relay.config.json';
export const CONFIG_FILE_NAMES = [CONFIG_FILE_NAME_JSON];
export const STATE_DIRECTORY_NAME = '.relay';
export const GITIGNORE_FILE_NAME = '.gitignore';
export const FALLBACKS_DIR = 'fallbacks';
export const WINDOWS_DIR = 'windows';

export const WINDOWS_CLIPBOARD_EXE_NAME = 'clipboard_x86_64.exe';

export const GITIGNORE_COMMENT = '# relay state';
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

## File: src/components/layout/ScreenLayout.tsx
````typescript
import { useState, useEffect } from 'react';
import { Box, Text } from 'ink';
import Separator from '../Separator';
import { useViewStore } from '../../stores/view.store';
import { useDashboardStore } from '../../stores/dashboard.store';
import { DASHBOARD_STATUS } from '../../constants/dashboard.constants';

interface ScreenLayoutProps {
    title: string;
    footer: React.ReactNode;
    children: React.ReactNode;
    contextInfo?: string;
}

const ScreenLayout = ({ title, footer, children, contextInfo }: ScreenLayoutProps) => {
    const headerStatus = useViewStore(s => s.headerStatus);
    const dashboardStatus = useDashboardStore(s => s.status);
    const [visibleStatus, setVisibleStatus] = useState<string | null>(null);

    useEffect(() => {
        if (!headerStatus) return;

        setVisibleStatus(headerStatus.message);

        const timer = setTimeout(() => {
            setVisibleStatus(null);
        }, 2000);

        return () => clearTimeout(timer);
    }, [headerStatus]);

    const isListening = dashboardStatus === DASHBOARD_STATUS.LISTENING;

    return (
        <Box flexDirection="column" flexGrow={1}>
            <Box flexDirection="row">
                <Text bold color="black" backgroundColor="yellow"> ▲ relaycode · {title} </Text>
                <Box flexGrow={1} />
                {contextInfo && <Text color="gray">{contextInfo} </Text>}
                <Text color={isListening ? 'green' : 'yellow'}> {isListening ? '●' : '||'} </Text>
                {visibleStatus && <Text color="yellow" bold> · {visibleStatus}</Text>}
            </Box>
            <Separator />
            <Box flexDirection="column" flexGrow={1} marginY={1}>
                {children}
            </Box>
            <Separator />
            <Box>
                {footer}
            </Box>
        </Box>
    );
};

export default ScreenLayout;
````

## File: src/components/InitializationScreen.tsx
````typescript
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
````

## File: src/constants/init.constants.ts
````typescript
import type { Task } from '../stores/init.store';
import { STATE_DIRECTORY_NAME } from './fs.constants';

/**
 * Constants for the Initialization process.
 */
export const INITIAL_ANALYZE_TASKS: Task[] = [
    { id: 'scan', title: 'Scanning project structure...', subtext: 'Finding package.json', status: 'pending' },
    { id: 'project-id', title: 'Determining Project ID', status: 'pending' },
    { id: 'config', title: 'Checking for relay.config.json', status: 'pending' },
    { id: 'gitignore', title: 'Checking for existing .gitignore', status: 'pending' },
    { id: 'git', title: 'Checking for git repository', status: 'pending' },
];

export const INITIAL_CONFIGURE_TASKS: Task[] = [
    { id: 'config', title: 'Creating relay.config.json', subtext: 'Writing default configuration with Project ID', status: 'pending' },
    { id: 'state-dir', title: 'Initializing .relay state directory', status: 'pending' },
    { id: 'prompt', title: 'Generating system prompt template', status: 'pending' },
    { id: 'gitignore', title: `Updating .gitignore to ignore ${STATE_DIRECTORY_NAME}/`, status: 'pending' },
];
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
                reviewActions.startApplySimulation('2', 'success');
            },
        },
        {
            title: 'Review Processing (Failure)',
            action: () => {
                // Use tx '1' which is the failure case in prepareTransactionForReview
                reviewActions.load('1');
                reviewActions.startApplySimulation('1', 'failure');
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

## File: src/hooks/useInitializationScreen.tsx
````typescript
import { useEffect } from 'react';
import { Text, useApp, useInput } from 'ink';
import { useInitStore } from '../stores/init.store';
import { useAppStore } from '../stores/app.store';
import { InitService } from '../services/init.service';
import { useViewStore } from '../stores/view.store';
import { OVERLAYS } from '../constants/view.constants';

export const useInitializationScreen = () => {
    const phase = useInitStore(s => s.phase);
    const interactiveChoice = useInitStore(s => s.interactiveChoice);
    const gitInitChoice = useInitStore(s => s.gitInitChoice);
    const actions = useInitStore(s => s.actions);
    const showDashboardScreen = useAppStore(s => s.actions.showDashboardScreen);
    const setActiveOverlay = useViewStore(s => s.actions.setActiveOverlay);
    const { exit } = useApp();

    useInput((input, key) => {
        if (phase === 'GIT_INIT_PROMPT') {
            if (key.return) {
                actions.setGitInitChoice('ignore');
            } else if (input.toLowerCase() === 'i') {
                actions.setGitInitChoice('init');
            }
        } else if (phase === 'INTERACTIVE') {
            if (key.return) {
                actions.setInteractiveChoice('ignore');
            } else if (input.toLowerCase() === 's') {
                actions.setInteractiveChoice('share');
            }
        } else if (phase === 'FINALIZE' || phase === 'ALREADY_INITIALIZED') {
            if (input.toLowerCase() === 'w') {
                showDashboardScreen();
            }
            if (input.toLowerCase() === 'l') {
                setActiveOverlay(OVERLAYS.LOG);
            }
            if (input.toLowerCase() === 'q') {
                exit();
            }
        }
    });

    useEffect(() => {
        InitService.runInitializationProcess();
    }, []);

    useEffect(() => {
        if (gitInitChoice !== null) {
            InitService.resumeInitializationProcess();
        }
    }, [gitInitChoice]);

    useEffect(() => {
        if (interactiveChoice !== null) {
            InitService.resumeInitializationProcess();
        }
    }, [interactiveChoice]);

    const {
        analyzeTasks,
        configureTasks,
        projectId,
        configFound,
        gitignoreFound,
        gitInitialized,
    } = useInitStore();

    let footerText;
    switch (phase) {
        case 'ANALYZE': footerText = 'This utility will configure relaycode for your project.'; break;
        case 'CONFIGURE': footerText = 'Applying configuration based on project analysis...'; break;
        case 'GIT_INIT_PROMPT': footerText = <Text>(<Text bold>Enter</Text>) Ignore (default)      (<Text bold>I</Text>) Initialize repository</Text>; break;
        case 'INTERACTIVE': footerText = <Text>(<Text bold>Enter</Text>) No, ignore it (default)      (<Text bold>S</Text>) Yes, share it</Text>; break;
        case 'FINALIZE': footerText = <Text>(<Text bold>W</Text>)atch for Patches · (<Text bold>L</Text>)View Logs · (<Text bold>Q</Text>)uit</Text>; break;
        case 'ALREADY_INITIALIZED': footerText = <Text>(<Text bold>W</Text>)atch for Patches · (<Text bold>L</Text>)View Logs · (<Text bold>Q</Text>)uit</Text>; break;
    }

    return {
        phase,
        analyzeTasks,
        configureTasks,
        interactiveChoice,
        projectId,
        configFound,
        gitignoreFound,
        gitInitialized,
        footerText,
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
        useReviewStore.getState().actions.startApplySimulation(newTransaction.id, 'success');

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
import { executeShellCommand } from './shell.service';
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
    const gitCheck = await executeShellCommand('git rev-parse --is-inside-work-tree', CWD);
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
            const result = await executeShellCommand('git init', CWD);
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
                watcher: { preferredStrategy: 'auto' },
                patch: { minFileChanges: 0, maxFileChanges: null },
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

## File: src/services/logger.service.ts
````typescript
import { useLogStore } from '../stores/log.store';

let simulatorInterval: ReturnType<typeof setInterval> | null = null;

const mockClipboardContents = [
    'feat(dashboard): implement new UI components',
    'const clipboardy = require(\'clipboardy\');',
    'diff --git a/src/App.tsx b/src/App.tsx\nindex 12345..67890 100644\n--- a/src/App.tsx\n+++ b/src/App.tsx\n@@ -1,5 +1,6 @@\n import React from \'react\';',
    'All changes have been applied successfully. You can now commit them.',
    '{\n  "id": "123",\n  "status": "PENDING"\n}',
    'Can you refactor this to use a switch statement?',
];
let currentClipboardIndex = 0;

const startSimulator = () => {
    if (simulatorInterval) return;

    // Initial burst of logs to populate the view
    LoggerService.info('Log simulator started.');
    LoggerService.debug('Initializing clipboard watcher...');
    setTimeout(() => LoggerService.debug('Clipboard watcher active.'), 250);

    simulatorInterval = setInterval(() => {
        const random = Math.random();
        if (random < 0.6) {
            LoggerService.debug('Clipboard watcher polling...');
        } else if (random < 0.8) {
            LoggerService.debug('No clipboard change detected.');
        } else {
            const newContent = mockClipboardContents[currentClipboardIndex]!;
            currentClipboardIndex = (currentClipboardIndex + 1) % mockClipboardContents.length;
            const excerpt = newContent.replace(/\n/g, ' ').substring(0, 50).trim();
            LoggerService.info(`Clipboard content changed. Excerpt: "${excerpt}..."`);
        }
    }, 2000);
};

const stopSimulator = () => {
    if (simulatorInterval) {
        clearInterval(simulatorInterval);
        simulatorInterval = null;
        LoggerService.info('Log simulator stopped.');
    }
};

const debug = (message: string) => useLogStore.getState().actions.addLog('DEBUG', message);
const info = (message: string) => useLogStore.getState().actions.addLog('INFO', message);
const warn = (message: string) => useLogStore.getState().actions.addLog('WARN', message);
const error = (message: string) => useLogStore.getState().actions.addLog('ERROR', message);

export const LoggerService = {
    debug,
    info,
    warn,
    error,
    startSimulator,
    stopSimulator,
};
````

## File: src/stores/init.store.ts
````typescript
import { create } from 'zustand';

// Store Interface
export type TaskStatus = 'pending' | 'active' | 'done';
export type InitPhase = 'ANALYZE' | 'GIT_INIT_PROMPT' | 'CONFIGURE' | 'INTERACTIVE' | 'FINALIZE' | 'ALREADY_INITIALIZED';
export type GitignoreChoice = 'ignore' | 'share';
export type GitInitChoice = 'init' | 'ignore';
export interface Task {
    id: string;
    title: string;
    subtext?: string;
    status: TaskStatus;
}
 
interface InitState {
    phase: InitPhase;
    analyzeTasks: Task[];
    configFound: boolean | null;
    projectId: string | null;
    gitInitialized: boolean | null;
    gitignoreFound: boolean | null;
    configureTasks: Task[];
    interactiveChoice: GitignoreChoice | null;
    gitInitChoice: GitInitChoice | null;

    actions: {
        setPhase: (phase: InitPhase) => void;
        setTasks: (analyzeTasks: Task[], configureTasks: Task[]) => void;
        updateAnalyzeTask: (id: string, status: TaskStatus, subtext?: string) => void;
        setAnalysisResults: (projectId: string, gitignoreFound: boolean, gitInitialized: boolean, configFound: boolean) => void;
        updateConfigureTask: (id: string, status: TaskStatus, subtext?: string) => void;
        setInteractiveChoice: (choice: GitignoreChoice) => void;
        setGitInitChoice: (choice: GitInitChoice) => void;
        setGitInitialized: (initialized: boolean) => void;
        resetInit: () => void;
    };
}

// Create the store
export const useInitStore = create<InitState>((set) => ({
    phase: 'ANALYZE',
    analyzeTasks: [],
    configFound: null,
    projectId: null,
    gitInitialized: null,
    gitignoreFound: null,
    configureTasks: [],
    interactiveChoice: null,
    gitInitChoice: null,

    actions: {
        setPhase: (phase) => set({ phase }),
        setTasks: (analyzeTasks, configureTasks) => set({
            analyzeTasks: JSON.parse(JSON.stringify(analyzeTasks)),
            configureTasks: JSON.parse(JSON.stringify(configureTasks)),
        }),
        updateAnalyzeTask: (id, status, subtext) => set(state => ({
            analyzeTasks: state.analyzeTasks.map(t => t.id === id ? { ...t, status, subtext: subtext ?? t.subtext } : t),
        })),
        setAnalysisResults: (projectId, gitignoreFound, gitInitialized, configFound) => set({ projectId, gitignoreFound, gitInitialized, configFound }),
        updateConfigureTask: (id, status, subtext) => set(state => ({
            configureTasks: state.configureTasks.map(t => t.id === id ? { ...t, status, subtext: subtext ?? t.subtext } : t),
        })),
        setInteractiveChoice: (choice) => set({ interactiveChoice: choice }),
        setGitInitChoice: (choice) => set({ gitInitChoice: choice }),
        setGitInitialized: (initialized) => set({ gitInitialized: initialized }),
        resetInit: () => set({
            phase: 'ANALYZE',
            analyzeTasks: [],
            configFound: null,
            projectId: null,
            gitInitialized: null,
            gitignoreFound: null,
            configureTasks: [],
            interactiveChoice: null,
            gitInitChoice: null,
        }),
    },
}));
````

## File: src/types/domain.types.ts
````typescript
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
    strategy?: 'replace' | 'standard-diff';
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
}
````

## File: src/App.tsx
````typescript
import { Box } from 'ink';
import { useAppStore } from './stores/app.store';
import SplashScreen from './components/SplashScreen';
import InitializationScreen from './components/InitializationScreen';
import DashboardScreen from './components/DashboardScreen';
import ReviewScreen from './components/ReviewScreen';
import SettingsScreen from './components/SettingsScreen';
import AiProcessingScreen from './components/AiProcessingScreen';
import ReviewProcessingScreen from './components/ReviewProcessingScreen';
import GitCommitScreen from './components/GitCommitScreen';
import TransactionDetailScreen from './components/TransactionDetailScreen';
import TransactionHistoryScreen from './components/TransactionHistoryScreen';
import DebugMenu from './components/DebugMenu'; 
import DebugLogScreen from './components/DebugLogScreen';
import GlobalHelpScreen from './components/GlobalHelpScreen';
import CopyScreen from './components/CopyScreen';
import NotificationScreen from './components/NotificationScreen';
import { DimensionsProvider } from './contexts/DimensionsContext';
import { useViewStore } from './stores/view.store';
import { useGlobalHotkeys } from './hooks/useGlobalHotkeys';

const App = () => {
    const currentScreen = useAppStore(state => state.currentScreen);
    const activeOverlay = useViewStore(s => s.activeOverlay);
    const isOverlayOpen = activeOverlay !== 'none';

    // Global hotkeys are active if no modal-like component is open
    const areGlobalHotkeysActive = activeOverlay !== 'copy' && activeOverlay !== 'log' && activeOverlay !== 'notification'; // These overlays have their own input handlers
    useGlobalHotkeys({ isActive: areGlobalHotkeysActive });

    const renderMainScreen = () => {
        if (currentScreen === 'splash') return <SplashScreen />;
        if (currentScreen === 'init') return <InitializationScreen />;
        if (currentScreen === 'dashboard') return <DashboardScreen />;
        if (currentScreen === 'review') return <ReviewScreen />;
        if (currentScreen === 'settings') return <SettingsScreen />;
        if (currentScreen === 'ai-processing') return <AiProcessingScreen />;
        if (currentScreen === 'review-processing') return <ReviewProcessingScreen />;
        if (currentScreen === 'git-commit') return <GitCommitScreen />;
        if (currentScreen === 'transaction-detail') return <TransactionDetailScreen />;
        if (currentScreen === 'transaction-history') return <TransactionHistoryScreen />;
        return null;
    };

    return (
        <DimensionsProvider>
            <Box
                width="100%"
                height="100%"
                flexDirection="column"
                display={isOverlayOpen ? 'none' : 'flex'}
            >
                {renderMainScreen()}
            </Box>
            {activeOverlay === 'help' && <GlobalHelpScreen />}
            {activeOverlay === 'copy' && <CopyScreen />}
            {activeOverlay === 'log' && <DebugLogScreen />}
            {activeOverlay === 'debug' && <DebugMenu />}
            {activeOverlay === 'notification' && <NotificationScreen />}
        </DimensionsProvider>
    );
};

export default App;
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

const main = () => {
    // Initialize stores
    useTransactionStore.getState().actions.loadTransactions();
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
                useReviewStore.getState().actions.startApplySimulation('1', 'failure');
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

main();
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
    "clipboardy": "^4.0.0",
    "ink": "^6.3.1",
    "ink-select-input": "^4.2.2",
    "ink-spinner": "^5.0.0",
    "ink-text-input": "^6.0.0",
    "react": "^19.1.1",
    "zustand": "^4.5.7"
  },
  "devDependencies": {
    "@types/bun": "latest",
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
