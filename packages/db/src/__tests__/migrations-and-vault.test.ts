import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { DatabaseKeyError, createFixedClock } from '@tallyo/core';
import {
  ALL_SQLITE_MIGRATIONS,
  CATEGORY_MASTER,
  SQLITE_MIGRATION_0001,
  createRepositories,
  runSqliteMigrations,
} from '../index.js';
import {
  createMemoryKeychainProvider,
  openEncryptedSqliteVault,
  openNodeSqliteConnection,
} from '../node.js';

const tempDirs: string[] = [];

afterEach(() => {
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop();
    if (dir) {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

describe('SQLite migrations and encrypted vault', () => {
  it('applies migration 0001 to empty DB with all tables, indexes, constraints, and seed categories', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const tables = conn.raw
        .prepare(`SELECT name FROM sqlite_master WHERE type='table' ORDER BY name`)
        .all() as { name: string }[];
      const tableNames = new Set(tables.map((t) => t.name));

      for (const expected of [
        'accounts',
        'categories',
        'transaction_groups',
        'housing_agreements',
        'housing_charge_definitions',
        'housing_meter_readings',
        'housing_bills',
        'housing_bill_items',
        'housing_payments',
        'housing_payment_allocations',
        'housing_deposits',
        'transactions',
        'tags',
        'transaction_tags',
        'budgets',
        'recurring_rules',
        'goals',
        'merchant_rules',
        'change_log',
        'sync_state',
        'settings',
        'receipt_attachments',
      ]) {
        expect(tableNames.has(expected)).toBe(true);
      }

      const indexes = conn.raw
        .prepare(`SELECT name FROM sqlite_master WHERE type='index'`)
        .all() as { name: string }[];
      const indexNames = new Set(indexes.map((i) => i.name));
      expect(indexNames.has('idx_tx_date')).toBe(true);
      expect(indexNames.has('idx_tx_account_date')).toBe(true);
      expect(indexNames.has('idx_tx_category_date')).toBe(true);
      expect(indexNames.has('idx_tx_report_date')).toBe(true);
      expect(indexNames.has('idx_tx_split_group')).toBe(true);

      const catCount = conn.raw.prepare(`SELECT count(*) as cnt FROM categories`).get() as {
        cnt: number;
      };
      expect(catCount.cnt).toBe(45);
      expect(CATEGORY_MASTER).toHaveLength(45);
      const systemCount = conn.raw
        .prepare(`SELECT count(*) as cnt FROM categories WHERE is_system = 1`)
        .get() as { cnt: number };
      expect(systemCount.cnt).toBe(45);

      // Verify CHECK constraint rejects invalid account type
      expect(() => {
        conn.raw
          .prepare(
            `INSERT INTO accounts (id, name, type, updated_at, device_id) VALUES ('bad', 'Bad', 'crypto', 1, 'dev')`,
          )
          .run();
      }).toThrow();

      // Re-running migrations is idempotent
      const secondRun = await conn.migrate();
      expect(secondRun).toEqual([]);
    } finally {
      await conn.close();
    }
  });

  it('upgrades a v1 database fixture cleanly to v2', async () => {
    const conn = await openNodeSqliteConnection(':memory:', { migrate: false });
    try {
      const v1Applied = await runSqliteMigrations(conn.executor, [SQLITE_MIGRATION_0001], 1000);
      expect(v1Applied).toEqual([1]);
      conn.raw
        .prepare(
          `INSERT INTO categories (id,name,parent_id,kind,icon,color,updated_at,device_id) VALUES ('custom-category','Personal Label',NULL,'expense',NULL,NULL,1000,'custom-device')`,
        )
        .run();

      const v2Applied = await conn.migrate();
      expect(v2Applied).toEqual([2, 3, 4, 5, 6, 7]);

      const indexes = conn.raw
        .prepare(`SELECT name FROM sqlite_master WHERE type='index' AND name='idx_tx_report_date'`)
        .all() as { name: string }[];
      expect(indexes).toHaveLength(1);
      const preservedCustom = conn.raw
        .prepare('SELECT name, is_system, deleted_at FROM categories WHERE id = ?')
        .get('custom-category') as { name: string; is_system: number; deleted_at: number | null };
      expect(preservedCustom).toEqual({ name: 'Personal Label', is_system: 0, deleted_at: null });
      const renamedLegacy = conn.raw
        .prepare('SELECT name FROM categories WHERE id = ?')
        .get('0192f0c4-0000-7000-8000-000000000101') as { name: string };
      expect(renamedLegacy.name).toBe('Food & Dining');
    } finally {
      await conn.close();
    }
  });

  it('consolidates v6 categories to v7, remapping transactions, duplicate budgets, and custom sub-categories', async () => {
    const conn = await openNodeSqliteConnection(':memory:', { migrate: false });
    try {
      const preV7 = ALL_SQLITE_MIGRATIONS.filter((m) => m.version < 7);
      await runSqliteMigrations(conn.executor, preV7, 1000);
      conn.raw
        .prepare(
          `INSERT INTO accounts (id,name,type,updated_at,device_id) VALUES ('acc-1','Cash','cash',1000,'dev-1')`,
        )
        .run();
      // Insert retired built-in categories that v4/sync previously seeded (including is_system=1 children under retired parents)
      conn.raw
        .prepare(
          `INSERT OR IGNORE INTO categories (id,name,parent_id,kind,is_system,updated_at,device_id) VALUES
            ('0192f0c4-0000-7000-8000-000000000309','Breakfast','0192f0c4-0000-7000-8000-000000000101','expense',1,1000,'dev-1'),
            ('0192f0c4-0000-7000-8000-000000000310','Lunch','0192f0c4-0000-7000-8000-000000000101','expense',1,1000,'dev-1'),
            ('0192f0c4-0000-7000-8000-000000000110','Education & Learning',NULL,'expense',1,1000,'dev-1'),
            ('0192f0c4-0000-7000-8000-000000000372','Tuition & Fees','0192f0c4-0000-7000-8000-000000000110','expense',1,1000,'dev-1'),
            ('0192f0c4-0000-7000-8000-000000000205','Gifts Received',NULL,'income',1,1000,'dev-1'),
            ('custom-gift-sub','Wedding Gift','0192f0c4-0000-7000-8000-000000000205','income',0,1000,'dev-1'),
            ('custom-edu-sub','AI Workshops','0192f0c4-0000-7000-8000-000000000110','expense',0,1000,'dev-1')`,
        )
        .run();
      conn.raw
        .prepare(
          `INSERT INTO transactions (id,account_id,category_id,amount_minor,occurred_on,updated_at,device_id)
           VALUES ('tx-1','acc-1','0192f0c4-0000-7000-8000-000000000309',-15000,'2026-12-01',1000,'dev-1')`,
        )
        .run();
      conn.raw
        .prepare(
          `INSERT INTO budgets (id,category_id,month,limit_minor,updated_at,device_id) VALUES
            ('b-1','0192f0c4-0000-7000-8000-000000000309','2026-12',300000,1000,'dev-1'),
            ('b-2','0192f0c4-0000-7000-8000-000000000310','2026-12',200000,1000,'dev-1')`,
        )
        .run();

      const applied = await conn.migrate();
      expect(applied).toEqual([7]);

      const txRow = conn.raw
        .prepare('SELECT category_id FROM transactions WHERE id = ?')
        .get('tx-1') as { category_id: string };
      expect(txRow.category_id).toBe('0192f0c4-0000-7000-8000-000000000315');

      const budgetRows = conn.raw
        .prepare('SELECT category_id FROM budgets WHERE month = ?')
        .all('2026-12') as { category_id: string }[];
      expect(budgetRows).toEqual([{ category_id: '0192f0c4-0000-7000-8000-000000000315' }]);

      const customSub = conn.raw
        .prepare('SELECT parent_id FROM categories WHERE id = ?')
        .get('custom-edu-sub') as { parent_id: string };
      expect(customSub.parent_id).toBe('0192f0c4-0000-7000-8000-000000000111');

      const customGiftSub = conn.raw
        .prepare('SELECT parent_id FROM categories WHERE id = ?')
        .get('custom-gift-sub') as { parent_id: string };
      expect(customGiftSub.parent_id).toBe('0192f0c4-0000-7000-8000-000000000204');
    } finally {
      await conn.close();
    }
  });

  it('encrypts local SQLite vault on disk and reports key loss clearly', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'tallyo-vault-'));
    tempDirs.push(dir);
    const vaultPath = join(dir, 'tallyo.vault');
    const keychain = createMemoryKeychainProvider();
    const clock = createFixedClock(1765000000000);
    let seq = 0;

    const vault1 = await openEncryptedSqliteVault(vaultPath, keychain);
    const repos1 = createRepositories({
      db: vault1.db,
      clock,
      deviceId: '0192f0c4-0000-7000-8000-000000000001',
      generateId: () => `0192f0c4-0000-7000-8000-${String(++seq).padStart(12, '0')}`,
    });

    await repos1.accounts.create({
      name: 'Secret HDFC Account',
      type: 'bank',
      openingBalanceMinor: 987654,
    });
    const receiptAccount = await repos1.accounts.create({ name: 'Receipt Account', type: 'cash' });
    const receiptTx = await repos1.transactions.create({
      accountId: receiptAccount.id,
      amountMinor: -2500,
      occurredOn: '2026-12-09',
      merchant: 'Receipt Merchant',
    });
    await repos1.receipts.save({
      id: 'receipt-1',
      transactionId: receiptTx.id,
      localPath: 'vault://receipt',
      imageBytes: 'c2Vuc2l0aXZlLWltYWdlLWJ5dGVz',
      thumbnailDataUrl: null,
      extractedText: 'Receipt Merchant INR 25',
      createdAt: 1765000000000,
    });
    await vault1.close();

    // Raw file on disk must NOT contain SQLite header or plaintext account name
    const rawBytes = readFileSync(vaultPath);
    expect(rawBytes.subarray(0, 13).toString('utf8')).toBe('TALLYO_ENC_V2');
    expect(rawBytes.toString('utf8')).not.toContain('SQLite format 3');
    expect(rawBytes.toString('utf8')).not.toContain('Secret HDFC Account');
    expect(rawBytes.toString('utf8')).not.toContain('c2Vuc2l0aXZlLWltYWdlLWJ5dGVz');

    // Reopen with valid keychain key succeeds and preserves data
    const vault2 = await openEncryptedSqliteVault(vaultPath, keychain);
    const repos2 = createRepositories({
      db: vault2.db,
      clock,
      deviceId: '0192f0c4-0000-7000-8000-000000000001',
      generateId: () => `0192f0c4-0000-7000-8000-${String(++seq).padStart(12, '0')}`,
    });
    const accounts = await repos2.accounts.listWithBalances();
    expect(accounts).toHaveLength(2);
    const secretAccount = accounts.find((account) => account.name === 'Secret HDFC Account');
    expect(secretAccount?.balanceMinor).toBe(987654);
    const attachment = await repos2.receipts.getByTransactionId(receiptTx.id);
    expect(attachment?.imageBytes).toBe('c2Vuc2l0aXZlLWltYWdlLWJ5dGVz');
    await vault2.close();

    // Wrong key throws DatabaseKeyError with recovery guidance
    const wrongKeychain = createMemoryKeychainProvider({
      'tallyo.local_db.master_key': '00'.repeat(32),
    });
    await expect(openEncryptedSqliteVault(vaultPath, wrongKeychain)).rejects.toThrow(
      DatabaseKeyError,
    );

    // Missing key throws DatabaseKeyError with clear recovery message
    await keychain.deleteKey('tallyo.local_db.master_key');
    await expect(openEncryptedSqliteVault(vaultPath, keychain)).rejects.toThrow(
      /encryption key was not found/i,
    );

    // Corrupted ciphertext fails cleanly
    const corruptPath = join(dir, 'corrupt.vault');
    writeFileSync(corruptPath, Buffer.from('TALLYO_ENC_V2\0\0\0invalid-ciphertext'));
    const corruptKeychain = createMemoryKeychainProvider({
      'tallyo.local_db.master_key': '11'.repeat(32),
    });
    await expect(openEncryptedSqliteVault(corruptPath, corruptKeychain)).rejects.toThrow(
      DatabaseKeyError,
    );
  });
});
