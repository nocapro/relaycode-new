import { useLogStore } from '../stores/log.store';
import { logger as coreLogger } from 'relaycode-core';

type CoreLogLevel = 'debug' | 'info' | 'warn' | 'error';

const isCoreLogLevel = (level: string): level is CoreLogLevel => {
    return ['debug', 'info', 'warn', 'error'].includes(level);
};

const debug = (message: string) => useLogStore.getState().actions.addLog('DEBUG', message);
const info = (message: string) => useLogStore.getState().actions.addLog('INFO', message);
const warn = (message: string) => useLogStore.getState().actions.addLog('WARN', message);
const error = (message: string) => useLogStore.getState().actions.addLog('ERROR', message);

/**
 * Initializes the relaycode-core logger to match the application's log level.
 * @param level The application log level (e.g., 'debug', 'info').
 */
const initCoreLogger = (level: string) => {
    const lowerLevel = level.toLowerCase();
    if (isCoreLogLevel(lowerLevel) && 'setLevel' in coreLogger) {
        (coreLogger as { setLevel: (level: CoreLogLevel) => void }).setLevel(lowerLevel);
    }
};

export const LoggerService = {
    debug,
    info,
    warn,
    error,
    initCoreLogger,
};