import { GitService } from '../services/git.service';
import { LoggerService } from '../services/logger.service';

export interface GitHealthStatus {
  isHealthy: boolean;
  issues: string[];
  warnings: string[];
  branch?: string;
  isClean: boolean;
  hasUncommitted: boolean;
  hasUntracked: boolean;
  aheadCount?: number;
  behindCount?: number;
  lastCheck: number;
}

export class GitHealthMonitor {
  private static instance: GitHealthMonitor;
  private healthCache: GitHealthStatus | null = null;
  private cacheTimeout = 5000; // 5 seconds cache

  static getInstance(): GitHealthMonitor {
    if (!GitHealthMonitor.instance) {
      GitHealthMonitor.instance = new GitHealthMonitor();
    }
    return GitHealthMonitor.instance;
  }

  /**
   * Get current Git repository health status
   */
  async getHealthStatus(): Promise<GitHealthStatus> {
    const now = Date.now();

    // Use cached result if still valid
    if (this.healthCache && (now - this.healthCache.lastCheck) < this.cacheTimeout) {
      return this.healthCache;
    }

    try {
      LoggerService.debug('Checking Git repository health...');

      const health = await GitService.getRepositoryHealth();

      const result: GitHealthStatus = {
        isHealthy: health.isValid,
        issues: health.issues || [],
        warnings: [],
        branch: health.branch,
        isClean: health.isClean || false,
        hasUncommitted: health.hasUncommitted || false,
        hasUntracked: health.hasUntracked || false,
        aheadCount: health.aheadCount,
        behindCount: health.behindCount,
        lastCheck: now,
      };

      // Add additional warnings based on repository state
      if (health.branch === 'HEAD') {
        result.warnings.push('Detached HEAD state detected');
      }

      if (health.aheadCount && health.aheadCount > 0) {
        result.warnings.push(`Local branch is ${health.aheadCount} commit(s) ahead of upstream`);
      }

      if (health.behindCount && health.behindCount > 0) {
        result.warnings.push(`Local branch is ${health.behindCount} commit(s) behind upstream`);
      }

      this.healthCache = result;
      LoggerService.debug(`Git health check completed: ${result.isHealthy ? 'Healthy' : 'Issues found'}`);

      return result;
    } catch (error) {
      LoggerService.error(`Git health check failed: ${error}`);
      return {
        isHealthy: false,
        issues: ['Failed to check Git repository health'],
        warnings: [],
        isClean: false,
        hasUncommitted: false,
        hasUntracked: false,
        lastCheck: now,
      };
    }
  }

  /**
   * Get a summary of Git health for display purposes
   */
  async getHealthSummary(): Promise<string> {
    const health = await this.getHealthStatus();

    if (!health.isHealthy) {
      return `Git Issues: ${health.issues.length} problems detected`;
    }

    if (health.warnings.length > 0) {
      return `Git Warnings: ${health.warnings.length} issues`;
    }

    if (!health.isClean) {
      const issues = [];
      if (health.hasUncommitted) issues.push('uncommitted');
      if (health.hasUntracked) issues.push('untracked');
      return `Git: ${issues.join(', ')} files`;
    }

    return 'Git: Repository is clean';
  }

  /**
   * Check if Git operations are safe to perform
   */
  async canPerformGitOperations(): Promise<boolean> {
    const health = await this.getHealthStatus();
    return health.isHealthy && health.isClean;
  }

  /**
   * Clear the health cache (useful for manual refresh)
   */
  clearCache(): void {
    this.healthCache = null;
    LoggerService.debug('Git health cache cleared');
  }
}

/**
 * Utility function for quick health check
 */
export const checkGitHealth = async (): Promise<GitHealthStatus> => {
  return GitHealthMonitor.getInstance().getHealthStatus();
};

/**
 * Utility function for quick health summary
 */
export const getGitHealthSummary = async (): Promise<string> => {
  return GitHealthMonitor.getInstance().getHealthSummary();
};