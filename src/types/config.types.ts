import { z } from 'zod';

const GitBranchSchema = z.object({
    enabled: z.boolean().default(false),
    pattern: z.string().default('relay/{short_prompt}'),
    prefix: z.string().default('relay/'),
});

const GitConfigSchema = z.object({
    autoCommit: z.boolean().default(false),
    autoGitBranch: GitBranchSchema.default({}),
});

const LinterConfigSchema = z.object({
    command: z.string().default(''),
    maxErrors: z.number().default(0),
});

const PatchScriptsSchema = z.object({
    pre: z.string().default(''),
    post: z.string().default(''),
});

const PatchConfigSchema = z.object({
    minFileChanges: z.number().default(0),
    maxFileChanges: z.number().nullable().default(10),
    linter: LinterConfigSchema.default({}),
    scripts: PatchScriptsSchema.default({}),
    autoApprove: z.boolean().default(false),
});

const WatcherConfigSchema = z.object({
    preferredStrategy: z.enum(['auto', 'replace', 'standard-diff', 'search-replace']).default('auto'),
    clipboardPollInterval: z.number().default(2000),
    enableBulkProcessing: z.boolean().default(false),
    bulkSize: z.number().default(5),
    bulkTimeout: z.number().default(30000),
});

export const ConfigSchema = z.object({
    $schema: z.string().optional(),
    projectId: z.string(),
    watcher: WatcherConfigSchema.default({}),
    git: GitConfigSchema.default({}),
    patch: PatchConfigSchema.default({}),
});

export type Config = z.infer<typeof ConfigSchema>;