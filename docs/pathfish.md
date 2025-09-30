Here is the master plan for refactoring the `relaycode-tui` backend to be production-ready, moving away from all mock implementations.

```yaml
plan:
  uuid: '3a8d1b1f-7b1e-4f5c-8a3d-9c8e2f0a1b4c'
  status: 'todo'
  title: 'Refactor Relaycode TUI Backend to Production-Ready State'
  introduction: |
    This master plan outlines the comprehensive refactoring of the relaycode-tui backend from a UI prototype with simulated logic to a production-ready application. The core objective is to replace all mock implementations with real, robust backend logic for clipboard processing, patch application, file system interaction, and state management, without causing any UI regressions.

    The primary focus will be on the "apply patch from clipboard" workflow. This involves integrating the `relaycode-core` library for parsing, implementing real file and shell operations, and establishing a persistent state using the `konro` database adapter. The logic and patterns from the battle-tested `relaycode.old` CLI application will serve as the blueprint for this transition, adapted to the new service-oriented, functional architecture of the TUI.

    The refactoring is structured into four main parts. We will begin by building a solid foundation with configuration management and a reliable persistence layer. Next, we will implement real clipboard parsing and transaction creation. The third part focuses on the heart of the application: the patch application engine itself. Finally, we will refactor the initialization process to align with the new production-ready services. This phased approach ensures that dependencies are handled correctly and the system remains stable throughout the refactoring process.
  parts:
    - uuid: 'e9f4c1a2-3b8d-4a1e-9f7c-6d5a1b3c4d9e'
      status: 'todo'
      name: 'Part 1: Foundational Services - Configuration & Persistence'
      reason: |
        Before implementing the core application logic, we need a solid foundation. This part establishes a system for loading and accessing project configuration from `relay.config.json` and ensures the persistence layer, which manages transaction history, is robust and correctly implemented. These services are critical dependencies for the patch application engine.
      steps:
        - uuid: 'c1d2e3f4-5b6c-4a7d-8e9f-0a1b2c3d4e5f'
          status: 'todo'
          name: '1. Create Configuration Service and Store'
          reason: |
            The application needs a centralized, non-mock way to access settings from `relay.config.json`. A dedicated service will handle finding and parsing the file, while a Zustand store will provide efficient, app-wide access to the loaded configuration, preventing redundant file reads.
          files:
            - 'src/services/config.service.ts' # New file
            - 'src/stores/config.store.ts'     # New file
            - 'src/types/config.types.ts'
          operations:
            - "Create a new file `src/services/config.service.ts`."
            - "In `config.service.ts`, implement `findConfig()` and `loadConfig()` functions, adapting logic from `relaycode.old/src/core/config.ts` to locate and parse `relay.config.json`."
            - "Implement a function `getDefaultConfig()` that provides fallback values for missing configuration keys, ensuring the application can run with a minimal config file."
            - "Create a new file `src/stores/config.store.ts` for a Zustand store."
            - "The `config.store` will hold the loaded `Config` object and expose an action, `initializeConfig()`, which uses the `ConfigService` to load the configuration into state at application startup."
            - "Update `index.tsx` to call `config.store.actions.initializeConfig()` during the application's bootstrap phase."

        - uuid: 'f5e4d3c2-1b0a-4d7c-8a9b-0c1d2e3f4b5c'
          status: 'todo'
          name: '2. Solidify Persistence Service'
          reason: |
            The current `PersistenceService` is a good port of the old `db.ts`, but it needs to be enhanced with critical state management functions from `relaycode.old/src/core/state.ts` to prevent processing duplicate patches and to correctly handle the transaction lifecycle.
          files:
            - 'src/services/persistence.service.ts'
          operations:
            - "Review the `getDb` function in `persistence.service.ts` to ensure the `konro` adapter path (`path.join(dbDir, 'transactions')`) is correctly handled by all service functions."
            - "Port the `hasBeenProcessed(cwd, uuid)` function from `relaycode.old/src/core/state.ts` into `persistence.service.ts`. This function should query the database to check if a transaction UUID exists with a status of 'committed' or 'undone'."
            - "Ensure the `deletePendingState` function correctly marks a transaction as 'undone' rather than physically deleting it, preserving the history of rolled-back operations, consistent with `relaycode.old`."
            - "Add `readStateFile(cwd, uuid)` from `relaycode.old/src/core/state.ts` to `persistence.service.ts` for fetching a single committed transaction by its UUID."

        - uuid: 'a9b8c7d6-e5f4-4a3b-2c1d-0e9f8a7b6c5d'
          status: 'todo'
          name: '3. Align Transaction Service with Real Data'
          reason: |
            The `TransactionService` is responsible for converting raw data from the persistence layer into the rich `Transaction` objects used by the UI. We need to ensure this mapping is accurate and handles different statuses correctly.
          files:
            - 'src/services/transaction.service.ts'
            - 'src/types/domain.types.ts'
          operations:
            - "In `transaction.service.ts`, review and solidify the `mapKonroStatusToTuiStatus` function. Ensure it correctly maps `konro` statuses ('committed', 'undone') to the TUI's `TransactionStatus` enum values ('APPLIED', 'REJECTED')."
            - "Verify that the `stateFileToTransaction` function correctly populates all fields of the `Transaction` type from the `StateFile` type, especially `message`, `prompt`, `reasoning`, and `operations`."
            - "The placeholder diff generation logic in `stateFileToTransaction` will be kept for now to avoid scope creep, but ensure it produces a clear message indicating that historical diff viewing is not yet implemented for certain strategies."

      context_files:
        compact:
          - 'src/services/config.service.ts'
          - 'src/stores/config.store.ts'
          - 'src/services/persistence.service.ts'
          - 'src/services/transaction.service.ts'
        medium:
          - 'src/services/config.service.ts'
          - 'src/stores/config.store.ts'
          - 'src/services/persistence.service.ts'
          - 'src/services/transaction.service.ts'
          - 'relaycode.old/src/core/config.ts'
          - 'relaycode.old/src/core/state.ts'
          - 'relaycode.old/src/core/db.ts'
          - 'src/types/config.types.ts'
          - 'src/types/domain.types.ts'
        extended:
          - 'src/services/config.service.ts'
          - 'src/stores/config.store.ts'
          - 'src/services/persistence.service.ts'
          - 'src/services/transaction.service.ts'
          - 'relaycode.old/src/core/config.ts'
          - 'relaycode.old/src/core/state.ts'
          - 'relaycode.old/src/core/db.ts'
          - 'src/types/config.types.ts'
          - 'src/types/domain.types.ts'
          - 'index.tsx'

    - uuid: 'b2c1d0e9-f8a7-4b6c-5d4e-3f2a1b0c9d8e'
      status: 'todo'
      name: 'Part 2: Real Clipboard Processing and Transaction Creation'
      reason: |
        This part replaces the entire mock clipboard workflow. It's the primary user entry point for applying patches and must be connected to the real world. We will use `relaycode-core` for parsing and establish a standard process for converting a parsed LLM response into a new transaction object ready for processing.
      steps:
        - uuid: 'd9e8f7a6-b5c4-4a3b-2c1d-0e9f8a7b6c5d'
          status: 'todo'
          name: '1. Overhaul Clipboard Service for Real Parsing'
          reason: |
            The `ClipboardService` is currently a complete simulation. It needs to be refactored to read from the actual system clipboard and use the `parseLLMResponse` function from the `relaycode-core` library to validate and interpret the content.
          files:
            - 'src/services/clipboard.service.ts'
            - 'src/stores/notification.store.ts'
            - 'src/services/logger.service.ts'
          operations:
            - "In `clipboard.service.ts`, remove all mock data, including `MOCK_VALID_PATCH`, `MOCK_INVALID_TEXT`, and the `forceValidPatch` parameter from `processClipboardContent`."
            - "Modify `processClipboardContent` to use `clipboardy.read()` to get the actual content from the system clipboard."
            - "Import `parseLLMResponse` from `relaycode-core` and call it with the clipboard content."
            - "If `parseLLMResponse` returns `null`, use `NotificationStore` to show an info notification (e.g., 'Clipboard content is not a valid patch.') and log it. The function should then terminate."
            - "If `parseLLMResponse` returns a valid `ParsedLLMResponse` object, pass this object to a new transaction creation function (defined in the next step)."

        - uuid: 'c8d7e6f5-a4b3-4a2b-1c0d-9e8f7a6b5c4d'
          status: 'todo'
          name: '2. Implement `createTransactionFromParsedResponse`'
          reason: |
            A structured, reliable method is needed to convert the output of `parseLLMResponse` into the TUI's internal `Transaction` data model. This function will act as a crucial adapter between the core parsing logic and the UI's state management.
          files:
            - 'src/services/transaction.service.ts'
            - 'src/services/fs.service.ts'
            - 'src/types/domain.types.ts'
          operations:
            - "In `transaction.service.ts`, create a new exported function `createTransactionFromParsedResponse(parsedResponse: ParsedLLMResponse): Promise<Transaction>`."
            - "This function will be responsible for creating the `FileItem[]` array. To do this, it must first get a list of all affected file paths from `parsedResponse.operations`."
            - "Use `FileSystemService.createSnapshot` to read the original content of all affected files *before* any changes are made."
            - "Use `applyOperationsCore` from `relaycode-core` in-memory to calculate the new file states."
            - "Iterate through the operations and use `calculateLineChangesCore` to get the added/removed line counts for each file."
            - "Construct a `FileItem` for each operation, populating `path`, `linesAdded`, `linesRemoved`, `type`, and `strategy`."
            - "Map the fields from `parsedResponse.control` (like `uuid`, `gitCommitMsg`) and `reasoning` to the corresponding fields in the `Transaction` object. The transaction status must be initialized to 'PENDING'."
            - "Return the fully constructed `Transaction` object."

        - uuid: 'b7c6d5e4-9a3b-4a1b-0c9d-8e7f6a5b4c3d'
          status: 'todo'
          name: '3. Connect Clipboard Service to Application Flow'
          reason: |
            Once a valid patch is parsed and a transaction object is created, the `ClipboardService` needs to hand off control to the rest of the application to begin the processing and display the correct UI screen.
          files:
            - 'src/services/clipboard.service.ts'
            - 'src/stores/transaction.store.ts'
            - 'src/stores/review.store.ts'
          operations:
            - "In `clipboard.service.ts`, modify `processClipboardContent`."
            - "After `parseLLMResponse` succeeds, call the new `TransactionService.createTransactionFromParsedResponse`."
            - "With the returned `Transaction` object, first call `transactionStore.actions.addTransaction()` to add it to the global state."
            - "Immediately after, call `reviewStore.actions.startProcessing(newTransaction.id)`. This will trigger the `ReviewProcessingScreen` and start the real patch application process, achieving the desired UX flow."

      context_files:
        compact:
          - 'src/services/clipboard.service.ts'
          - 'src/services/transaction.service.ts'
          - 'src/stores/review.store.ts'
        medium:
          - 'src/services/clipboard.service.ts'
          - 'src/services/transaction.service.ts'
          - 'src/stores/review.store.ts'
          - 'src/stores/transaction.store.ts'
          - 'src/stores/notification.store.ts'
          - 'src/types/domain.types.ts'
        extended:
          - 'src/services/clipboard.service.ts'
          - 'src/services/transaction.service.ts'
          - 'src/stores/review.store.ts'
          - 'src/stores/transaction.store.ts'
          - 'src/stores/notification.store.ts'
          - 'src/types/domain.types.ts'
          - 'relaycode-core' # (Conceptually, the LLM will need context of this package's exports)
          - 'package.json'

    - uuid: 'a3b2c1d0-e9f8-4a7b-6c5d-4e3f2a1b0c9d'
      status: 'todo'
      name: 'Part 3: Production-Ready Patch Application Engine'
      reason: |
        This is the core of the refactoring, where the simulated `PatchService.applyPatch` generator is replaced with a robust engine that performs real file system operations, executes configured scripts, and manages the transaction's lifecycle with proper state persistence and rollback capabilities.
      steps:
        - uuid: 'e6f5d4c3-b2a1-4a0b-9c8d-7e6f5d4c3b2a'
          status: 'todo'
          name: '1. Integrate Configuration into Patch Service'
          reason: |
            The patch application process must be configurable. The service needs to read from the newly created config store to determine which scripts to run (linter, pre/post commands) and what the validation thresholds are.
          files:
            - 'src/services/patch.service.ts'
            - 'src/stores/config.store.ts'
            - 'src/services/persistence.service.ts'
          operations:
            - "Modify the `applyPatch` function signature in `patch.service.ts` to accept the loaded `Config` object as an argument."
            - "In `review.store.ts`, when calling `ReviewService.startPatchApplicationProcess`, retrieve the config from the `configStore` and pass it down the call chain to `applyPatch`."
            - "Inside `applyPatch`, before any operations, check for `projectId` mismatch between the config and the parsed response. If they don't match, log a warning and abort."
            - "Call `PersistenceService.hasBeenProcessed(uuid)` to check for duplicate transactions. If already processed, log and abort."

        - uuid: 'd5e4c3b2-a1b0-4a9b-8c7d-6e5f4d3c2b1a'
          status: 'todo'
          name: '2. Implement Real Script Execution'
          reason: |
            The placeholders for pre/post commands and the linter need to be replaced with actual shell command execution. This makes the tool extensible and allows it to integrate into users' existing development workflows.
          files:
            - 'src/services/patch.service.ts'
            - 'src/services/shell.service.ts'
            - 'src/constants/review.constants.ts'
          operations:
            - "In `applyPatch`, identify the `pre-command` step. Read `config.patch.scripts.pre`. If the command exists, execute it using `ShellService.executeShellCommand`."
            - "If the pre-command fails (non-zero exit code), throw an error to trigger the rollback mechanism. Do not proceed."
            - "Identify the `post-command` step. Read `config.patch.scripts.post`. Execute it using `ShellService.executeShellCommand`. If it fails, throw an error to trigger a rollback."
            - "Identify the `linter` step. Read `config.patch.linter.command`. Execute it using `ShellService.getErrorCount`. The result (number of errors) should be stored in the `scriptResults` array."
            - "Update `INITIAL_APPLY_STEPS` in `review.constants.ts` to include a `pre-command` step at the beginning."

        - uuid: 'c4d3b2a1-b0c9-4a8b-7c6d-5e4f3d2c1b0a'
          status: 'todo'
          name: '3. Implement Atomic State and Filesystem Management'
          reason: |
            Patch application must be an atomic operation. Either it succeeds completely, or it fails and leaves the filesystem and state database exactly as they were before it started. This requires careful use of the persistence and file system services.
          files:
            - 'src/services/patch.service.ts'
            - 'src/services/persistence.service.ts'
            - 'src/services/fs.service.ts'
          operations:
            - "In `applyPatch`, immediately after taking the initial file snapshot, construct a `StateFile` object (the `relaycode-core` type)."
            - "Call `PersistenceService.writePendingState(stateFile)` to record that a transaction is in progress."
            - "Wrap the core logic (applying filesystem changes, running scripts) in a `try...catch` block."
            - "If the `try` block completes successfully, call `PersistenceService.commitState(uuid)` at the very end to finalize the transaction."
            - "In the `catch` block (which catches user cancellations, script failures, etc.), implement the rollback logic: "
            - "  1. Call `FileSystemService.restoreSnapshot(snapshot)` to revert all file changes."
            - "  2. Call `PersistenceService.deletePendingState(uuid)` to mark the transaction as 'undone'."

      context_files:
        compact:
          - 'src/services/patch.service.ts'
          - 'src/services/persistence.service.ts'
          - 'src/services/shell.service.ts'
          - 'src/services/fs.service.ts'
        medium:
          - 'src/services/patch.service.ts'
          - 'src/services/persistence.service.ts'
          - 'src/services/shell.service.ts'
          - 'src/services/fs.service.ts'
          - 'src/stores/review.store.ts'
          - 'src/stores/config.store.ts'
          - 'relaycode.old/src/core/transaction.ts'
        extended:
          - 'src/services/patch.service.ts'
          - 'src/services/persistence.service.ts'
          - 'src/services/shell.service.ts'
          - 'src/services/fs.service.ts'
          - 'src/stores/review.store.ts'
          - 'src/stores/config.store.ts'
          - 'relaycode.old/src/core/transaction.ts'
          - 'relaycode.old/src/utils/fs.ts'
          - 'relaycode.old/src/utils/shell.ts'

    - uuid: '9a8b7c6d-5e4f-4d3c-2b1a-0b9c8d7e6f5d'
      status: 'todo'
      name: 'Part 4: Align Initialization with Production Services'
      reason: |
        The `init` command is the user's first experience. It must be updated to generate configuration files that are compatible with the new, production-ready services and use the definitive `PromptService` for generating system prompts.
      steps:
        - uuid: 'f8a7b6c5-d4e3-4c2b-1a0b-9c8d7e6f5d4c'
          status: 'todo'
          name: '1. Refactor Prompt Service'
          reason: |
            The system prompt is crucial for interacting with the LLM. Its generation should not rely on hardcoded defaults but should reflect the actual project configuration. A centralized service ensures consistency.
          files:
            - 'src/services/prompt.service.ts'
            - 'src/types/config.types.ts'
          operations:
            - "Modify `getSystemPrompt` in `prompt.service.ts`. Instead of using an internal `getDefaultConfig`, change its signature to `getSystemPrompt(projectId: string, config: Config): string`."
            - "Update the logic inside `getSystemPrompt` to use the passed-in `config` object to determine the `preferredStrategy` and file change limits, making the generated prompt accurate for the current project."
            - "Remove the now-redundant `getDefaultConfig` from `prompt.service.ts`."

        - uuid: 'e7f6d5c4-b3a2-4b1a-0b9c-8d7e6f5d4c3b'
          status: 'todo'
          name: '2. Update Init Service Logic'
          reason: |
            The `init` service creates the initial `relay.config.json`. This file must conform to the structure defined in `src/types/config.types.ts` so it can be correctly parsed by the new `ConfigService`.
          files:
            - 'src/services/init.service.ts'
            - 'src/services/prompt.service.ts'
            - 'src/services/clipboard.service.ts'
            - 'src/stores/config.store.ts'
          operations:
            - "In `init.service.ts`, inside `resumeInitializationProcess`, locate the `defaultConfig` object that is written to `relay.config.json`."
            - "Update this object's structure to match the `Config` interface in `src/types/config.types.ts`. Specifically, change `linter` to be an object `{ command: '', maxErrors: 0 }` and nest `pre` and `post` commands under a `scripts` object."
            - "Modify the call to `getSystemPrompt`. It should now pass the `defaultConfig` object created in the previous step to `PromptService.getSystemPrompt`."
            - "Update `ClipboardService.copySystemPrompt` to get the current config from `config.store` and pass it to `PromptService.getSystemPrompt`, ensuring that copying the prompt at any time reflects the current configuration."
            - "At the end of a successful `init` run, call `config.store.actions.initializeConfig()` to load the newly created config into the application state immediately."

      context_files:
        compact:
          - 'src/services/init.service.ts'
          - 'src/services/prompt.service.ts'
          - 'src/services/clipboard.service.ts'
        medium:
          - 'src/services/init.service.ts'
          - 'src/services/prompt.service.ts'
          - 'src/services/clipboard.service.ts'
          - 'src/types/config.types.ts'
          - 'src/stores/config.store.ts'
          - 'relaycode.old/src/commands/init.ts'
        extended:
          - 'src/services/init.service.ts'
          - 'src/services/prompt.service.ts'
          - 'src/services/clipboard.service.ts'
          - 'src/types/config.types.ts'
          - 'src/stores/config.store.ts'
          - 'relaycode.old/src/commands/init.ts'
          - 'relaycode.old/src/core/prompt-generator.ts'
          - 'src/components/InitializationScreen.tsx'

  conclusion: |
    Upon successful completion of this master plan, the `relaycode-tui` application will have evolved from a UI prototype into a functional and robust tool. The backend will be entirely driven by real logic, eliminating all simulations and mock data. The core patch application workflow will be atomic, configurable, and persistent, providing a reliable user experience.

    The integration with `relaycode-core` for parsing, combined with proven logic adapted from the original CLI, ensures that the TUI is not just a visual wrapper but a powerful, production-ready development assistant. This refactoring lays a solid foundation for future features, such as watching for file changes, advanced git integration, and a more interactive AI repair loop, all built upon a stable and predictable backend architecture.
  context_files:
    compact:
      - 'src/services/patch.service.ts'
      - 'src/services/clipboard.service.ts'
      - 'src/services/persistence.service.ts'
      - 'src/services/config.service.ts'
      - 'src/stores/review.store.ts'
    medium:
      - 'src/services/patch.service.ts'
      - 'src/services/clipboard.service.ts'
      - 'src/services/persistence.service.ts'
      - 'src/services/config.service.ts'
      - 'src/stores/review.store.ts'
      - 'relaycode.old/src/core/transaction.ts'
      - 'relaycode.old/src/commands/watch.ts'
    extended:
      - 'src/services/patch.service.ts'
      - 'src/services/clipboard.service.ts'
      - 'src/services/persistence.service.ts'
      - 'src/services/config.service.ts'
      - 'src/stores/review.store.ts'
      - 'relaycode.old/src/core/transaction.ts'
      - 'relaycode.old/src/commands/watch.ts'
      - 'relaycode.old/src/core/config.ts'
      - 'relaycode.old/src/core/state.ts'
      - 'src/types/domain.types.ts'
      - 'src/types/config.types.ts'

```
