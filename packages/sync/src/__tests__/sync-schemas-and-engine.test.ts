import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import fc from 'fast-check';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createFixedClock } from '@tallyo/core';
import {
  PG_MIGRATION_0001_SQL,
  PG_MIGRATION_0002_SQL,
  PG_MIGRATION_0003_SQL,
  SEED_CATEGORIES,
  createRepositories,
  pgSchema,
  pgUsersTable,
} from '@tallyo/db';
import { openNodeSqliteConnection } from '@tallyo/db/node';
import {
  ChangeRecordSchema,
  PushRequestSchema,
  SyncClient,
  createInProcessSyncTransport,
  getBackoffDelayMs,
  processPull,
  processPushBatch,
  processSnapshot,
  shouldSkipAutoSync,
} from '../index.js';

let sharedPglite: PGlite;
let sharedPgDb: ReturnType<typeof drizzle<typeof pgSchema>>;

async function resetServerDb() {
  await sharedPglite.exec(
    'TRUNCATE TABLE server_changes, transaction_tags, tags, transactions, recurring_rules, budgets, goals, merchant_rules, categories, accounts, devices, sessions, verifications, users RESTART IDENTITY CASCADE;',
  );
  await sharedPgDb.insert(pgUsersTable).values({
    id: 'user-1',
    email: 'user1@example.com',
    name: 'User One',
  });
  return { pglite: sharedPglite, pgDb: sharedPgDb };
}

describe('sync schemas, push/pull server, and two-device convergence', () => {
  beforeAll(async () => {
    sharedPglite = new PGlite();
    await sharedPglite.exec(PG_MIGRATION_0001_SQL);
    await sharedPglite.exec(PG_MIGRATION_0002_SQL);
    await sharedPglite.exec(PG_MIGRATION_0003_SQL);
    sharedPgDb = drizzle(sharedPglite, { schema: pgSchema });
  }, 30_000);

  afterAll(async () => {
    await sharedPglite.close();
  });

  beforeEach(async () => {
    await resetServerDb();
  });
  it('validates change records and push batch limits with Zod', () => {
    const valid = ChangeRecordSchema.safeParse({
      table: 'transactions',
      rowId: '0192f0c4-7b1e-7c3a-9d52-0a1b2c3d4e5f',
      op: 'upsert',
      version: 1,
      updatedAt: 1765100000000,
      deviceId: '0192f0c4-0000-7000-8000-000000000001',
      data: {
        accountId: '0192f0c4-0000-7000-8000-000000000010',
        amountMinor: -45000,
        currency: 'INR',
        occurredOn: '2026-12-06',
        merchant: 'Swiggy',
      },
    });
    expect(valid.success).toBe(true);

    const oversized = Array.from({ length: 501 }, () => valid.data);
    expect(PushRequestSchema.safeParse({ changes: oversized }).success).toBe(false);
  });

  it('handles idempotent duplicate push batches without duplicating server_changes', async () => {
    const pgDb = sharedPgDb;
    {
      const deviceA = '0192f0c4-0000-7000-8000-0000000000a1';
      const accId = '0192f0c4-0000-7000-8000-000000000101';

      const batch = [
        {
          table: 'accounts' as const,
          rowId: accId,
          op: 'upsert' as const,
          version: 1,
          updatedAt: 1765100000000,
          deviceId: deviceA,
          data: {
            name: 'HDFC',
            type: 'bank',
            currency: 'INR',
            openingBalanceMinor: 100000,
            archived: false,
          },
        },
      ];

      const res1 = await processPushBatch({
        db: pgDb,
        userId: 'user-1',
        deviceId: deviceA,
        changes: batch,
      });
      expect(res1.accepted).toEqual([accId]);
      expect(res1.rejected).toEqual([]);
      expect(res1.serverSeq).toBe(1);
      expect(res1.conflictsResolved).toBe(0);

      // Resending exact same batch is idempotent and does not increment serverSeq
      const res2 = await processPushBatch({
        db: pgDb,
        userId: 'user-1',
        deviceId: deviceA,
        changes: batch,
      });
      expect(res2.accepted).toEqual([accId]);
      expect(res2.rejected).toEqual([]);
      expect(res2.serverSeq).toBe(1);
      expect(res2.conflictsResolved).toBe(0);

      const staleChange = batch[0];
      if (!staleChange) throw new Error('Expected the account fixture change');
      const stale = await processPushBatch({
        db: pgDb,
        userId: 'user-1',
        deviceId: '0192f0c4-0000-7000-8000-0000000000b1',
        changes: [
          {
            ...staleChange,
            deviceId: '0192f0c4-0000-7000-8000-0000000000b1',
            updatedAt: 1765000000000,
          },
        ],
      });
      expect(stale.accepted).toEqual([accId]);
      expect(stale.conflictsResolved).toBe(1);
    }
  }, 20_000);

  it('pages pull responses over 1,200 changes excluding requesting device', async () => {
    const pgDb = sharedPgDb;
    {
      const deviceA = '0192f0c4-0000-7000-8000-0000000000a1';
      const deviceB = '0192f0c4-0000-7000-8000-0000000000b1';

      // Push 1,250 account changes in 3 batches from device A
      for (let batchIdx = 0; batchIdx < 3; batchIdx++) {
        const count = batchIdx < 2 ? 500 : 250;
        const changes = Array.from({ length: count }, (_, i) => {
          const n = batchIdx * 500 + i + 1;
          return {
            table: 'accounts' as const,
            rowId: `0192f0c4-0000-7000-8000-${String(n).padStart(12, '0')}`,
            op: 'upsert' as const,
            version: 1,
            updatedAt: 1765100000000 + n,
            deviceId: deviceA,
            data: {
              name: `Acc ${n}`,
              type: 'cash',
              currency: 'INR',
              openingBalanceMinor: n,
              archived: false,
            },
          };
        });
        await processPushBatch({ db: pgDb, userId: 'user-1', deviceId: deviceA, changes });
      }

      // Device A pulling sees 0 changes (own device excluded)
      const pullA = await processPull({
        db: pgDb,
        userId: 'user-1',
        deviceId: deviceA,
        cursor: 0,
        limit: 500,
      });
      expect(pullA.changes).toHaveLength(0);
      expect(pullA.hasMore).toBe(false);

      // Device B pages through all 1,250 changes across 3 pulls (500 + 500 + 250)
      const collected: string[] = [];
      let cursor = 0;
      let hasMore = true;
      let pages = 0;
      while (hasMore) {
        const page = await processPull({
          db: pgDb,
          userId: 'user-1',
          deviceId: deviceB,
          cursor,
          limit: 500,
        });
        collected.push(...page.changes.map((c) => c.rowId));
        cursor = page.nextCursor;
        hasMore = page.hasMore;
        pages++;
      }

      expect(pages).toBe(3);
      expect(collected).toHaveLength(1250);
    }
  }, 30_000);

  it('converges two offline devices after simultaneous conflicting edits (newer wins)', async () => {
    const pgDb = sharedPgDb;
    const connA = await openNodeSqliteConnection(':memory:');
    const connB = await openNodeSqliteConnection(':memory:');

    try {
      const deviceA = '0192f0c4-0000-7000-8000-0000000000a1';
      const deviceB = '0192f0c4-0000-7000-8000-0000000000b1';
      let clockA = 1765100000000;
      let clockB = 1765100000000;
      let seqA = 0;
      let seqB = 0;

      const reposA = createRepositories({
        db: connA.db,
        clock: { now: () => clockA, today: () => createFixedClock(clockA).today() },
        deviceId: deviceA,
        generateId: () => `0192f0c4-0001-7000-8000-${String(++seqA).padStart(12, '0')}`,
      });
      const reposB = createRepositories({
        db: connB.db,
        clock: { now: () => clockB, today: () => createFixedClock(clockB).today() },
        deviceId: deviceB,
        generateId: () => `0192f0c4-0002-7000-8000-${String(++seqB).padStart(12, '0')}`,
      });

      const syncA = new SyncClient({
        db: connA.db,
        deviceId: deviceA,
        transport: createInProcessSyncTransport({ db: pgDb, userId: 'user-1', deviceId: deviceA }),
      });
      const syncB = new SyncClient({
        db: connB.db,
        deviceId: deviceB,
        transport: createInProcessSyncTransport({ db: pgDb, userId: 'user-1', deviceId: deviceB }),
      });

      // Device A creates an account and a transaction, syncs to server, then B pulls
      const acc = await reposA.accounts.create({
        name: 'Shared HDFC',
        type: 'bank',
        openingBalanceMinor: 100000,
      });
      const tx = await reposA.transactions.create({
        accountId: acc.id,
        categoryId: SEED_CATEGORIES[0]?.id ?? null,
        amountMinor: -30000,
        occurredOn: '2026-12-05',
        merchant: 'Swiggy',
      });
      await syncA.syncNow();
      await syncB.syncNow();

      // Both devices go offline and edit the SAME transaction simultaneously:
      // Device A edits at t = +10s (-400 INR), Device B edits later at t = +20s (-550 INR)
      clockA += 10_000;
      await reposA.transactions.update(tx.id, { amountMinor: -40000, merchant: 'Swiggy A' });

      clockB += 20_000;
      await reposB.transactions.update(tx.id, {
        amountMinor: -55000,
        merchant: 'Swiggy B (Newer)',
      });

      // A syncs first, then B syncs, then A syncs again
      await syncA.syncNow();
      await syncB.syncNow();
      await syncA.syncNow();

      const txOnA = await reposA.transactions.getById(tx.id);
      const txOnB = await reposB.transactions.getById(tx.id);
      expect(txOnA?.amountMinor).toBe(-55000);
      expect(txOnA?.merchant).toBe('Swiggy B (Newer)');
      expect(txOnB?.amountMinor).toBe(-55000);
      expect(txOnB?.merchant).toBe('Swiggy B (Newer)');

      // Applying remote changes must leave 0 unpushed local change_log rows
      expect(await reposA.changeLog.countUnpushed()).toBe(0);
      expect(await reposB.changeLog.countUnpushed()).toBe(0);
    } finally {
      await connA.close();
      await connB.close();
    }
  }, 20_000);

  it('computes exponential backoff capped at 5 minutes and converges regardless of LWW permutation', () => {
    expect(getBackoffDelayMs(0)).toBe(2000);
    expect(getBackoffDelayMs(1)).toBe(4000);
    expect(getBackoffDelayMs(2)).toBe(8000);
    expect(getBackoffDelayMs(20)).toBe(300_000);

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            updatedAt: fc.integer({ min: 1, max: 1000 }),
            deviceId: fc.constantFrom('dev-a', 'dev-b', 'dev-c'),
            val: fc.integer({ min: -1000, max: 1000 }),
          }),
          { minLength: 1, maxLength: 20 },
        ),
        (edits) => {
          const resolveWinner = (seq: typeof edits) => {
            const first = seq[0];
            if (!first) throw new Error('empty');
            let cur = first;
            for (const item of seq.slice(1)) {
              if (
                item.updatedAt > cur.updatedAt ||
                (item.updatedAt === cur.updatedAt && item.deviceId >= cur.deviceId)
              ) {
                cur = item;
              }
            }
            return cur;
          };
          const w1 = resolveWinner(edits);
          const w2 = resolveWinner([...edits].reverse());
          expect(w1.updatedAt).toBe(w2.updatedAt);
          expect(w1.deviceId).toBe(w2.deviceId);
        },
      ),
    );
  });

  it('applies same-ms higher-version updates, includes tags in snapshot, rejects cross-user rowId hijack, and resolves budget/tag natural keys', async () => {
    const pgDb = sharedPgDb;
    {
      await pgDb.insert(pgUsersTable).values({
        id: 'user-2',
        email: 'user2@example.com',
        name: 'User Two',
      });

      const devA = '0192f0c4-0000-7000-8000-0000000000a1';
      const devB = '0192f0c4-0000-7000-8000-0000000000b1';
      const accId = '0192f0c4-0000-7000-8000-000000000101';
      const txId = '0192f0c4-0000-7000-8000-000000000201';
      const tagId = '0192f0c4-0000-7000-8000-000000000301';
      const catId = SEED_CATEGORIES[0]?.id ?? '0192f0c4-0000-7000-8000-000000000101';

      // 1. Same-millisecond v1 then v2 from same device must keep v2
      const sameMsPush = await processPushBatch({
        db: pgDb,
        userId: 'user-1',
        deviceId: devA,
        changes: [
          {
            table: 'accounts',
            rowId: accId,
            op: 'upsert',
            version: 1,
            updatedAt: 1765100000000,
            deviceId: devA,
            data: { name: 'V1 Name', type: 'bank', openingBalanceMinor: 1000, archived: false },
          },
          {
            table: 'accounts',
            rowId: accId,
            op: 'upsert',
            version: 2,
            updatedAt: 1765100000000,
            deviceId: devA,
            data: { name: 'V2 Name', type: 'bank', openingBalanceMinor: 2000, archived: false },
          },
          {
            table: 'transactions',
            rowId: txId,
            op: 'upsert',
            version: 1,
            updatedAt: 1765100000001,
            deviceId: devA,
            data: {
              accountId: accId,
              amountMinor: -5000,
              occurredOn: '2026-12-06',
              merchant: 'Tea',
            },
          },
          {
            table: 'tags',
            rowId: tagId,
            op: 'upsert',
            version: 1,
            updatedAt: 1765100000002,
            deviceId: devA,
            data: { name: 'work' },
          },
          {
            table: 'transaction_tags',
            rowId: `${txId}:${tagId}`,
            op: 'upsert',
            version: 1,
            updatedAt: 1765100000003,
            deviceId: devA,
            data: { transactionId: txId, tagId },
          },
          {
            table: 'budgets',
            rowId: '0192f0c4-0000-7000-8000-000000000401',
            op: 'upsert',
            version: 1,
            updatedAt: 1765100000004,
            deviceId: devA,
            data: { categoryId: catId, month: '2026-12', limitMinor: 50000, rollover: false },
          },
        ],
      });
      expect(sameMsPush.rejected).toEqual([]);

      const snap = await processSnapshot({ db: pgDb, userId: 'user-1' });
      const snapAcc = snap.changes.find((c) => c.table === 'accounts' && c.rowId === accId);
      expect(snapAcc?.data?.name).toBe('V2 Name');
      expect(snapAcc?.version).toBe(2);
      expect(snap.changes.some((c) => c.table === 'tags' && c.rowId === tagId)).toBe(true);
      expect(snap.changes.some((c) => c.table === 'transaction_tags')).toBe(true);

      // 2. Device B creates budget for same (catId, month) with a different UUID -> converges without 500
      const budgetConflict = await processPushBatch({
        db: pgDb,
        userId: 'user-1',
        deviceId: devB,
        changes: [
          {
            table: 'budgets',
            rowId: '0192f0c4-0000-7000-8000-000000000499',
            op: 'upsert',
            version: 1,
            updatedAt: 1765200000000,
            deviceId: devB,
            data: { categoryId: catId, month: '2026-12', limitMinor: 80000, rollover: true },
          },
        ],
      });
      expect(budgetConflict.rejected).toEqual([]);

      // 3. User-2 attempting to push with User-1's accId must be rejected (never accepted)
      const hijackRes = await processPushBatch({
        db: pgDb,
        userId: 'user-2',
        deviceId: devB,
        changes: [
          {
            table: 'accounts',
            rowId: accId,
            op: 'upsert',
            version: 9,
            updatedAt: 1765900000000,
            deviceId: devB,
            data: { name: 'Hijacked', type: 'bank', openingBalanceMinor: 999999, archived: false },
          },
        ],
      });
      expect(hijackRes.accepted).toEqual([]);
      expect(hijackRes.rejected).toHaveLength(1);
    }
  }, 20_000);

  it('upserts, updates, and scopes categories per user with composite (user_id, id) key', async () => {
    const pgDb = sharedPgDb;
    await pgDb.insert(pgUsersTable).values({
      id: 'user-2',
      email: 'user2@example.com',
      name: 'User Two',
    });

    const devA = '0192f0c4-0000-7000-8000-0000000000a1';
    const devB = '0192f0c4-0000-7000-8000-0000000000b2';
    const sharedCatId = '0192f0c4-0000-7000-8000-000000000901';
    const subCatId = '0192f0c4-0000-7000-8000-000000000902';

    const push1 = await processPushBatch({
      db: pgDb,
      userId: 'user-1',
      deviceId: devA,
      changes: [
        {
          table: 'categories',
          rowId: sharedCatId,
          op: 'upsert',
          version: 1,
          updatedAt: 1765100000000,
          deviceId: devA,
          data: { name: 'Dining Out', parentId: null, kind: 'expense', icon: null, color: null },
        },
        {
          table: 'categories',
          rowId: subCatId,
          op: 'upsert',
          version: 1,
          updatedAt: 1765100000001,
          deviceId: devA,
          data: {
            name: 'Street Food',
            parentId: sharedCatId,
            kind: 'expense',
            icon: null,
            color: null,
          },
        },
      ],
    });
    expect(push1.rejected).toEqual([]);
    expect(push1.accepted).toEqual([sharedCatId, subCatId]);

    // Update the same category (triggers ON CONFLICT DO UPDATE) and let user-2 push same ID cleanly
    const push2 = await processPushBatch({
      db: pgDb,
      userId: 'user-1',
      deviceId: devA,
      changes: [
        {
          table: 'categories',
          rowId: sharedCatId,
          op: 'upsert',
          version: 2,
          updatedAt: 1765100001000,
          deviceId: devA,
          data: {
            name: 'Dining & Cafes',
            parentId: null,
            kind: 'expense',
            icon: null,
            color: null,
          },
        },
      ],
    });
    expect(push2.rejected).toEqual([]);
    expect(push2.accepted).toEqual([sharedCatId]);

    const pushUser2 = await processPushBatch({
      db: pgDb,
      userId: 'user-2',
      deviceId: devB,
      changes: [
        {
          table: 'categories',
          rowId: sharedCatId,
          op: 'upsert',
          version: 1,
          updatedAt: 1765100002000,
          deviceId: devB,
          data: { name: 'Dining Out', parentId: null, kind: 'expense', icon: null, color: null },
        },
      ],
    });
    expect(pushUser2.rejected).toEqual([]);
    expect(pushUser2.accepted).toEqual([sharedCatId]);
  });

  it('coalesces overlapping syncNow calls into one in-flight transport pass and checks auto-sync backoff', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const deviceId = '0192f0c4-0000-7000-8000-0000000000c1';
      const nowMs = 1765200000000;
      let pullCalls = 0;
      let resolvePull!: () => void;
      const pullGate = new Promise<void>((resolve) => {
        resolvePull = resolve;
      });

      const sync = new SyncClient({
        db: conn.db,
        deviceId,
        now: () => nowMs,
        transport: {
          async push() {
            return { accepted: [], rejected: [], serverSeq: 0, conflictsResolved: 0 };
          },
          async pull() {
            pullCalls++;
            await pullGate;
            return { changes: [], nextCursor: 1, hasMore: false };
          },
          async snapshot() {
            return { changes: [], snapshotSeq: 0 };
          },
        },
      });

      const first = sync.syncNow();
      const second = sync.syncNow();
      resolvePull();
      const [res1, res2] = await Promise.all([first, second]);
      expect(pullCalls).toBe(1);
      expect(res1).toEqual(res2);

      // Should also skip background auto-sync while nextRetryAt is in the future
      const failingSync = new SyncClient({
        db: conn.db,
        deviceId,
        now: () => nowMs,
        transport: {
          async push() {
            return { accepted: [], rejected: [], serverSeq: 0, conflictsResolved: 0 };
          },
          async pull() {
            throw new Error('Network offline');
          },
          async snapshot() {
            return { changes: [], snapshotSeq: 0 };
          },
        },
      });
      await expect(failingSync.syncNow()).rejects.toThrow('Network offline');
      const snap = failingSync.getStatus();
      expect(snap.status).toBe('error');
      expect(snap.nextRetryAt).toBe(nowMs + 2000);
      expect(shouldSkipAutoSync(snap, nowMs)).toBe(true);
      expect(shouldSkipAutoSync(snap, nowMs + 2001)).toBe(false);
    } finally {
      await conn.close();
    }
  });
});
