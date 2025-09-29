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