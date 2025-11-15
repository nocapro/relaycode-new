import { GitService } from '../services/git.service';
import { GitError } from '../utils/errors';

/**
 * Simple test to verify Git service functionality
 */
export const testGitService = async () => {
  try {
    // Test if Git repository check works
    const isGitRepo = await GitService.isGitRepository();

    if (isGitRepo) {
      // Test branch detection
      const branch = await GitService.getCurrentBranch();
      expect(branch).toBeDefined();

      // Test Git status
      const gitStatus = await GitService.getGitStatus();
      expect(gitStatus).toHaveProperty('isClean');
      expect(gitStatus).toHaveProperty('hasUncommitted');
      expect(gitStatus).toHaveProperty('hasUntracked');

      // Test repository health
      const health = await GitService.getRepositoryHealth();
      expect(health).toHaveProperty('isValid');
      expect(health).toHaveProperty('issues');

      // Test a Git command
      const result = await GitService.executeGitCommand('git --version');
      expect(result).toHaveProperty('success');
    }

  } catch (error) {
    if (error instanceof GitError) {
      throw new Error(`Git service test failed: ${error.message}`);
    } else {
      throw new Error(`Git service test failed: ${error}`);
    }
  }
};

/**
 * Test Git error handling
 */
export const testGitErrorHandling = async () => {
  try {
    // Test invalid Git command
    const result = await GitService.executeGitCommand('git nonexistent-command');

    // This should not reach here as the command should fail
    throw new Error('Expected Git error but command succeeded');

  } catch (error) {
    if (error instanceof GitError) {
      expect(error).toBeInstanceOf(GitError);
      expect(error).toHaveProperty('message');
      expect(error).toHaveProperty('operation');
      expect(error).toHaveProperty('command');
      expect(error).toHaveProperty('exitCode');
    } else {
      throw new Error(`Unexpected error type: ${error}`);
    }
  }
};

/**
 * Test Git health monitoring
 */
export const testGitHealthMonitoring = async () => {
  try {
    const { checkGitHealth, getGitHealthSummary } = await import('../utils/git-health.util');

    const health = await checkGitHealth();
    expect(health).toHaveProperty('isHealthy');
    expect(health).toHaveProperty('issues');

    const summary = await getGitHealthSummary();
    expect(typeof summary).toBe('string');

  } catch (error) {
    throw new Error(`Git health monitoring test failed: ${error}`);
  }
};

/**
 * Run all Git tests
 */
export const runAllGitTests = async () => {
  await testGitService();
  await testGitErrorHandling();
  await testGitHealthMonitoring();
};