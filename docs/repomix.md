# Directory Structure
```
src/
  components/
    ReviewScreen.tsx
  hooks/
    useReviewScreen.tsx
  services/
    patch.service.ts
    persistence.service.ts
  stores/
    app.store.ts
    review.store.ts
    transaction.store.ts
eslint.config.js
index.tsx
package.json
tsconfig.json
```

# Files

## File: src/stores/app.store.ts
```typescript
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

## File: src/hooks/useReviewScreen.tsx
```typescript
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

export const useReviewScreen = () => {  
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
```

## File: src/components/ReviewScreen.tsx
```typescript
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

    if (reviewState.status === 'PENDING') {
        return (
            <Box>
                <Text {...colorProps}>
                    {prefix}<Text color={ui.color}>{ui.icon} PENDING {file.path}</Text>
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
    const { hash, message = '', prompt = '', reasoning = '' } = transaction;
    const firstLineOfMessage = message.split('\n')[0] ?? '';

    const renderBody = () => {
        if (bodyView === REVIEW_BODY_VIEWS.NONE) return null;

        if (bodyView === REVIEW_BODY_VIEWS.COMMIT_MESSAGE) {
            return (
                <Box flexDirection="column">
                    <ContentView
                        title="COMMIT MESSAGE"
                        content={message}
                        scrollIndex={contentScrollIndex}
                        maxHeight={Math.max(1, availableBodyHeight)}
                    />
                </Box>
            );
        }

        if (bodyView === REVIEW_BODY_VIEWS.PROMPT) {
            return (
                <Box flexDirection="column">
                    <ContentView
                        title="PROMPT"
                        content={prompt}
                        scrollIndex={contentScrollIndex}
                        maxHeight={Math.max(1, availableBodyHeight)}
                    />
                </Box>
            );
        }

        if (bodyView === REVIEW_BODY_VIEWS.REASONING) {
            const reasoningLinesCount = reasoning.split('\n').length;
            const visibleLinesCount = 10;
            return (
                <Box flexDirection="column">
                    <ContentView
                        title="REASONING"
                        content={reasoning}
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
                    <Text>{hash} · {firstLineOfMessage}</Text>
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
                        {firstLineOfMessage.substring(0, 50)}...
                    </Text>
                    <Text color={navigableItems[selectedItemIndex]?.type === 'prompt' ? 'cyan' : undefined}>
                        {navigableItems[selectedItemIndex]?.type === 'prompt' ? '> ' : '  '}
                        (P)rompt ▸ {prompt.substring(0, 50)}...
                    </Text>
                    <Text color={navigableItems[selectedItemIndex]?.type === 'reasoning' ? 'cyan' : undefined}>
                        {navigableItems[selectedItemIndex]?.type === 'reasoning' ? '> ' : '  '}
                        (R)easoning ({reasoning.split('\n\n').length} steps){' '}
                        {bodyView === REVIEW_BODY_VIEWS.REASONING ? '▾' : '▸'}{' '}
                        {(reasoning.split('\n')[0] ?? '').substring(0, 40)}...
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
```

## File: src/stores/transaction.store.ts
```typescript
import { create } from 'zustand';
import { TransactionService } from '../services/transaction.service';
import { PersistenceService } from '../services/persistence.service';
import { useReviewStore } from './review.store';
import { useViewStore } from './view.store';
import { useDashboardStore } from './dashboard.store';
import type { Transaction, TransactionStatus } from '../types/domain.types';

export type { Transaction };

interface TransactionState {
    transactions: Transaction[];
    actions: {
        loadTransactions: () => Promise<void>;
        enrichRecentTransactions: () => Promise<void>;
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

            // Process any pending transactions that haven't been applied yet
            const pendingTransactions = transactions.filter(tx => tx.status === 'PENDING');
            for (const tx of pendingTransactions) {
                const hasBeenProcessed = await PersistenceService.hasBeenProcessed(tx.id);
                if (!hasBeenProcessed) {
                    console.log(`Auto-processing unprocessed pending transaction: ${tx.id}`);
                    // Load and start processing in the background
                    useReviewStore.getState().actions.load(tx.id);
                    useReviewStore.getState().actions.startProcessing(tx.id);
                }
            }

            // Enrich recent transactions in background for better dashboard display
            TransactionService.enrichRecentTransactions(transactions).then(enriched => {
                set(state => ({
                    transactions: state.transactions.length === enriched.length ? enriched : state.transactions,
                }));
            }).catch(() => {
                // Silently fail enrichment - startup was successful with placeholders
            });
        },
        enrichRecentTransactions: async () => {
            const currentState = useTransactionStore.getState();
            TransactionService.enrichRecentTransactions(currentState.transactions).then(enriched => {
                set({ transactions: enriched });
            }).catch(() => {
                // Silently fail enrichment
            });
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
import { ClipboardService } from './src/services/clipboard.service';

const main = async () => {
    // Initialize stores
    await useConfigStore.getState().actions.initializeConfig();
    await useTransactionStore.getState().actions.loadTransactions();
    ClipboardService.startWatcher();
    const args = process.argv.slice(2);

    if (args[0] === 'debug-screen' && args[1]) {
        const screenName = args[1].replace(/\.tsx$/, '');
        const { actions: appActions } = useAppStore.getState();

        // Helper for debug screens that need a transaction
        const getFirstTransactionId = (): string | undefined => {
            const { transactions } = useTransactionStore.getState();
            if (transactions.length === 0) {
                process.stderr.write('No transactions found. Cannot open this debug screen.\n');
                process.exit(1);
            }
            return transactions[0]?.id;
        };

        switch (screenName) {
            case 'DashboardScreen':
                appActions.showDashboardScreen();
                break;
            case 'GitCommitScreen':
                useCommitStore.getState().actions.prepareCommitScreen();
                appActions.showGitCommitScreen();
                break;
            case 'ReviewProcessingScreen': {
                const txId = getFirstTransactionId();
                if (txId) useReviewStore.getState().actions.startProcessing(txId);
                break;
            }
            case 'ReviewScreen': {
                process.stderr.write('Debug screen "ReviewScreen" is deprecated. Use "ReviewProcessingScreen" to see the full flow.\n');
                const txId = getFirstTransactionId();
                if (txId) {
                    // This will show a review screen with a transaction loaded but not yet processed.
                    useReviewStore.getState().actions.load(txId);
                    appActions.showReviewScreen();
                }
                break;
            }
            case 'TransactionDetailScreen': {
                const txId = getFirstTransactionId();
                if (txId) {
                    useDetailStore.getState().actions.load(txId);
                    appActions.showTransactionDetailScreen();
                }
                break;
            }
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
            case 'AiProcessingScreen': {
                process.stderr.write('Debug screen "AiProcessingScreen" requires a failed review state, which cannot be easily mocked anymore. Start with "ReviewProcessingScreen" and trigger a failure manually.\n');
                process.exit(0);
                break;
            }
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

const isEnoentError = (error: unknown): error is NodeJS.ErrnoException => {
  return error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'ENOENT';
};

const getStateDirectory = (cwd: string = process.cwd()): string => {
  return path.join(cwd, '.relay');
};

const relaySchema = konro.createSchema({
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

type RelaySchema = typeof relaySchema;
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
    perRecord: { dir: dbDir },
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

const updatePendingState = async (state: StateFile, cwd: string = process.cwd()): Promise<void> => {
    const db = getDb(cwd);
    const data = fromStateFile(state);
    const updated = await db.update('transactions').set(data as any).where({ uuid: state.uuid, status: 'pending' });
    if (updated.length === 0) {
        LoggerService.warn(`Could not find pending transaction with uuid ${state.uuid} to update.`);
    }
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

const readTransactionByUuid = async (uuid: string, cwd: string = process.cwd()): Promise<StateFile | null> => {
  const db = getDb(cwd);
  const record = await db.query().from('transactions').where({ uuid }).first();
  return record ? toStateFile(record) : null;
};

const readStateFile = async (uuid: string, cwd: string = process.cwd()): Promise<StateFile | null> => {
  const db = getDb(cwd);
  const record = await db.query().from('transactions').where({ uuid, status: 'committed' }).first();
  return record ? toStateFile(record) : null;
};

const readAllStateFiles = async (cwd: string = process.cwd()): Promise<StateFile[]> => {
    const stateDir = getStateDirectory(cwd);
    try {
        const stats = await fs.stat(stateDir);
        if (!stats.isDirectory()) {
            LoggerService.warn(`State directory path exists but is not a directory: ${stateDir}. Treating as uninitialized.`);
            return [];
        }
    } catch (error: unknown) {
        if (isEnoentError(error)) {
            return []; // State directory does not exist, so not initialized
        }
        throw error; // Other errors (permissions, etc.) should bubble up
    }

    const db = getDb(cwd);
    try {
        const records = await db.query().from('transactions').all();

        if (!records) return [];

        const validResults = records.map(toStateFile);
        validResults.sort(sortByDateDesc);

        return validResults;
    } catch (error: unknown) {
        if (error instanceof Error && 'code' in error && (error as NodeJS.ErrnoException).code === 'EISDIR') {
            LoggerService.error('Error reading state files: encountered a directory where a file was expected. Your .relay state directory might be corrupted.');
            return [];
        }
        throw error;
    }
};

const isRevertTransaction = (state: StateFile): boolean => {
    return state.reasoning.some(r => r.startsWith('Reverting transaction'));
};

const getRevertedTransactionUuid = (state: StateFile): string | null => {
    for (const r of state.reasoning) {
        const match = r.match(/^Reverting transaction ([\w-]+)\./);
        if (match && match[1]) {
            return match[1];
        }
    }
    return null;
};

const updateStateFileStatus = async (uuid: string, status: string, cwd: string = process.cwd()): Promise<void> => {
    const db = getDb(cwd);
    const updated = await db.update('transactions').set({ status }).where({ uuid });
    if (updated.length === 0) {
        LoggerService.warn(`Could not find transaction with uuid ${uuid} to update status to '${status}'.`);
    }
};

export const PersistenceService = {
    writePendingState,
    updatePendingState,
    commitState,
    deletePendingState,
    hasBeenProcessed,
    readAllStateFiles,
    readStateFile,
    readTransactionByUuid,
    isRevertTransaction,
    getRevertedTransactionUuid,
    updateStateFileStatus,
};
```

## File: package.json
```json
{
  "name": "relaycode-new",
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

## File: src/services/patch.service.ts
```typescript
import type { Transaction, ScriptResult, FileReviewStatus } from '../types/domain.types';
import type { ApplyUpdate, SimulationResult } from '../stores/review.store';
import { FileSystemService } from './fs.service';
import { applyOperations as applyOperationsCore, type FileSnapshot, type StateFile } from 'relaycode-core';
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
    const fileReviewStates = new Map<string, { status: FileReviewStatus; error?: string }>();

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
        await new Promise(resolve => setTimeout(resolve, 800)); // Give user time to see the step
        if (useReviewStore.getState().isSkipping) {
            yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'skipped', details: 'Skipped by user' } };
            useReviewStore.getState().actions.resetSkip();
        } else {
            const preResult = await ShellService.executeShellCommand(preCommand);
            if (preResult.exitCode !== 0) {
                const details = `Pre-command failed with code ${preResult.exitCode}. Stderr: ${preResult.stderr}`;
                yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'failed', details } };
                transaction.files?.forEach(f => fileReviewStates.set(f.id, { status: 'FAILED', error: details }));
                return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };
            }
            yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'done' } };
        }
    } else {
        yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 500));
        yield { type: 'UPDATE_STEP', payload: { id: 'pre-command', status: 'done', details: 'No command configured' } };
    }

    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates: new Map() };

    try { // 1. Take Snapshot
        yield { type: 'UPDATE_STEP', payload: { id: 'snapshot', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 600));
        snapshot = await FileSystemService.createSnapshot(affectedFilePaths);
        yield { type: 'UPDATE_STEP', payload: { id: 'snapshot', status: 'done' } };
    } catch (error) {
        const errorMessage = getErrorMessage(error);
        LoggerService.error(`Patch application failed during snapshot: ${errorMessage}`);
        yield { type: 'UPDATE_STEP', payload: { id: 'snapshot', status: 'failed', details: errorMessage } };
        transaction.files?.forEach(f => fileReviewStates.set(f.id, { status: 'FAILED', error: errorMessage }));
        return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };
    }

    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };

    const stateFile: StateFile = {
        uuid,
        projectId: config.projectId,
        createdAt: new Date().toISOString(), approved: false,
        gitCommitMsg: message, promptSummary: prompt,
        reasoning: reasoning?.split('\n') ?? [], operations, snapshot,
    };
    await PersistenceService.writePendingState(stateFile);

    // 2. Apply in-memory
    yield { type: 'UPDATE_STEP', payload: { id: 'memory', status: 'active' } };
    await new Promise(resolve => setTimeout(resolve, 800));
    const originalFiles = new Map<string, string | null>();
    affectedFilePaths.forEach(p => originalFiles.set(p, snapshot[p] ?? null));
    const result = await applyOperationsCore(operations, originalFiles);

    if (!result.success) {
        yield { type: 'UPDATE_STEP', payload: { id: 'memory', status: 'failed', details: result.error } };
        transaction.files?.forEach(file => fileReviewStates.set(file.id, { status: 'FAILED', error: result.error || 'In-memory patch application failed' }));
        // Note: We don't run scripts if memory patch fails, as nothing was written to disk.
        return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates, scriptResults };
    }
    const { newFileStates } = result;

    for (const op of operations) {
        const opPath = op.type === 'rename' ? op.to : op.path;
        await new Promise(resolve => setTimeout(resolve, 200)); // Small delay between each file
        yield { type: 'ADD_SUBSTEP', payload: { parentId: 'memory', substep: { id: opPath, title: `Applying to ${opPath}`, status: 'done' } } };
    }
    await new Promise(resolve => setTimeout(resolve, 400));
    yield { type: 'UPDATE_STEP', payload: { id: 'memory', status: 'done' } };
    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };

    // 3. Write to Disk
    yield { type: 'UPDATE_STEP', payload: { id: 'disk', status: 'active' } };
    await new Promise(resolve => setTimeout(resolve, 800));
    const diskFailures = await FileSystemService.applyFileSystemChanges(operations, originalFiles, newFileStates);
    const failedPaths = new Set(diskFailures.map(f => f.path));

    for (const file of transaction.files || []) {
        const match = transaction.operations?.find(op => (op.type === 'rename' ? op.to : op.path) === file.path);
        const originalPath = match?.type === 'rename' ? match.from : file.path;

        if (failedPaths.has(file.path) || failedPaths.has(originalPath)) {
            const failure = diskFailures.find(f => f.path === file.path || f.path === originalPath);
            fileReviewStates.set(file.id, { status: 'FAILED', error: failure?.error || 'Disk write failed' });
        } else {
            // Files are applied to disk and default to approved (kept)
            // User can toggle to rejected if they want to revert specific files
            fileReviewStates.set(file.id, { status: 'APPROVED' });
        }
        // Add substeps for each file being written to disk
        const opPath = match?.type === 'rename' ? match.to : file.path;
        yield { type: 'ADD_SUBSTEP', payload: { parentId: 'disk', substep: { id: file.id, title: `Writing ${opPath}`, status: failedPaths.has(file.path) || failedPaths.has(originalPath) ? 'failed' : 'done' } } };
        await new Promise(resolve => setTimeout(resolve, 150)); // Small delay between each file write
    }

    await new Promise(resolve => setTimeout(resolve, 400));
    if (diskFailures.length > 0) {
        yield { type: 'UPDATE_STEP', payload: { id: 'disk', status: 'failed', details: `${diskFailures.length} file(s) failed to write` } };
    } else {
        yield { type: 'UPDATE_STEP', payload: { id: 'disk', status: 'done' } };
    }

    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };

    // 4. Post-command
    const postCommand = config.patch.scripts.post;
    if (postCommand) {
        yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 600));
        if (useReviewStore.getState().isSkipping) {
            yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'skipped', details: 'Skipped by user' } };
            useReviewStore.getState().actions.resetSkip();
        } else {
            const startTime = Date.now();
            const postResult = await ShellService.executeShellCommand(postCommand);
            const duration = (Date.now() - startTime) / 1000;
            const success = postResult.exitCode === 0;
            scriptResults.push({ command: postCommand, success, duration, summary: success ? 'Success' : `Failed (code ${postResult.exitCode})`, output: `${postResult.stdout}\n${postResult.stderr}`.trim() });
            const stepStatus = success ? 'done' : 'failed';
            const details = success ? undefined : `Failed with exit code ${postResult.exitCode}`;
            yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: stepStatus, details } };
        }
    } else {
        yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 400));
        yield { type: 'UPDATE_STEP', payload: { id: 'post-command', status: 'done', details: 'No command configured' } };
    }
    if (useReviewStore.getState().isCancelling) return { patchStatus: 'PARTIAL_FAILURE', fileReviewStates };

    // 5. Linter
    const linterCommand = config.patch.linter;
    if (linterCommand.command) {
        yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 600));
        const startTime = Date.now();
        const errorCount = await ShellService.getErrorCount(linterCommand.command);
        const duration = (Date.now() - startTime) / 1000;
        scriptResults.push({ command: linterCommand.command, success: errorCount === 0, duration, summary: `${errorCount} error(s) found`, output: `Linter found ${errorCount} problems.` });
        yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'done', details: `${errorCount} error(s) found` } };
    } else {
        yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'active' } };
        await new Promise(resolve => setTimeout(resolve, 400));
        yield { type: 'UPDATE_STEP', payload: { id: 'linter', status: 'done', details: 'No command configured' } };
    }

    const hasFileFailures = Array.from(fileReviewStates.values()).some(s => s.status === 'FAILED');
    const hasScriptFailures = scriptResults.some(s => !s.success);
    const overallStatus = hasFileFailures || hasScriptFailures ? 'PARTIAL_FAILURE' : 'SUCCESS';

    return { patchStatus: overallStatus, fileReviewStates, scriptResults };
}

export const PatchService = {
    applyPatch,
};
```

## File: src/stores/review.store.ts
```typescript
import { create } from 'zustand';
import { useAppStore } from './app.store';
import { useTransactionStore } from './transaction.store';
import { useViewStore } from './view.store';
import { AiService } from '../services/ai.service';
import { FileSystemService } from '../services/fs.service';
import { PatchService } from '../services/patch.service';
import { PersistenceService } from '../services/persistence.service';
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
    approve: () => Promise<void>;
    rejectTransaction: () => Promise<void>;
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

      // This action now simply selects the transaction and resets the review state.
      // The actual review state (file statuses, etc.) is populated by `startProcessing`.
      useViewStore.getState().actions.setSelectedTransactionId(transaction.id);
      set({
        patchStatus: PATCH_STATUS.SUCCESS, // Default to success, will be updated by processing
        fileReviewStates: new Map(),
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
      return {
        bodyView: state.bodyView === view ? REVIEW_BODY_VIEWS.NONE : view,
      };
    }),
    setBodyView: (view) => set({ bodyView: view }),
    approve: async () => {
      const { selectedTransactionId } = useViewStore.getState();
      if (selectedTransactionId) {
        await PersistenceService.commitState(selectedTransactionId);
        useTransactionStore.getState().actions.updateTransactionStatus(selectedTransactionId, 'APPLIED');
        useAppStore.getState().actions.showDashboardScreen();
      }
    },
    rejectTransaction: async () => {
      const { selectedTransactionId } = useViewStore.getState();
      if (selectedTransactionId) {
        // In a real app, you'd show a spinner here
        const pendingTx = await PersistenceService.readTransactionByUuid(selectedTransactionId);
        if (pendingTx && pendingTx.snapshot) {
          await FileSystemService.restoreSnapshot(pendingTx.snapshot);
        }
        await PersistenceService.deletePendingState(selectedTransactionId);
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
      const simulationGenerator = PatchService.applyPatch(transaction, config);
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
        case 2: // Re-apply - This was a mock and doesn't have a real-world equivalent.
          // Re-applying a failed patch will just fail again. This option is now a no-op.
          set({ bodyView: REVIEW_BODY_VIEWS.NONE });
          break;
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
          let newStatus: FileReviewStatus;
          if (current.status === 'APPROVED') {
            newStatus = 'REJECTED';
          } else if (current.status === 'REJECTED') {
            newStatus = 'APPROVED';
          } else {
            // PENDING, FAILED, AWAITING, RE_APPLYING all become APPROVED on first toggle
            newStatus = 'APPROVED';
          }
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
