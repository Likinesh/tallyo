import { describe, expect, it } from 'vitest';
import { DatabaseKeyError, createFixedClock } from '@tallyo/core';
import { SEED_CATEGORIES, createRepositories } from '@tallyo/db';
import { openNodeSqliteConnection } from '@tallyo/db/node';
import { createEncryptedBackup, restoreEncryptedBackup, verifyEncryptedBackup } from '../index.js';

describe('encrypted backup and restore (FR-10)', () => {
  it('exports an encrypted backup and restores identical data on a clean install', async () => {
    const sourceConn = await openNodeSqliteConnection(':memory:');
    const targetConn = await openNodeSqliteConnection(':memory:');

    try {
      const clock = createFixedClock(1765000000000);
      let seq = 0;
      const repos = createRepositories({
        db: sourceConn.db,
        clock,
        deviceId: '0192f0c4-0000-7000-8000-000000000001',
        generateId: () => `0192f0c4-0000-7000-8000-${String(++seq).padStart(12, '0')}`,
      });

      const acc = await repos.accounts.create({
        name: 'ICICI Salary',
        type: 'bank',
        openingBalanceMinor: 250000,
      });
      await repos.transactions.create({
        accountId: acc.id,
        categoryId: SEED_CATEGORIES[0]?.id ?? null,
        amountMinor: -75000,
        occurredOn: '2026-12-05',
        merchant: 'BigBasket',
      });
      await repos.goals.create({
        name: 'Emergency Fund',
        targetMinor: 10000000,
        savedMinor: 250000,
      });
      await repos.tags.create({ name: 'office' });
      await repos.budgets.upsert({
        categoryId: SEED_CATEGORIES[0]?.id ?? '',
        month: '2026-12',
        limitMinor: 100000,
        rollover: true,
      });

      // Pre-populate target DB with conflicting tag/budget IDs to ensure clean restore handles natural keys
      const preTargetRepos = createRepositories({
        db: targetConn.db,
        clock,
        deviceId: '0192f0c4-0000-7000-8000-000000000002',
        generateId: () => '0192f0c4-0000-7000-8000-888888888888',
      });
      await preTargetRepos.tags.create({ name: 'office' });

      const encryptedBytes = await createEncryptedBackup(sourceConn.db, 'correct-horse-battery');
      const rawText = new TextDecoder().decode(encryptedBytes);
      expect(rawText).not.toContain('ICICI Salary');
      expect(rawText).not.toContain('BigBasket');

      // Wrong passphrase fails cleanly
      await expect(
        restoreEncryptedBackup(targetConn.db, encryptedBytes, 'wrong-passphrase'),
      ).rejects.toThrow(DatabaseKeyError);

      // In-memory test restore verifies counts without modifying target DB
      const verified = await verifyEncryptedBackup(encryptedBytes, 'correct-horse-battery');
      expect(verified.accounts).toBe(1);
      expect(verified.transactions).toBe(1);
      expect(verified.exportedAt).toBeGreaterThan(0);

      // Correct passphrase restores all accounts, transactions, and goals identically
      const summary = await restoreEncryptedBackup(
        targetConn.db,
        encryptedBytes,
        'correct-horse-battery',
      );
      expect(summary.accounts).toBe(1);
      expect(summary.transactions).toBe(1);
      expect(summary.goals).toBe(1);

      const targetRepos = createRepositories({
        db: targetConn.db,
        clock,
        deviceId: '0192f0c4-0000-7000-8000-000000000002',
        generateId: () => '0192f0c4-0000-7000-8000-999999999999',
      });
      const restoredAccounts = await targetRepos.accounts.listWithBalances();
      expect(restoredAccounts).toHaveLength(1);
      expect(restoredAccounts[0]?.name).toBe('ICICI Salary');
      expect(restoredAccounts[0]?.balanceMinor).toBe(175000);
      expect(await targetRepos.goals.list()).toHaveLength(1);
    } finally {
      await sourceConn.close();
      await targetConn.close();
    }
  });
});
