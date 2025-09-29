export interface Config {
    projectId: string;
    watcher: {
        preferredStrategy: 'auto' | 'replace' | 'standard-diff' | 'search-replace';
    };
    git: {
        autoCommit: boolean;
        autoGitBranch: {
            enabled: boolean;
            pattern: string;
        };
    };
    patch: {
        minFileChanges: number;
        maxFileChanges: number | null;
        linter: {
            command: string;
            maxErrors: number;
        };
        scripts: {
            pre: string;
            post: string;
        };
        autoApprove: boolean;
    };
}