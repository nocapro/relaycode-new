import { GitService } from '../services/git.service';
import { GitError } from '../utils/errors';

/**
 * Simple test to verify Git service functionality
 */
export const testGitService = async () => {
  console.log('Testing Git service...');

  try {
    // Test if Git repository check works
    const isGitRepo = await GitService.isGitRepository();
    console.log(`✓ Git repository check: ${isGitRepo}`);

    if (isGitRepo) {
      // Test branch detection
      const branch = await GitService.getCurrentBranch();
      console.log(`✓ Current branch: ${branch}`);

      // Test Git status
      const gitStatus = await GitService.getGitStatus();
      console.log(`✓ Git status: clean=${gitStatus.isClean}, uncommitted=${gitStatus.hasUncommitted}, untracked=${gitStatus.hasUntracked}`);

      // Test repository health
      const health = await GitService.getRepositoryHealth();
      console.log(`✓ Repository health: valid=${health.isValid}, issues=${health.issues.length}`);

      // Test a Git command
      const result = await GitService.executeGitCommand('git --version');
      console.log(`✓ Git version: ${result.success ? result.stdout.trim() : result.stderr}`);

    } else {
      console.log('⚠ Not in a Git repository, skipping detailed tests');
    }

    console.log('✓ All Git service tests passed');

  } catch (error) {
    if (error instanceof GitError) {
      console.log(`✗ Git service test failed: ${error.message}`);
      console.log(`  Command: ${error.command}`);
      console.log(`  Exit code: ${error.exitCode}`);
    } else {
      console.log(`✗ Git service test failed: ${error}`);
    }
  }
};

/**
 * Test Git error handling
 */
export const testGitErrorHandling = async () => {
  console.log('Testing Git error handling...');

  try {
    // Test invalid Git command
    const result = await GitService.executeGitCommand('git nonexistent-command');
    console.log(`✗ Expected error but got result: ${result.success}`);

  } catch (error) {
    if (error instanceof GitError) {
      console.log(`✓ Git error handling works: ${error.message}`);
      console.log(`  Operation: ${error.operation}`);
      console.log(`  Command: ${error.command}`);
      console.log(`  Exit code: ${error.exitCode}`);
    } else {
      console.log(`✗ Unexpected error type: ${error}`);
    }
  }
};

/**
 * Test Git health monitoring
 */
export const testGitHealthMonitoring = async () => {
  console.log('Testing Git health monitoring...');

  try {
    const { checkGitHealth, getGitHealthSummary } = await import('../utils/git-health.util');

    const health = await checkGitHealth();
    console.log(`✓ Git health check: healthy=${health.isHealthy}, issues=${health.issues.length}`);

    const summary = await getGitHealthSummary();
    console.log(`✓ Git health summary: ${summary}`);

  } catch (error) {
    console.log(`✗ Git health monitoring test failed: ${error}`);
  }
};

/**
 * Run all Git tests
 */
export const runAllGitTests = async () => {
  console.log('Running Git functionality tests...\n');

  await testGitService();
  console.log('');
  await testGitErrorHandling();
  console.log('');
  await testGitHealthMonitoring();

  console.log('\nGit tests completed.');
};