Right, the current setup is trying to be too clever. It's conflating "pending user review" with "crashed during processing," leading to that jarring startup experience. A `PENDING` transaction should just sit there on the dashboard until the user explicitly decides to deal with it.

We need to rip out that "helpful" auto-resume logic and fix the state machine. The user, not the app, should be the one to kick off the patch processing from the Review screen. Startup should be sacred: always Splash, then Dashboard.

Here's the plan to make the startup predictable and put the user back in the driver's seat.

```yaml
plan:
  uuid: 'a8e1b4c2-9d3f-4a1e-8b6c-0f5d7e2c9b1a'
  status: 'todo'
  title: 'Refactor Startup Flow: No More Surprise Processing'
  introduction: |
    The current application architecture includes a "resiliency" feature that automatically resumes processing for any `PENDING` transactions found on startup. While well-intentioned, this creates a confusing and unpredictable user experience, making it seem like a bug. The user correctly points out that a `PENDING` transaction is one awaiting user action, not one that has failed mid-process.

    This refactoring will decouple state loading from action-triggering. We will eliminate the auto-processing logic entirely, ensuring the application *always* boots to the Splash screen and then the Dashboard. The responsibility for initiating the patch application process will be moved to its correct place: the user explicitly approving the changes on the Review screen. This will create a predictable startup flow and a more intuitive state model.
  parts:
    - uuid: 'b3d2c1a0-5e6f-4d7g-9h8i-1j2k3l4m5n6o'
      status: 'todo'
      name: 'Part 1: Nuke the Auto-Resume Logic on Startup'
      reason: |
        The root cause of the unexpected behavior is the `loadTransactions` action attempting to be "smart" by processing pending transactions. This is the primary target for our refactor. Removing this ensures that loading data is a passive operation and doesn't trigger side effects that change the UI state.
      steps:
        - uuid: 'c4e3d2b1-6f7g-4e8h-9i9j-2k3l4m5n6o7p'
          status: 'todo'
          name: '1. Remove Auto-Processing from Transaction Loading'
          reason: |
            This is the core of the fix. We need to prevent `loadTransactions` from doing anything other than loading transactions into the store. The logic that loops through pending transactions and calls `startProcessing` must be removed.
          files:
            - 'src/stores/transaction.store.ts'
          operations:
            - "In `loadTransactions`, locate the entire `for (const tx of pendingTransactions)` loop."
            - "Delete the entire loop block. The action should now only fetch transactions and set them in the state, plus the background enrichment."

    - uuid: 'd5f4e3c2-7g8h-4f9i-9j0k-3l4m5n6o7p8q'
      status: 'todo'
      name: 'Part 2: Re-architect the Approval and Processing Flow'
      reason: |
        With auto-processing gone, we need to wire up the user's "Approve" action on the Review screen to correctly trigger the processing flow. Currently, the `approve` action prematurely marks the transaction as 'APPLIED' without showing the processing steps. We will fix this to provide the correct user experience.
      steps:
        - uuid: 'e6a5f4d3-8h9i-4g0j-9k1l-4m5n6o7p8q9r'
          status: 'todo'
          name: '1. Redefine the Approve Action''s Role'
          reason: |
            The `approve` action in `review.store.ts` should be the trigger for the patch application process, not the final step. It should delegate to `startProcessing`.
          files:
            - 'src/stores/review.store.ts'
          operations:
            - "Locate the `approve` action in `review.store.ts`."
            - "Remove the existing logic that calls `PersistenceService.commitState` and `useTransactionStore...updateTransactionStatus`."
            - "Replace it with a single call to `get().actions.startProcessing(selectedTransactionId)`. This makes 'approving' mean 'let's start the process of applying this patch'."

        - uuid: 'f7b6g5e4-9i0j-4h1k-9l2m-5n6o7p8q9r0s'
          status: 'todo'
          name: '2. Make Processing Handle State Transitions'
          reason: |
            Now that `startProcessing` is the main workflow, it needs to be responsible for updating the transaction's final state to `APPLIED` upon success, and then navigating the user back to the dashboard.
          files:
            - 'src/stores/review.store.ts'
          operations:
            - "In `startProcessing` within `review.store.ts`, find where `simulationResult` is received after the generator loop."
            - "Inside this block, add a conditional check: `if (simulationResult.patchStatus === 'SUCCESS')`."
            - "Inside the `if` block, move the logic that was previously in the `approve` action: call `PersistenceService.commitState(transactionId)` and `useTransactionStore.getState().actions.updateTransactionStatus(transactionId, 'APPLIED')`."
            - "After the `if` block (or after the entire processing logic), change the final navigation call from `showReviewScreen()` to `useAppStore.getState().actions.showDashboardScreen()`. This ensures the user is returned to the dashboard after processing completes, regardless of success or failure."

        - uuid: 'a8c7h6f5-0j1k-4i2l-9m3n-6o7p8q9r0s1t'
          status: 'todo'
          name: '3. Clean Up UI Trigger'
          reason: |
            The UI component `useReviewScreen` currently has logic to navigate to the dashboard after approving. Since the store now handles this navigation, we can simplify the UI hook.
          files:
            - 'src/hooks/useReviewScreen.tsx'
          operations:
            - "In `handleMainNavigationInput`, find the `if (input.toLowerCase() === 'a')` block."
            - "Inside this block, remove the `showDashboardScreen()` call. The `approve()` action in the store now handles the entire workflow, including final navigation."

  conclusion: |
    This refactor fundamentally improves the application's startup predictability and state management. By removing the aggressive auto-processing logic, `bun start` will consistently lead to the Dashboard, providing a stable and expected entry point for the user.

    The approval flow is now architecturally sound. The user's intent to "Approve" on the Review screen correctly initiates the visual patch application process. The store now manages the entire lifecycle—from processing to final state update and UI navigation—creating a more robust and maintainable system. The user is firmly in control, and the "magic" behavior is eliminated.
  context_files:
    compact:
      - 'src/stores/transaction.store.ts'
      - 'src/stores/review.store.ts'
      - 'src/hooks/useReviewScreen.tsx'
    medium:
      - 'src/stores/transaction.store.ts'
      - 'src/stores/review.store.ts'
      - 'src/hooks/useReviewScreen.tsx'
      - 'src/stores/app.store.ts'
      - 'src/services/persistence.service.ts'
    extended:
      - 'src/stores/transaction.store.ts'
      - 'src/stores/review.store.ts'
      - 'src/hooks/useReviewScreen.tsx'
      - 'src/stores/app.store.ts'
      - 'src/services/persistence.service.ts'
      - 'src/services/patch.service.ts'
      - 'index.tsx'
      - 'src/components/ReviewScreen.tsx'
```
