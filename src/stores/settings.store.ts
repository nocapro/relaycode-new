import { create } from 'zustand';

// In a real app, this would be persisted to a config file.
// For the demo, we'll just keep it in memory.

export type AiProvider = 'openai' | 'claude' | 'openrouter' | 'groq' | 'together' | 'custom';

interface SettingsState {
    provider: AiProvider;
    apiKey: string;
    model: string;
    openaiApiKey: string;
    openaiBaseUrl: string;
    claudeApiKey: string;
    claudeBaseUrl: string;
    actions: {
        setProvider: (provider: AiProvider) => void;
        setApiKey: (apiKey: string) => void;
        setModel: (model: string) => void;
        setOpenAiApiKey: (apiKey: string) => void;
        setOpenAiBaseUrl: (baseUrl: string) => void;
        setClaudeApiKey: (apiKey: string) => void;
        setClaudeBaseUrl: (baseUrl: string) => void;
    };
}

export const useSettingsStore = create<SettingsState>((set) => ({
    provider: 'openrouter',
    apiKey: '',
    model: 'meta-llama/llama-3-8b-instruct',
    openaiApiKey: '',
    openaiBaseUrl: 'https://api.openai.com/v1',
    claudeApiKey: '',
    claudeBaseUrl: 'https://api.anthropic.com/v1',
    actions: {
        setProvider: (provider) => set({ provider }),
        setApiKey: (apiKey) => set({ apiKey }),
        setModel: (model) => set({ model }),
        setOpenAiApiKey: (apiKey) => set({ openaiApiKey: apiKey }),
        setOpenAiBaseUrl: (baseUrl) => set({ openaiBaseUrl: baseUrl }),
        setClaudeApiKey: (apiKey) => set({ claudeApiKey: apiKey }),
        setClaudeBaseUrl: (baseUrl) => set({ claudeBaseUrl: baseUrl }),
    },
}));