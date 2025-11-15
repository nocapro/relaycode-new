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

    // Start clipboard watcher after config is loaded
    setTimeout(() => {
        ClipboardService.startWatcher();
    }, 100); // Small delay to ensure config is fully loaded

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