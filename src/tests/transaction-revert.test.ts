/**
 * Integration test for transaction revert functionality
 * This test verifies that the revert logic works correctly with the new architecture
 */

import { describe, it, expect, beforeEach, afterEach } from '@jest/globals';
import { TransactionService } from '../services/transaction.service';
import { PersistenceService } from '../services/persistence.service';
import { FileSystemService } from '../services/fs.service';
import { v4 as uuidv4 } from 'uuid';
import { createHash } from 'crypto';

// Mock the file system operations
jest.mock('../services/fs.service');
jest.mock('../services/persistence.service');

describe('Transaction Revert Integration', () => {
    const mockTransactionId = uuidv4();
    const mockRevertTransactionId = uuidv4();

    beforeEach(() => {
        jest.clearAllMocks();
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    it('should successfully revert a transaction', async () => {
        // Mock state file for the transaction to revert
        const mockStateFile = {
            uuid: mockTransactionId,
            projectId: 'test-project',
            createdAt: new Date().toISOString(),
            gitCommitMsg: 'Test commit message',
            promptSummary: 'Test prompt',
            reasoning: ['Test reasoning'],
            operations: [
                {
                    type: 'write',
                    path: 'test-file.txt',
                    content: 'New content',
                },
            ],
            snapshot: {
                'test-file.txt': 'Original content',
            },
            approved: true,
            linesAdded: 5,
            linesRemoved: 2,
            linesDifference: 3,
        };

        // Mock persistence service methods
        (PersistenceService.readTransactionByUuid as jest.Mock).mockResolvedValue(mockStateFile);
        (PersistenceService.writeCommittedTransaction as jest.Mock).mockResolvedValue(undefined);
        (PersistenceService.updateStateFileStatus as jest.Mock).mockResolvedValue(undefined);

        // Mock file system operations
        (FileSystemService.createSnapshot as jest.Mock).mockResolvedValue({
            'test-file.txt': 'New content',
        });

        (FileSystemService.deleteFile as jest.Mock).mockResolvedValue(undefined);
        (FileSystemService.writeFileContent as jest.Mock).mockResolvedValue(undefined);

        // Mock applyOperationsCore to return success
        const mockApplyOperations = jest.fn().mockResolvedValue({
            success: true,
            newFileStates: new Map([['test-file.txt', 'Original content']]),
        });

        // Replace the core applyOperations temporarily
        const originalApplyOperations = require('relaycode-core').applyOperations;
        require('relaycode-core').applyOperations = mockApplyOperations;

        try {
            const result = await TransactionService.revertTransaction(mockTransactionId);

            expect(result.success).toBe(true);
            expect(result.revertTransactionId).toBeDefined();

            // Verify persistence operations were called
            expect(PersistenceService.readTransactionByUuid).toHaveBeenCalledWith(mockTransactionId);
            expect(PersistenceService.writeCommittedTransaction).toHaveBeenCalled();
            expect(PersistenceService.updateStateFileStatus).toHaveBeenCalledWith(mockTransactionId, 'REVERTED');

            // Verify file system operations were called
            expect(FileSystemService.createSnapshot).toHaveBeenCalled();
            expect(FileSystemService.writeFileContent).toHaveBeenCalledWith('test-file.txt', 'Original content');

        } finally {
            // Restore original function
            require('relaycode-core').applyOperations = originalApplyOperations;
        }
    });

    it('should handle invalid transaction ID', async () => {
        const result = await TransactionService.revertTransaction('invalid-uuid');

        expect(result.success).toBe(false);
        expect(result.error).toContain('Invalid transaction ID format');
    });

    it('should handle transaction not found', async () => {
        (PersistenceService.readTransactionByUuid as jest.Mock).mockResolvedValue(null);

        const result = await TransactionService.revertTransaction(mockTransactionId);

        expect(result.success).toBe(false);
        expect(result.error).toContain('not found');
    });

    it('should handle non-revertable transaction', async () => {
        const mockRevertStateFile = {
            uuid: mockTransactionId,
            projectId: 'test-project',
            createdAt: new Date().toISOString(),
            gitCommitMsg: 'Test revert',
            promptSummary: 'Reverting transaction',
            reasoning: ['Reverting transaction ' + uuidv4() + '.'],
            operations: [],
            snapshot: {},
            approved: true,
            linesAdded: 0,
            linesRemoved: 0,
            linesDifference: 0,
        };

        (PersistenceService.readTransactionByUuid as jest.Mock).mockResolvedValue(mockRevertStateFile);

        const result = await TransactionService.revertTransaction(mockTransactionId);

        expect(result.success).toBe(false);
        expect(result.error).toContain('cannot be reverted');
    });

    it('should handle file system errors gracefully', async () => {
        const mockStateFile = {
            uuid: mockTransactionId,
            projectId: 'test-project',
            createdAt: new Date().toISOString(),
            gitCommitMsg: 'Test commit message',
            promptSummary: 'Test prompt',
            reasoning: ['Test reasoning'],
            operations: [
                {
                    type: 'write',
                    path: 'test-file.txt',
                    content: 'New content',
                },
            ],
            snapshot: {
                'test-file.txt': 'Original content',
            },
            approved: true,
            linesAdded: 5,
            linesRemoved: 2,
            linesDifference: 3,
        };

        (PersistenceService.readTransactionByUuid as jest.Mock).mockResolvedValue(mockStateFile);
        (PersistenceService.writeCommittedTransaction as jest.Mock).mockResolvedValue(undefined);
        (PersistenceService.updateStateFileStatus as jest.Mock).mockResolvedValue(undefined);

        // Mock file system to throw an error
        (FileSystemService.createSnapshot as jest.Mock).mockRejectedValue(new Error('File system error'));

        const result = await TransactionService.revertTransaction(mockTransactionId);

        expect(result.success).toBe(false);
        expect(result.error).toContain('Failed to create file snapshot');
    });
});

describe('Revert Detection and Filtering', () => {
    it('should detect revert transactions correctly', () => {
        const revertTransaction = {
            reasoning: ['Reverting transaction abc123.', 'Original reasoning'],
        };

        const nonRevertTransaction = {
            reasoning: ['Normal transaction reasoning'],
        };

        expect(TransactionService.isRevertTransaction(revertTransaction)).toBe(true);
        expect(TransactionService.isRevertTransaction(nonRevertTransaction)).toBe(false);
    });

    it('should extract reverted transaction UUID correctly', () => {
        const revertedUuid = 'abc123-def456';
        const revertTransaction = {
            reasoning: [`Reverting transaction ${revertedUuid}.`, 'Original reasoning'],
        };

        expect(TransactionService.getRevertedTransactionUuid(revertTransaction)).toBe(revertedUuid);
    });

    it('should handle revert transaction with no match', () => {
        const nonRevertTransaction = {
            reasoning: ['Normal transaction reasoning'],
        };

        expect(TransactionService.getRevertedTransactionUuid(nonRevertTransaction)).toBe(null);
    });
});

describe('Bulk Revert Operations', () => {
    it('should handle mixed success and failure scenarios', async () => {
        const validTransactionId = uuidv4();
        const invalidTransactionId = 'invalid-uuid';

        // Mock successful transaction
        (PersistenceService.readTransactionByUuid as jest.Mock)
            .mockResolvedValueOnce({
                uuid: validTransactionId,
                projectId: 'test-project',
                createdAt: new Date().toISOString(),
                gitCommitMsg: 'Test commit message',
                promptSummary: 'Test prompt',
                reasoning: ['Test reasoning'],
                operations: [{ type: 'write', path: 'test.txt', content: 'content' }],
                snapshot: { 'test.txt': 'original' },
                approved: true,
                linesAdded: 1,
                linesRemoved: 0,
                linesDifference: 1,
            })
            .mockResolvedValueOnce(null); // For invalid ID

        (PersistenceService.writeCommittedTransaction as jest.Mock).mockResolvedValue(undefined);
        (PersistenceService.updateStateFileStatus as jest.Mock).mockResolvedValue(undefined);

        (FileSystemService.createSnapshot as jest.Mock).mockResolvedValue({ 'test.txt': 'content' });
        (FileSystemService.writeFileContent as jest.Mock).mockResolvedValue(undefined);

        const mockApplyOperations = jest.fn().mockResolvedValue({
            success: true,
            newFileStates: new Map([['test.txt', 'original']]),
        });

        const originalApplyOperations = require('relaycode-core').applyOperations;
        require('relaycode-core').applyOperations = mockApplyOperations;

        try {
            const result1 = await TransactionService.revertTransaction(validTransactionId);
            const result2 = await TransactionService.revertTransaction(invalidTransactionId);

            expect(result1.success).toBe(true);
            expect(result2.success).toBe(false);
            expect(result2.error).toContain('Invalid transaction ID format');

        } finally {
            require('relaycode-core').applyOperations = originalApplyOperations;
        }
    });
});