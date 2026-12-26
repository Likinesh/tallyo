import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { RateLimitError, SyncError, createFixedClock } from '@tallyo/core';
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
  SyncClient,
  computeLatencyPercentiles,
  createInProcessSyncTransport,
  createInstrumentedSyncTransport,
  shouldSkipAutoSync,
} from '../index.js';

let sharedPglite: PGlite;
let sharedPgDb: ReturnType<typeof drizzle<typeof pgSchema>>;

async function resetLabDb() {
  await sharedPglite.exec(
    'TRUNCATE TABLE server_changes, transaction_tags, tags, transactions, recurring_rules, budgets, goals, merchant_rules, categories, accounts, devices, sessions, verifications, users RESTART IDENTITY CASCADE;',
  );
  await sharedPgDb.insert(pgUsersTable).values({
    id: 'user-lab',
    email: 'lab@tallyo.local',
    name: 'Sync Lab User',
  });
}

describe('Tallyo Sync Lab — 3-device chaos, load benchmarks, and backoff resilience', () => {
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
    await resetLabDb();
  });

  it('converges 3 offline devices under clock skew, competing edits, and injected push/pull failures', async () => {
    const connA = await openNodeSqliteConnection(':memory:');
    const connB = await openNodeSqliteConnection(':memory:');
    const connC = await openNodeSqliteConnection(':memory:');

    try {
      const devA = '0192f0c4-0000-7000-8000-0000000000a1';
      const devB = '0192f0c4-0000-7000-8000-0000000000b1';
      const devC = '0192f0c4-0000-7000-8000-0000000000c1';

      let clockA = 1766000000000;
      let clockB = 1766000000000 - 15_000; // skewed behind A by 15s
      let clockC = 1766000000000 + 25_000; // skewed ahead by 25s
      let seqA = 0;
      let seqB = 0;
      let seqC = 0;

      const makeRepos = (
        conn: Awaited<ReturnType<typeof openNodeSqliteConnection>>,
        getClock: () => number,
        deviceId: string,
        nextSeq: () => number,
      ) =>
        createRepositories({
          db: conn.db,
          clock: { now: () => getClock(), today: () => createFixedClock(getClock()).today() },
          deviceId,
          generateId: () =>
            `0192f0c4-${deviceId.slice(-4)}-7000-8000-${String(nextSeq()).padStart(12, '0')}`,
        });

      const reposA = makeRepos(
        connA,
        () => clockA,
        devA,
        () => ++seqA,
      );
      const reposB = makeRepos(
        connB,
        () => clockB,
        devB,
        () => ++seqB,
      );
      const reposC = makeRepos(
        connC,
        () => clockC,
        devC,
        () => ++seqC,
      );

      const transportA = createInstrumentedSyncTransport(
        createInProcessSyncTransport({ db: sharedPgDb, userId: 'user-lab', deviceId: devA }),
        { failNextPushCount: 1 },
      );
      const transportB = createInstrumentedSyncTransport(
        createInProcessSyncTransport({ db: sharedPgDb, userId: 'user-lab', deviceId: devB }),
        { failNextPullCount: 1 },
      );
      const transportC = createInstrumentedSyncTransport(
        createInProcessSyncTransport({ db: sharedPgDb, userId: 'user-lab', deviceId: devC }),
      );

      const syncA = new SyncClient({ db: connA.db, deviceId: devA, transport: transportA });
      const syncB = new SyncClient({ db: connB.db, deviceId: devB, transport: transportB });
      const syncC = new SyncClient({ db: connC.db, deviceId: devC, transport: transportC });

      // Seed shared baseline from A and hydrate B & C
      const acc = await reposA.accounts.create({
        name: 'Primary Lab Account',
        type: 'bank',
        openingBalanceMinor: 500_000,
      });
      const sharedTx = await reposA.transactions.create({
        accountId: acc.id,
        categoryId: SEED_CATEGORIES[0]?.id ?? null,
        amountMinor: -25_000,
        occurredOn: '2026-12-10',
        merchant: 'Initial Merchant',
      });

      // Injected push failure on A must reject cleanly, keep pending rows, and succeed on retry
      await expect(syncA.syncNow()).rejects.toThrow(SyncError);
      expect(await reposA.changeLog.countUnpushed()).toBe(2);
      await syncA.syncNow();
      expect(await reposA.changeLog.countUnpushed()).toBe(0);

      // Injected pull failure on B must reject on first pull and succeed on retry
      await expect(syncB.syncNow()).rejects.toThrow(SyncError);
      await syncB.syncNow();
      await syncC.syncNow();

      // Simultaneous offline divergent mutations across all 3 devices:
      // - A edits sharedTx earlier
      // - B creates a new tx and updates sharedTx with latest timestamp (+60s)
      // - C creates 2 new txs (and soft-deletes 1) plus sets a budget
      clockA += 5_000;
      await reposA.transactions.update(sharedTx.id, {
        merchant: 'Merchant A',
        amountMinor: -30_000,
      });

      clockB += 60_000; // wins LWW over A on sharedTx
      await reposB.transactions.update(sharedTx.id, {
        merchant: 'Merchant B Winner',
        amountMinor: -42_000,
      });
      await reposB.transactions.create({
        accountId: acc.id,
        categoryId: SEED_CATEGORIES[1]?.id ?? null,
        amountMinor: -18_000,
        occurredOn: '2026-12-11',
        merchant: 'Metro B',
      });

      clockC += 10_000;
      const cKeep = await reposC.transactions.create({
        accountId: acc.id,
        categoryId: SEED_CATEGORIES[0]?.id ?? null,
        amountMinor: -12_500,
        occurredOn: '2026-12-12',
        merchant: 'Coffee C',
      });
      const cDrop = await reposC.transactions.create({
        accountId: acc.id,
        categoryId: SEED_CATEGORIES[0]?.id ?? null,
        amountMinor: -9_900,
        occurredOn: '2026-12-12',
        merchant: 'Mistake C',
      });
      clockC += 2_000;
      await reposC.transactions.softDelete(cDrop.id);
      await reposC.budgets.upsert({
        categoryId: SEED_CATEGORIES[0]?.id ?? '0192f0c4-0000-7000-8000-000000000315',
        month: '2026-12',
        limitMinor: 200_000,
        rollover: false,
      });

      // Sync round-robin across A -> B -> C -> A -> B
      await syncA.syncNow();
      await syncB.syncNow();
      await syncC.syncNow();
      await syncA.syncNow();
      await syncB.syncNow();

      const txsA = await reposA.transactions.listAllNonDeleted();
      const txsB = await reposB.transactions.listAllNonDeleted();
      const txsC = await reposC.transactions.listAllNonDeleted();

      const signature = (rows: typeof txsA) =>
        rows
          .map((t) => `${t.id}:${t.amountMinor}:${t.merchant ?? ''}`)
          .sort()
          .join('|');

      expect(txsA).toHaveLength(3);
      expect(signature(txsA)).toBe(signature(txsB));
      expect(signature(txsB)).toBe(signature(txsC));
      expect(txsA.find((t) => t.id === sharedTx.id)?.amountMinor).toBe(-42_000);
      expect(txsA.find((t) => t.id === cKeep.id)?.merchant).toBe('Coffee C');

      // Exact account balance parity across all 3 devices: 500_000 - 42_000 - 18_000 - 12_500 = 427_500
      const balA = (await reposA.accounts.listWithBalances({ includeArchived: false }))[0]
        ?.balanceMinor;
      const balB = (await reposB.accounts.listWithBalances({ includeArchived: false }))[0]
        ?.balanceMinor;
      const balC = (await reposC.accounts.listWithBalances({ includeArchived: false }))[0]
        ?.balanceMinor;
      expect(balA).toBe(427_500);
      expect(balB).toBe(427_500);
      expect(balC).toBe(427_500);
      expect(await reposA.changeLog.countUnpushed()).toBe(0);
      expect(await reposB.changeLog.countUnpushed()).toBe(0);
      expect(await reposC.changeLog.countUnpushed()).toBe(0);
    } finally {
      await connA.close();
      await connB.close();
      await connC.close();
    }
  }, 30_000);

  it('benchmarks 2,500-change push, paged pull, and cold snapshot bootstrap with latency percentiles', async () => {
    const connA = await openNodeSqliteConnection(':memory:');
    const connB = await openNodeSqliteConnection(':memory:');
    const connC = await openNodeSqliteConnection(':memory:');

    try {
      const devA = '0192f0c4-0000-7000-8000-0000000000d1';
      const devB = '0192f0c4-0000-7000-8000-0000000000d2';
      const devC = '0192f0c4-0000-7000-8000-0000000000d3';
      let clockMs = 1766100000000;
      let seq = 0;

      const reposA = createRepositories({
        db: connA.db,
        clock: { now: () => ++clockMs, today: () => '2026-12-15' },
        deviceId: devA,
        generateId: () => `0192f0c4-1001-7000-8000-${String(++seq).padStart(12, '0')}`,
      });
      const reposB = createRepositories({
        db: connB.db,
        clock: { now: () => clockMs, today: () => '2026-12-15' },
        deviceId: devB,
        generateId: () => `0192f0c4-1002-7000-8000-${String(++seq).padStart(12, '0')}`,
      });
      const reposC = createRepositories({
        db: connC.db,
        clock: { now: () => clockMs, today: () => '2026-12-15' },
        deviceId: devC,
        generateId: () => `0192f0c4-1003-7000-8000-${String(++seq).padStart(12, '0')}`,
      });

      const acc = await reposA.accounts.create({
        name: 'Load Test Account',
        type: 'bank',
        openingBalanceMinor: 10_000_000,
      });
      const catId = SEED_CATEGORIES[0]?.id ?? null;
      const totalTx = 2500;
      for (let i = 0; i < totalTx; i++) {
        await reposA.transactions.create({
          accountId: acc.id,
          categoryId: catId,
          amountMinor: -((i % 50) + 1) * 100,
          occurredOn: '2026-12-15',
          merchant: `Load Merchant ${i % 40}`,
        });
      }

      const instA = createInstrumentedSyncTransport(
        createInProcessSyncTransport({ db: sharedPgDb, userId: 'user-lab', deviceId: devA }),
      );
      const instB = createInstrumentedSyncTransport(
        createInProcessSyncTransport({ db: sharedPgDb, userId: 'user-lab', deviceId: devB }),
      );
      const instC = createInstrumentedSyncTransport(
        createInProcessSyncTransport({ db: sharedPgDb, userId: 'user-lab', deviceId: devC }),
      );

      const syncA = new SyncClient({ db: connA.db, deviceId: devA, transport: instA });
      const syncB = new SyncClient({ db: connB.db, deviceId: devB, transport: instB });
      const syncC = new SyncClient({ db: connC.db, deviceId: devC, transport: instC });

      const tPushStart = performance.now();
      const pushRes = await syncA.syncNow();
      const pushTotalMs = performance.now() - tPushStart;

      const tPullStart = performance.now();
      const pullRes = await syncB.syncNow();
      const pullTotalMs = performance.now() - tPullStart;

      const tSnapStart = performance.now();
      const snapRes = await syncC.bootstrapFromSnapshot();
      const snapTotalMs = performance.now() - tSnapStart;

      expect(pushRes.pushed).toBe(totalTx + 1);
      expect(pullRes.pulled).toBe(totalTx + 1);
      expect(snapRes.applied).toBeGreaterThanOrEqual(totalTx + 1);

      expect(await reposB.transactions.listAllNonDeleted()).toHaveLength(totalTx);
      expect(await reposC.transactions.listAllNonDeleted()).toHaveLength(totalTx);

      const pushStats = computeLatencyPercentiles(instA.metrics.pushLatenciesMs);
      const pullStats = computeLatencyPercentiles(instB.metrics.pullLatenciesMs);
      const snapStats = computeLatencyPercentiles(instC.metrics.snapshotLatenciesMs);

      expect(pushStats.count).toBeGreaterThanOrEqual(5);
      expect(pullStats.count).toBeGreaterThanOrEqual(5);
      expect(snapStats.count).toBe(1);
      expect(pushTotalMs).toBeLessThan(60_000);
      expect(pullTotalMs).toBeLessThan(60_000);
      expect(snapTotalMs).toBeLessThan(60_000);

      if (process.env.TALLYO_SYNC_LAB_REPORT === '1') {
        console.info(
          JSON.stringify(
            {
              datasetSize: totalTx + 1,
              pushTotalMs: Number(pushTotalMs.toFixed(1)),
              pushBatchLatencyMs: pushStats,
              pullTotalMs: Number(pullTotalMs.toFixed(1)),
              pullPageLatencyMs: pullStats,
              snapshotTotalMs: Number(snapTotalMs.toFixed(1)),
              bytesPushed: instA.metrics.bytesSent,
              bytesPulled: instB.metrics.bytesReceived,
              bytesSnapshot: instC.metrics.bytesReceived,
            },
            null,
            2,
          ),
        );
      }
    } finally {
      await connA.close();
      await connB.close();
      await connC.close();
    }
  }, 45_000);

  it('coalesces 12-way sync stampedes and honors 429 RateLimitError backoff before recovery', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const dev = '0192f0c4-0000-7000-8000-0000000000e1';
      let nowMs = 1766200000000;

      const inner = createInProcessSyncTransport({
        db: sharedPgDb,
        userId: 'user-lab',
        deviceId: dev,
      });
      const transport = createInstrumentedSyncTransport(inner, { simulatedLatencyMs: 35 });
      const sync = new SyncClient({
        db: conn.db,
        deviceId: dev,
        transport,
        now: () => nowMs,
      });

      // 12 concurrent callers should trigger only 1 pull RPC via single-flight coalescing
      const stampede = await Promise.all(Array.from({ length: 12 }, () => sync.syncNow()));
      expect(stampede).toHaveLength(12);
      expect(transport.metrics.pullLatenciesMs).toHaveLength(1);

      // Simulate 429 rate-limit response -> sets nextRetryAt and defers auto-sync cleanly
      const rateLimitedTransport = createInstrumentedSyncTransport(inner, {
        rateLimitNextCallSec: 12,
      });
      const syncRateLimited = new SyncClient({
        db: conn.db,
        deviceId: dev,
        transport: rateLimitedTransport,
        now: () => nowMs,
      });
      await expect(syncRateLimited.syncNow()).rejects.toThrow(RateLimitError);
      const snap = syncRateLimited.getStatus();
      expect(snap.status).toBe('rate_limited');
      expect(snap.nextRetryAt).toBe(nowMs + 12_000);
      expect(shouldSkipAutoSync(snap, nowMs + 5_000)).toBe(true);

      // After retry window elapses, next sync recovers cleanly
      nowMs += 13_000;
      expect(shouldSkipAutoSync(snap, nowMs)).toBe(false);
      await syncRateLimited.syncNow();
      expect(syncRateLimited.getStatus().status).toBe('synced');
      expect(syncRateLimited.getStatus().consecutiveFailures).toBe(0);
    } finally {
      await conn.close();
    }
  });

  it('computes deterministic latency percentiles across empty and unsorted sample sets', () => {
    expect(computeLatencyPercentiles([])).toEqual({
      count: 0,
      minMs: 0,
      p50Ms: 0,
      p95Ms: 0,
      p99Ms: 0,
      maxMs: 0,
      meanMs: 0,
    });

    const stats = computeLatencyPercentiles([42, 10, 20, 30, 100, 15, 25, 35, 40, 50]);
    expect(stats.count).toBe(10);
    expect(stats.minMs).toBe(10);
    expect(stats.p50Ms).toBe(30);
    expect(stats.p95Ms).toBe(100);
    expect(stats.maxMs).toBe(100);
    expect(stats.meanMs).toBe(36.7);
  });
});
