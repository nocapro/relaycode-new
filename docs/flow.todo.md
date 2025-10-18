current relaycode-tui project UI has been approved as prototyping simulation

so lets make the program backend production ready, no mock, no simulation, all real. all without causing UI regression. start with dashboard screen

important:

1. relaycode.old is the old production version for you to see the backend and flow logic as bare minimum implementation
2. use HOF, no OOP no classes.
3. docs/relaycode-tui/dashboard-screen.readme.md is your guardrails for UI and UX


=== DONE

just like relaycode.old.. the concept is direct transaction applyment on disk then user decide to revert or approve.

so this relaycode-new should be the same as relaycode.old but not with atomic rollbacks on failure.

currently, on parse llm response, the transaction is not yet applied but in review screen user see check mark per file like no failed apply

the apply process should be able to monitor by user via review processing screen but current is the processing screen so fast user cannot enjoy the step by step animations

=== DONE

- review screen: user cannot see the diff by D/Ent, and git message in header should be truncated at one liner

===


current relaycode-tui project UI has been approved as prototyping simulation

so lets make the program backend production ready, no mock, no simulation, all real. all without causing UI regression. start review screens from review processing screen, review screen, user actions like approve reject copy etc up to going back to dashboard seeing the event stream

important:

1. relaycode.old is the old production version for you to see the backend and flow logic as bare minimum implementation
2. use HOF, no OOP no classes.
3. docs/relaycode-tui/review-screen.readme.md is your guardrails for UI and UX
4. you are free to improve relaycode.old/packages/relaycode-core for separated concerns and programmatic api extension because the main difference to relaycode.old that it is atomic rollbacks on failure. but now relaycode-tui is so granular approval rejection not atomic where each failure can be handled individually.

=== DONE

after ctrl+v llm response, should directly show review processing screen not notification screen. except when the text is not valid, then show notification

=== DONE

current relaycode-tui project UI has been approved as prototyping simulation

so lets make the program backend production ready, no mock, no simulation, all real. all without causing UI regression. start with apply patches from clipboard flow which is the call to parseLLMResponse which comes from the external relaycode-core package, while doing parseLLMResponse, show review processing screen. basically after user pasting should directly show review processing screen. except when the text is not valid, show notification

important:

1. relaycode.old is the old production version for you to see the backend and flow logic as bare minimum implementation
2. use HOF, no OOP no classes.

 "relaycode.old/src/core/transaction.ts",
  "relaycode.old/src/core/clipboard.ts",
  "relaycode.old/src/core/state.ts",
  "relaycode.old/src/core/db.ts",
  "relaycode.old/src/commands/watch.ts",
  "relaycode.old/src/utils/fs.ts",
  "relaycode.old/src/utils/shell.ts",
  "relaycode.old/src/core/config.ts",
  "src/services/clipboard.service.ts",
  "src/services/patch.service.ts",
  "src/services/persistence.service.ts",
  "src/services/review.service.ts",
  "src/services/transaction.service.ts",
  "src/services/fs.service.ts",
  "src/services/shell.service.ts",
  "src/services/logger.service.ts",
  "src/stores/review.store.ts",
  "src/stores/transaction.store.ts",
  "src/stores/app.store.ts",
  "src/hooks/useReviewProcessingScreen.tsx",
  "src/hooks/useReviewScreen.tsx",
  "src/components/ReviewProcessingScreen.tsx",
  "src/components/ReviewScreen.tsx",
  "src/constants/review.constants.ts",
  "src/types/domain.types.ts",
  "src/types/config.types.ts"

===

current relaycode-tui project UI has been approved as prototyping simulation

so lets make the program backend production ready, no mock, no simulation, all real. all without causing UI regression. start with review processing screen

important:

1. relaycode.old is the old production version for you to see the backend and flow logic as bare minimum implementation
2. use HOF, no OOP no classes.
3. docs/relaycode-tui/review-processing-screen.readme.md is your guardrails for UI and UX
4. you are free to improve relaycode.old/packages/relaycode-core for separated concerns and programmatic api extension
5. you can use relaycode.old/packages/konro/src/index.ts

    "docs/relaycode-tui/review-processing-screen.readme.md",
    "src/components/ReviewProcessingScreen.tsx",
    "src/services/patch.service.ts",
    "src/services/shell.service.ts",
    "src/services/persistence.service.ts",
    "src/services/transaction.service.ts",
    "src/hooks/useReviewProcessingScreen.tsx",
    "src/stores/review.store.ts",
    "src/services/review.service.ts",
    "src/constants/review.constants.ts",
    "src/stores/transaction.store.ts",
    "src/stores/app.store.ts",
    "src/types/domain.types.ts",
    "src/components/ReviewScreen.tsx",
    "src/hooks/useReviewScreen.tsx",
    "src/services/logger.service.ts",
    "src/services/fs.service.ts",
    "src/utils/errors.ts",
    "relaycode.old/src/index.ts",
    "relaycode.old/src/core/transaction.ts",
    "relaycode.old/packages/relaycode-core/src/index.ts",
    "relaycode.old/packages/relaycode-core/src/parser.ts",
    "relaycode.old/packages/relaycode-core/src/patch.ts",
    "relaycode.old/packages/relaycode-core/src/types.ts",
    "relaycode.old/packages/relaycode-core/src/constants.ts",
    "relaycode.old/packages/relaycode-core/src/logger.ts",
    "relaycode.old/src/core/state.ts",
    "relaycode.old/src/core/db.ts",
    "relaycode.old/src/utils/fs.ts",
    "relaycode.old/src/utils/shell.ts",
    "relaycode.old/src/commands/apply.ts",
    "relaycode.old/package.json",
    "relaycode.old/tsconfig.json",

    "src/components/SettingsScreen.tsx",
    "src/data/mocks.ts",
    "src/hooks/useDebugLogScreen.tsx",
    "src/hooks/useDebugMenu.tsx",
    "src/hooks/useReviewScreen.tsx",
    "src/services/clipboard.service.ts",
    "src/services/init.service.ts",
    "src/services/logger.service.ts",
    "src/services/patch.service.ts",
    "src/services/review.service.ts",
    "src/services/shell.service.ts",
    "src/services/transaction.service.ts",
    "src/stores/detail.store.ts",
    "src/stores/review.store.ts",
    "src/types/domain.types.ts",

    "src/services/logger.service.ts",
    "src/services/review.service.ts",
    "src/stores/detail.store.ts",
    "src/stores/review.store.ts"

=== DONE

generated relay.config.json should be similiar to legacy relaycode.old so the validation

=== DONE

current relaycode-tui project UI has been approved as prototyping simulation

so lets make the program backend production ready, no mock, no simulation, all real. all without causing UI regression. start with initialization screens

important:

1. relaycode.old is the old production version for you to see the backend logic as inspira`tion
2. use HOF, no OOP no classes.
3. docs/relaycode-tui/initialization-screen.readme.md is your guardrails for UI and UX

    "docs/relaycode-tui/initialization-screen.readme.md",
    "src/components/InitializationScreen.tsx",
    "src/hooks/useInitializationScreen.tsx",
    "src/services/init.service.ts",
    "src/stores/init.store.ts",
    "src/constants/init.constants.ts",
    "src/App.tsx",
    "index.tsx",
    "package.json",
    "src/components/layout/ScreenLayout.tsx",
    "src/services/logger.service.ts",
    "src/services/clipboard.service.ts",
    "src/hooks/useDebugMenu.tsx",
    "src/types/domain.types.ts",
    "relaycode.old/src/commands/init.ts",
    "relaycode.old/src/core/config.ts",
    "relaycode.old/src/core/prompt-generator.ts",
    "relaycode.old/src/utils/fs.ts",
    "relaycode.old/src/utils/constants.ts",
    "relaycode.old/src/utils/shell.ts",
    "relaycode.old/src/commands/git-commit.ts",

    "src/constants/fs.constants.ts",
    "src/services/shell.service.ts",
    "src/types/config.types.ts",
    "src/services/prompt.service.ts"
