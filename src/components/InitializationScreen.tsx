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