```yaml
plan:
  uuid: '9b8a1c7d-3f0e-4b6a-8d1e-5a7c8b2f0a9b'
  status: 'todo'
  title: 'Refactor TUI Backend to be Production-Ready'
  introduction: |
    This plan outlines the comprehensive refactoring of the relaycode-tui backend, transitioning it from a mocked simulation to a production-grade application. The core objective is to replace all simulated logic with real implementations for file system operations, state persistence, and external script execution, ensuring no UI regressions in the process.

    We will draw inspiration and proven logic from the `relaycode.old` codebase, adapting its functional, non-OOP patterns to the TUI's more advanced, non-atomic transaction model. The TUI's granular review capabilities—allowing for individual file approval, rejection, and repair—necessitate a more sophisticated backend than the old CLI's atomic rollback system. This refactor will introduce a robust service layer to handle these complexities.

    The strategy involves a bottom-up approach. We will first establish foundational services for filesystem, shell, and configuration. Upon this, we'll build a `PersistenceService` using KonroDB for state management and a `PatchService` to orchestrate the entire patch application lifecycle. State stores will be rewired to use these new services, making the transition transparent to the UI components. The final result will be a stable, real-world application ready for users.
  parts:
    - uuid: 'a1b2c3d4-e5f6-7890-1234-567890abcdef'
      status: 'todo'
      name: 'Part 1: Foundational Service Layer Implementation'
      reason: |
        To build a production-ready application, we must first replace the core simulated interactions with the operating system. This part establishes a solid foundation of services for filesystem, shell execution, configuration management, and data persistence, adapting proven logic from `relaycode.old`.
      steps:
        - uuid: '1c0d8f5e-9e8d-4f7b-9c7a-6b5e4d3c2b1a'
          status: 'todo'
          name: '1. Refactor PersistenceService with Production Logic'
          reason: |
            The existing `PersistenceService` is a stub. This step will replace its contents with the production-ready KonroDB setup from `relaycode.old/src/core/db.ts` and state management logic from `relaycode.old/src/core/state.ts` to handle reading and writing transaction data to the `.relay` directory.
          files:
            - 'src/services/persistence.service.ts'
          operations:
            - "In `persistence.service.ts`, gut the existing content and replace it with a consolidated version of `relaycode.old/src/core/db.ts` (for KonroDB schema, setup, and type conversions) and `relaycode.old/src/core/state.ts` (for state management functions like `writePendingState`, `commitState`, `deletePendingState`, `hasBeenProcessed`, `readAllStateFiles`)."
            - "Ensure all exported functions are part of the `PersistenceService` object."
            - "Integrate `LoggerService` for logging warnings and errors, replacing direct `console` or `logger` calls from the old codebase."
            - "Ensure all functions that interact with the filesystem accept an optional `cwd` parameter."
        - uuid: '2d1e9f6f-8d7c-4e6a-8b6b-5c4d3e2b1a0b'
          status: 'todo'
          name: '2. Refactor and Solidify Core Services'
          reason: |
            The existing `fs.service.ts`, `shell.service.ts`, and `config.service.ts` are stubs or partial implementations. They need to be aligned with the robust implementations from `relaycode.old` to handle real-world scenarios correctly.
          files:
            - 'src/services/fs.service.ts'
            - 'src/services/shell.service.ts'
            - 'src/services/config.service.ts'
            - 'src/stores/config.store.ts'
          operations:
            - "In `fs.service.ts`, ensure the implementations of `readFileContent`, `writeFileContent`, `deleteFile`, `renameFile`, etc., are robust and mirror the logic in `relaycode.old/src/utils/fs.ts`."
            - "In `fs.service.ts`, add `applyFileSystemChanges` to handle the physical application of operations (writes, deletes, renames), centralizing logic from `relaycode.old/src/core/transaction.ts`."
            - "In `shell.service.ts`, verify the implementation of `executeShellCommand` and `getErrorCount` against `relaycode.old/src/utils/shell.ts`."
            - "In `config.service.ts`, add a `getDefaultConfig` function, adapted from `relaycode.old/src/core/config.ts`, to provide a fallback configuration."
            - "In `config.store.ts`, update `initializeConfig` to handle the case where a config file is not found, potentially by using `getDefaultConfig` or setting a null state gracefully."
        - uuid: '3e2f0a7a-7c6b-4d5b-7a5a-4b3d2e1a0b9c'
          status: 'todo'
          name: '3. Refactor TransactionService for Real Data Transformation'
          reason: |
            The current `TransactionService` is a placeholder. This step will implement the real logic for adapting the persisted `StateFile` format to the TUI's `Transaction` domain type, and for creating new transactions from parsed LLM responses.
          files:
            - 'src/services/transaction.service.ts'
          operations:
            - "In `transaction.service.ts`, refactor the `stateFileToTransaction` function to correctly convert a `StateFile` from `PersistenceService` into a `Transaction` object. This involves using `relaycode-core`'s `applyOperationsCore` and `calculateLineChanges` to compute diffs, stats, and file items in memory."
            - "Refactor `createTransactionFromParsedResponse` to take a `ParsedLLMResponse` and generate a complete `Transaction` object. This includes creating a file snapshot using `FileSystemService` and calculating stats."
            - "Ensure `getAllTransactions` correctly uses `PersistenceService.readAllStateFiles` and maps the results using `stateFileToTransaction`."
      context_files:
        compact:
          - 'src/services/persistence.service.ts'
          - 'src/services/transaction.service.ts'
          - 'src/services/fs.service.ts'
          - 'src/services/shell.service.ts'
          - 'src/services/config.service.ts'
        medium:
          - 'src/services/persistence.service.ts'
          - 'src/services/transaction.service.ts'
          - 'src/services/fs.service.ts'
          - 'src/services/shell.service.ts'
          - 'src/services/config.service.ts'
          - 'src/stores/config.store.ts'
          - 'relaycode.old/src/core/db.ts'
          - 'relaycode.old/src/core/state.ts'
          - 'relaycode.old/src/core/transaction.ts'
        extended:
          - 'src/services/persistence.service.ts'
          - 'src/services/transaction.service.ts'
          - 'src/services/fs.service.ts'
          - 'src/services/shell.service.ts'
          - 'src/services/config.service.ts'
          - 'src/stores/config.store.ts'
          - 'src/types/domain.types.ts'
          - 'relaycode.old/src/core/db.ts'
          - 'relaycode.old/src/core/state.ts'
          - 'relaycode.old/src/core/transaction.ts'
          - 'relaycode.old/src/utils/fs.ts'
          - 'relaycode.old/src/utils/shell.ts'
    - uuid: 'b4c5d6e7-f890-1234-5678-90abcdef1234'
      status: 'todo'
      name: 'Part 2: Implement Real Patch Application Logic'
      reason: |
        The core of the refactor is replacing the simulated patch application process. This part introduces a `PatchService` that orchestrates the real, multi-step process of applying a patch to the filesystem, providing real-time feedback to the UI. It also rewires the stores to use this service.
      steps:
        - uuid: '4f3a1b8b-6b5a-4c4b-6a4a-3b2d1e0b9c8d'
          status: 'todo'
          name: '1. Refactor PatchService with Real Implementation'
          reason: |
            The existing `PatchService` is a placeholder. It needs to be replaced with the main `applyPatch` async generator, which handles the entire lifecycle of applying a transaction, including running scripts, snapshotting, filesystem changes, and rolling back on failure.
          files:
            - 'src/services/patch.service.ts'
          operations:
            - "In `patch.service.ts`, refactor the `applyPatch` async generator. This function's structure will mirror the logic in `relaycode.old/src/core/transaction.ts`'s `_processPatch` function."
            - "Use `PersistenceService` to check if a transaction `uuid` has been processed."
            - "Use `ShellService` to run `pre` and `post` command scripts from the config."
            - "Use `FileSystemService` to `createSnapshot`, and `PersistenceService` to `writePendingState`."
            - "Use `relaycode-core/applyOperationsCore` for in-memory calculations, then `FileSystemService.applyFileSystemChanges` to write to disk."
            - "Use `ShellService` to run the linter and get an error count."
            - "On any failure, orchestrate a rollback: use `FileSystemService.restoreSnapshot` and `PersistenceService.deletePendingState` (which marks as 'undone')."
            - "`yield` `ApplyUpdate` objects at each stage to inform the UI of progress (e.g., `{ type: 'UPDATE_STEP', ... }`)."
            - "`return` a `SimulationResult` object containing the final status, file review states, and any script results."
        - uuid: '5a4b2c9c-5a4b-4b3b-5a3a-2b1d0e9c8d7e'
          status: 'todo'
          name: '2. Rewire Stores to Use Real Services'
          reason: |
            The `TransactionStore` and `ReviewStore` currently rely on mock data and services. They must be updated to use the new `TransactionService` and `PatchService` to reflect real application state.
          files:
            - 'src/stores/transaction.store.ts'
            - 'src/stores/review.store.ts'
          operations:
            - "In `transaction.store.ts`, replace the call to the mock service in `loadTransactions` with `TransactionService.getAllTransactions`."
            - "In `review.store.ts`, completely refactor the `startProcessing` action."
            - "Inside `startProcessing`, call the now-real `PatchService.applyPatch` generator."
            - "Iterate through the generator, processing the `yield`ed `ApplyUpdate` objects to update the store's `applySteps` state in real-time."
            - "When the generator is `done`, take its return value (`SimulationResult`) and use it to set the final `patchStatus`, `fileReviewStates`, and update the transaction with `scriptResults`."
            - "Update the `approve` action in `review.store.ts` to call `PersistenceService.commitState`."
      context_files:
        compact:
          - 'src/services/patch.service.ts'
          - 'src/stores/review.store.ts'
          - 'src/stores/transaction.store.ts'
          - 'src/services/transaction.service.ts'
          - 'src/services/persistence.service.ts'
        medium:
          - 'src/services/patch.service.ts'
          - 'src/stores/review.store.ts'
          - 'src/stores/transaction.store.ts'
          - 'src/services/transaction.service.ts'
          - 'src/services/persistence.service.ts'
          - 'src/services/fs.service.ts'
          - 'src/services/shell.service.ts'
          - 'relaycode.old/src/core/transaction.ts'
        extended:
          - 'src/services/patch.service.ts'
          - 'src/stores/review.store.ts'
          - 'src/stores/transaction.store.ts'
          - 'src/services/transaction.service.ts'
          - 'src/services/persistence.service.ts'
          - 'src/services/fs.service.ts'
          - 'src/services/shell.service.ts'
          - 'relaycode.old/src/core/transaction.ts'
          - 'src/types/domain.types.ts'
          - 'src/types/config.types.ts'
    - uuid: 'c7d8e9f0-a1b2-3456-7890-bcdef1234567'
      status: 'todo'
      name: 'Part 3: Final Integration and Cleanup'
      reason: |
        With the core backend logic in place, this part focuses on integrating the remaining services, removing all traces of mock data, and ensuring the application starts and runs correctly with the new, real backend.
      steps:
        - uuid: '6b5c3d0d-4b3a-4a2b-4a2a-1a0e9c8d7e6f'
          status: 'todo'
          name: '1. Refactor Clipboard and Review Services'
          reason: |
            These services contain the last pieces of simulation logic. They need to be updated to use the new transaction creation and patch application flows.
          files:
            - 'src/services/clipboard.service.ts'
            - 'src/services/review.service.ts'
            - 'src/services/copy.service.ts'
          operations:
            - "In `clipboard.service.ts`, update `processClipboardContent` to use `TransactionService.createTransactionFromParsedResponse` to build a new transaction."
            - "After creating the transaction, it should be added to `TransactionStore` and then kick off the real application flow by calling `useReviewStore.getState().actions.startProcessing(newTransaction.id)`."
            - "In `review.service.ts`, remove the mock `startPatchApplicationProcess` generator and other simulation helpers like `runBulkReapply`. Its real logic is now in `PatchService` and `review.store.ts`."
            - "Update `performHandoff` in `review.service.ts` to use `PersistenceService` to update the transaction status."
            - "In `copy.service.ts`, replace any mocked `getData` functions (e.g., for YAML output) with calls to `PersistenceService` to fetch the real `StateFile`."
        - uuid: '7c6d4e1e-3a2b-491a-3919-09f8e7d6c5b4'
          status: 'todo'
          name: '2. Remove Mock Data and Update Entrypoint'
          reason: |
            To complete the transition, all mock data files must be deleted, and the application's entry point (`index.tsx`) must be updated to reflect the new, real data flows, especially for debug flags.
          files:
            - 'src/data/mocks.ts'
            - 'index.tsx'
          operations:
            - "Delete the file `src/data/mocks.ts`."
            - "Update `index.tsx` to remove any imports from `mocks.ts`."
            - "Review and update the `debug-screen` commands. For example, `'ReviewScreen'` can no longer just load mock data; it will need to start with a real transaction from disk or trigger the processing flow to arrive at that state."
      context_files:
        compact:
          - 'src/services/clipboard.service.ts'
          - 'src/services/review.service.ts'
          - 'src/services/copy.service.ts'
          - 'index.tsx'
        medium:
          - 'src/services/clipboard.service.ts'
          - 'src/services/review.service.ts'
          - 'src/services/copy.service.ts'
          - 'index.tsx'
          - 'src/data/mocks.ts'
          - 'src/services/transaction.service.ts'
          - 'src/stores/review.store.ts'
        extended:
          - 'src/services/clipboard.service.ts'
          - 'src/services/review.service.ts'
          - 'src/services/copy.service.ts'
          - 'index.tsx'
          - 'src/data/mocks.ts'
          - 'src/services/transaction.service.ts'
          - 'src/stores/review.store.ts'
          - 'src/stores/transaction.store.ts'
  conclusion: |
    Upon completion of this refactoring plan, the relaycode-tui application will have a fully functional, production-ready backend. All simulated data and logic will be replaced with real filesystem interactions, state persistence, and process execution, driven by a robust service layer.

    The new architecture, inspired by `relaycode.old` but evolved for the TUI's needs, will provide a stable and extensible foundation. The separation of concerns between services, stores, and UI components will enhance maintainability and testability. Most importantly, the user experience will be elevated from a simulation to a powerful, real-world tool for code modification, with no regressions from the prototyped UI.
  context_files:
    compact:
      - 'src/stores/review.store.ts'
      - 'src/services/patch.service.ts'
      - 'src/services/persistence.service.ts'
      - 'src/services/transaction.service.ts'
      - 'relaycode.old/src/core/transaction.ts'
    medium:
      - 'src/stores/review.store.ts'
      - 'src/services/patch.service.ts'
      - 'src/services/persistence.service.ts'
      - 'src/services/transaction.service.ts'
      - 'src/services/fs.service.ts'
      - 'src/services/shell.service.ts'
      - 'relaycode.old/src/core/transaction.ts'
      - 'relaycode.old/src/core/state.ts'
      - 'relaycode.old/src/core/db.ts'
    extended:
      - 'src/stores/review.store.ts'
      - 'src/services/patch.service.ts'
      - 'src/services/persistence.service.ts'
      - 'src/services/transaction.service.ts'
      - 'src/services/fs.service.ts'
      - 'src/services/shell.service.ts'
      - 'src/services/clipboard.service.ts'
      - 'src/services/config.service.ts'
      - 'src/stores/transaction.store.ts'
      - 'relaycode.old/src/core/transaction.ts'
      - 'relaycode.old/src/core/state.ts'
      - 'relaycode.old/src/core/db.ts'
      - 'relaycode.old/src/utils/fs.ts'
      - 'relaycode.old/src/utils/shell.ts'
```
