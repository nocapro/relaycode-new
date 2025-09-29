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