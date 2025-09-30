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
                // In a real app, we might want to handle this more gracefully,
                // perhaps by setting a default config or an "isError" state.
                // For now, we'll assume a config might not exist if `init` hasn't run.
                set({ config: null, isInitialized: true });
            }
        },
    },
}));