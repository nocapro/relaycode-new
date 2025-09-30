import { create } from 'zustand';
import type { Config } from '../types/config.types';
import { ConfigService } from '../services/config.service';

interface ConfigState {
    config: Config | null;
    isInitialized: boolean;
    actions: {
        initializeConfig: (cwd?: string) => Promise<void>;
    };
}

export const useConfigStore = create<ConfigState>((set) => ({
    config: null,
    isInitialized: false,
    actions: {
        initializeConfig: async (cwd: string = process.cwd()) => {
            const loadedConfig = await ConfigService.loadConfig(cwd);
            if (loadedConfig) {
                set({ config: loadedConfig, isInitialized: true });
            } else {
                // If no config file is found, use a default one.
                // The UI can check if a file exists to prompt for initialization.
                const defaultConfig = await ConfigService.getDefaultConfig(cwd);
                set({ config: defaultConfig, isInitialized: true });
            }
        },
    },
}));