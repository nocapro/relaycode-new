import { ShellService } from './shell.service';
import { LoggerService } from './logger.service';
import { GitError, formatUserError } from '../utils/errors';

/**
 * Service for Git operations and repository management
 */
export class GitService {
  /**
   * Check if the current directory is a Git repository
   */
  static async isGitRepository(cwd: string = process.cwd()): Promise<boolean> {
    try {
      const result = await ShellService.executeShellCommand('git rev-parse --is-inside-work-tree', cwd);
      return result.exitCode === 0;
    } catch (error) {
      LoggerService.debug(`Git repository check failed: ${formatUserError(error)}`);
      return false;
    }
  }

  /**
   * Get the current Git branch name
   */
  static async getCurrentBranch(cwd: string = process.cwd()): Promise<string | null> {
    try {
      const result = await ShellService.executeShellCommand('git rev-parse --abbrev-ref HEAD', cwd);

      if (result.exitCode === 0) {
        return result.stdout.trim();
      } else {
        LoggerService.debug(`Failed to get Git branch: ${result.stderr}`);
        return null;
      }
    } catch (error) {
      LoggerService.debug(`Git branch check failed: ${formatUserError(error)}`);
      return null;
    }
  }

  /**
   * Get Git status information
   */
  static async getGitStatus(cwd: string = process.cwd()): Promise<{
    isClean: boolean;
    hasUncommitted: boolean;
    hasUntracked: boolean;
    branch: string | null;
  }> {
    const result = {
      isClean: false,
      hasUncommitted: false,
      hasUntracked: false,
      branch: null as string | null,
    };

    try {
      // Get current branch
      result.branch = await GitService.getCurrentBranch(cwd);

      // Get git status
      const statusResult = await ShellService.executeShellCommand('git status --porcelain', cwd);

      if (statusResult.exitCode === 0) {
        const statusOutput = statusResult.stdout;
        const lines = statusOutput.split('\n').filter(line => line.trim());

        result.hasUncommitted = lines.some(line =>
          line.startsWith('M') || line.startsWith('A') || line.startsWith('D') || line.startsWith('R'),
        );
        result.hasUntracked = lines.some(line => line.startsWith('??'));

        result.isClean = !result.hasUncommitted && !result.hasUntracked;
      } else {
        LoggerService.debug(`Git status check failed: ${statusResult.stderr}`);
      }
    } catch (error) {
      LoggerService.debug(`Git status retrieval failed: ${formatUserError(error)}`);
    }

    return result;
  }

  /**
   * Check if Git is properly configured
   */
  static async isGitConfigured(cwd: string = process.cwd()): Promise<{
    isConfigured: boolean;
    userName?: string;
    userEmail?: string;
    missing?: string[];
  }> {
    const result = {
      isConfigured: true,
      userName: undefined as string | undefined,
      userEmail: undefined as string | undefined,
      missing: [] as string[],
    };

    try {
      // Check user.name
      const nameResult = await ShellService.executeShellCommand('git config user.name', cwd);
      if (nameResult.exitCode === 0) {
        result.userName = nameResult.stdout.trim();
      } else {
        result.missing.push('user.name');
        result.isConfigured = false;
      }

      // Check user.email
      const emailResult = await ShellService.executeShellCommand('git config user.email', cwd);
      if (emailResult.exitCode === 0) {
        result.userEmail = emailResult.stdout.trim();
      } else {
        result.missing.push('user.email');
        result.isConfigured = false;
      }
    } catch (error) {
      LoggerService.debug(`Git configuration check failed: ${formatUserError(error)}`);
      result.isConfigured = false;
    }

    return result;
  }

  /**
   * Get comprehensive Git repository health information
   */
  static async getRepositoryHealth(cwd: string = process.cwd()): Promise<{
    isValid: boolean;
    issues: string[];
    branch?: string;
    isClean?: boolean;
    hasUncommitted?: boolean;
    hasUntracked?: boolean;
    isGitRepository?: boolean;
    isConfigured?: boolean;
    userName?: string;
    userEmail?: string;
    aheadCount?: number;
    behindCount?: number;
  }> {
    const result = {
      isValid: true,
      issues: [] as string[],
      branch: undefined as string | undefined,
      isClean: undefined as boolean | undefined,
      hasUncommitted: undefined as boolean | undefined,
      hasUntracked: undefined as boolean | undefined,
      isGitRepository: undefined as boolean | undefined,
      isConfigured: undefined as boolean | undefined,
      userName: undefined as string | undefined,
      userEmail: undefined as string | undefined,
      aheadCount: undefined as number | undefined,
      behindCount: undefined as number | undefined,
    };

    try {
      // Check if it's a Git repository
      result.isGitRepository = await this.isGitRepository(cwd);
      if (!result.isGitRepository) {
        result.issues.push('Not in a Git repository');
        result.isValid = false;
        return result;
      }

      // Get Git status
      const gitStatus = await this.getGitStatus(cwd);
      result.branch = gitStatus.branch || undefined;
      result.isClean = gitStatus.isClean;
      result.hasUncommitted = gitStatus.hasUncommitted;
      result.hasUntracked = gitStatus.hasUntracked;

      // Check Git configuration
      const gitConfig = await this.isGitConfigured(cwd);
      result.isConfigured = gitConfig.isConfigured;
      result.userName = gitConfig.userName;
      result.userEmail = gitConfig.userEmail;

      // Check branch status (ahead/behind)
      if (gitStatus.branch && gitStatus.branch !== 'HEAD') {
        try {
          const branchResult = await ShellService.executeShellCommand(`git rev-list --left-right --count ${gitStatus.branch}...@{upstream}`, cwd);
          if (branchResult.exitCode === 0) {
            const [behind, ahead] = branchResult.stdout.trim().split('\t').map(Number);
            result.aheadCount = ahead;
            result.behindCount = behind;
          }
        } catch (error) {
          LoggerService.debug(`Branch status check failed: ${formatUserError(error)}`);
        }
      }

      // Validate repository health
      if (!gitStatus.isClean) {
        if (gitStatus.hasUncommitted) {
          result.issues.push('Repository has uncommitted changes');
        }
        if (gitStatus.hasUntracked) {
          result.issues.push('Repository has untracked files');
        }
      }

      if (!gitConfig.isConfigured && gitConfig.missing) {
        result.issues.push(`Git not configured: missing ${gitConfig.missing.join(', ')}`);
      }

      if (!gitStatus.branch) {
        result.issues.push('Unable to determine current branch');
      }

      // Check for detached HEAD
      if (gitStatus.branch === 'HEAD') {
        result.issues.push('Repository is in detached HEAD state');
      }

      result.isValid = result.issues.length === 0;
    } catch (error) {
      LoggerService.error(`Git repository health check failed: ${formatUserError(error)}`);
      result.issues.push(`Git validation failed: ${formatUserError(error)}`);
      result.isValid = false;
    }

    return result;
  }

  /**
   * Validate Git repository health (legacy method for backward compatibility)
   */
  static async validateGitRepository(cwd: string = process.cwd()): Promise<{
    isValid: boolean;
    issues: string[];
    branch?: string;
    isClean?: boolean;
  }> {
    const health = await this.getRepositoryHealth(cwd);
    return {
      isValid: health.isValid,
      issues: health.issues,
      branch: health.branch,
      isClean: health.isClean,
    };
  }

  /**
   * Execute a Git command with proper error handling
   */
  static async executeGitCommand(command: string, cwd: string = process.cwd()): Promise<{
    success: boolean;
    stdout: string;
    stderr: string;
    exitCode: number;
    error?: GitError;
  }> {
    try {
      const result = await ShellService.executeShellCommand(command, cwd);

      if (result.exitCode === 0) {
        return {
          success: true,
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
        };
      } else {
        const error = new GitError(
          `Git command failed: ${result.stderr || 'Unknown error'}`,
          'executeGitCommand',
          command,
          undefined,
          result.exitCode,
        );

        return {
          success: false,
          stdout: result.stdout,
          stderr: result.stderr,
          exitCode: result.exitCode,
          error,
        };
      }
    } catch (error) {
      const gitError = new GitError(
        `Git command execution failed: ${formatUserError(error)}`,
        'executeGitCommand',
        command,
        error instanceof Error ? error : undefined,
      );

      return {
        success: false,
        stdout: '',
        stderr: error instanceof Error ? error.message : String(error),
        exitCode: 1,
        error: gitError,
      };
    }
  }
}

export const gitService = GitService;