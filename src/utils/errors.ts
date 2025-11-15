export const getErrorMessage = (error: unknown): string => {
  if (error instanceof Error) return error.message;
  return String(error);
};

export const isEnoentError = (error: unknown): error is Error & { code: string } => {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT';
};

/**
 * Enhanced error type for transaction operations with context
 */
export class TransactionError extends Error {
  constructor(
    message: string,
    public readonly operation: string,
    public readonly transactionId?: string,
    public readonly originalError?: Error,
  ) {
    super(message);
    this.name = 'TransactionError';
  }
}

/**
 * Enhanced error type for file system operations
 */
export class FileSystemError extends Error {
  constructor(
    message: string,
    public readonly operation: string,
    public readonly filePath?: string,
    public readonly originalError?: Error,
  ) {
    super(message);
    this.name = 'FileSystemError';
  }
}

/**
 * Enhanced error type for persistence operations
 */
export class PersistenceError extends Error {
  constructor(
    message: string,
    public readonly operation: string,
    public readonly uuid?: string,
    public readonly originalError?: Error,
  ) {
    super(message);
    this.name = 'PersistenceError';
  }
}

/**
 * Type guard to check if an error is a TransactionError
 */
export const isTransactionError = (error: unknown): error is TransactionError => {
  return error instanceof TransactionError;
};

/**
 * Type guard to check if an error is a FileSystemError
 */
export const isFileSystemError = (error: unknown): error is FileSystemError => {
  return error instanceof FileSystemError;
};

/**
 * Type guard to check if an error is a PersistenceError
 */
export const isPersistenceError = (error: unknown): error is PersistenceError => {
  return error instanceof PersistenceError;
};

/**
 * Enhanced error type for Git operations
 */
export class GitError extends Error {
  constructor(
    message: string,
    public readonly operation: string,
    public readonly command: string,
    public readonly originalError?: Error,
    public readonly exitCode?: number,
  ) {
    super(message);
    this.name = 'GitError';
  }
}

/**
 * Type guard to check if an error is a GitError
 */
export const isGitError = (error: unknown): error is GitError => {
  return error instanceof GitError;
};

/**
 * Enhanced error handling for Git operations with user-friendly messages
 */
export const getGitErrorMessage = (error: GitError): { title: string; message: string; type: 'success' | 'error' | 'info' | 'warning' } => {
  const operation = error.operation;
  const exitCode = error.exitCode;
  const command = error.command;

  // Common Git error patterns
  if (exitCode === 128) {
    if (error.message.includes('not a git repository')) {
      return {
        title: 'Not a Git Repository',
        message: 'This directory is not a Git repository. Please initialize Git or navigate to a Git repository before performing Git operations.',
        type: 'error',
      };
    }
    if (error.message.includes('fatal')) {
      return {
        title: 'Git Fatal Error',
        message: `Git encountered a fatal error: ${error.message}`,
        type: 'error',
      };
    }
  }

  if (exitCode === 129) {
    return {
      title: 'Git Access Denied',
      message: 'Git operation failed due to permission issues. Please check your Git configuration and repository permissions.',
      type: 'error',
    };
  }

  if (exitCode === 1) {
    if (error.message.includes('nothing to commit')) {
      return {
        title: 'Nothing to Commit',
        message: 'There are no changes to commit. Make sure you have modified files that need to be committed.',
        type: 'info',
      };
    }
    if (error.message.includes('clean working tree')) {
      return {
        title: 'Working Tree Clean',
        message: 'The working directory is clean. No changes to commit.',
        type: 'info',
      };
    }
    if (error.message.includes('conflict') || error.message.includes('CONFLICT')) {
      return {
        title: 'Merge Conflict',
        message: 'There are merge conflicts that need to be resolved before committing. Please resolve conflicts and try again.',
        type: 'warning',
      };
    }
  }

  if (exitCode === 2) {
    return {
      title: 'Git Usage Error',
      message: `Git command usage error: ${error.message}`,
      type: 'error',
    };
  }

  // Configuration errors
  if (error.message.includes('not configured') || error.message.includes('user.name') || error.message.includes('user.email')) {
    return {
      title: 'Git Configuration Required',
      message: 'Git is not properly configured. Please set your Git username and email using: git config --global user.name "Your Name" and git config --global user.email "your.email@example.com"',
      type: 'warning',
    };
  }

  // Repository state errors
  if (error.message.includes('detached HEAD') || error.message.includes('detached head')) {
    return {
      title: 'Detached HEAD State',
      message: 'You are in a detached HEAD state. Consider creating a branch before committing.',
      type: 'warning',
    };
  }

  if (error.message.includes('unmerged files') || error.message.includes('unmerged')) {
    return {
      title: 'Unmerged Files',
      message: 'There are unmerged files in your working directory. Please resolve merge conflicts before committing.',
      type: 'warning',
    };
  }

  // Network/remote errors
  if (error.message.includes('could not read') || error.message.includes('unable to access')) {
    return {
      title: 'Network Error',
      message: 'Unable to access remote repository. Please check your internet connection and repository URL.',
      type: 'error',
    };
  }

  // Default error handling
  return {
    title: `${operation} Failed`,
    message: `Git command failed: ${error.message}${command ? ` [Command: ${command}]` : ''}${exitCode !== undefined ? ` (Exit code: ${exitCode})` : ''}`,
    type: 'error',
  };
};

/**
 * Format error for user display with appropriate detail level
 */
export const formatUserError = (error: unknown): string => {
  if (error instanceof TransactionError) {
    return `${error.operation}: ${error.message}${error.transactionId ? ` (ID: ${error.transactionId.substring(0, 8)})` : ''}`;
  }
  if (error instanceof FileSystemError) {
    return `${error.operation}: ${error.message}${error.filePath ? ` (File: ${error.filePath})` : ''}`;
  }
  if (error instanceof PersistenceError) {
    return `${error.operation}: ${error.message}${error.uuid ? ` (UUID: ${error.uuid.substring(0, 8)})` : ''}`;
  }
  if (error instanceof GitError) {
    const exitCodeInfo = error.exitCode !== undefined ? ` (Exit code: ${error.exitCode})` : '';
    const commandInfo = error.command ? ` [${error.command}]` : '';
    return `${error.operation}: ${error.message}${exitCodeInfo}${commandInfo}`;
  }
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
};