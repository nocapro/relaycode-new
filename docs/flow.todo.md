
current relaycode-tui project UI has been approved as prototyping simulation

so lets make the program backend production ready, no mock, no simulation, all real. all without causing UI regression. start with review processing screen

important:

1. relaycode.old is the old production version for you to see the backend and flow logic as bare minimum implementation
2. use HOF, no OOP no classes.
3. docs/relaycode-tui/review-processing-screen.readme.md is your guardrails for UI and UX
4. you are free to improve relaycode.old/packages/relaycode-core for separated concerns and programmatic api extension
5. you can use relaycode.old/packages/konro/src/index.ts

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
