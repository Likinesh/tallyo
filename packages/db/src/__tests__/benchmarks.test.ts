import { describe, expect, it } from 'vitest';
import { createFixedClock } from '@tallyo/core';
import { SEED_CATEGORIES, createRepositories } from '../index.js';
import { openNodeSqliteConnection } from '../node.js';

describe('50,000 transaction performance benchmarks (FR-06, FR-07)', () => {
  it('runs reports (<500ms) and search (<300ms) on 50,000 transactions', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const clock = createFixedClock(1765000000000);
      const repos = createRepositories({
        db: conn.db,
        clock,
        deviceId: '0192f0c4-0000-7000-8000-000000000001',
        generateId: () => '0192f0c4-0000-7000-8000-000000000099',
      });

      const acc = await repos.accounts.create({
        name: 'Primary Bank',
        type: 'bank',
        openingBalanceMinor: 1000000,
      });

      // Seed 50,000 rows efficiently in one raw SQLite transaction for benchmark setup
      const insertStmt = conn.raw.prepare(
        `INSERT INTO transactions (id, account_id, category_id, amount_minor, currency, occurred_on, merchant, note, source, updated_at, device_id, version)
         VALUES (?, ?, ?, ?, 'INR', ?, ?, ?, 'manual', ?, '0192f0c4-0000-7000-8000-000000000001', 1)`,
      );

      const merchants = ['Swiggy', 'Zomato', 'Uber', 'Amazon', 'BigBasket', 'Jio'];
      const catIds = SEED_CATEGORIES.slice(0, 6).map((c) => c.id);
      const fallbackCatId = SEED_CATEGORIES[0]?.id ?? '';

      conn.raw.exec('BEGIN IMMEDIATE;');
      for (let i = 0; i < 50_000; i++) {
        const month = (Math.floor(i / 7) % 12) + 1;
        const day = (i % 28) + 1;
        const date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        const merchant = merchants[i % merchants.length] ?? 'Swiggy';
        const catId = catIds[i % catIds.length] ?? fallbackCatId;
        insertStmt.run(
          `0192f0c4-0000-7000-8000-${String(i + 1).padStart(12, '0')}`,
          acc.id,
          catId,
          -((i % 5000) + 100),
          date,
          merchant,
          `Order #${i}`,
          1765000000000 + i,
        );
      }
      conn.raw.exec('COMMIT;');

      const reportStart = performance.now();
      const [totals, breakdown, trends] = await Promise.all([
        repos.reports.getMonthTotals('2026-12'),
        repos.reports.getCategoryBreakdown('2026-12'),
        repos.reports.getTrendSeries('2026-12', 6),
      ]);
      const reportElapsed = performance.now() - reportStart;

      expect(totals.transactionCount).toBeGreaterThan(3000);
      expect(breakdown.length).toBeGreaterThan(0);
      expect(trends).toHaveLength(6);
      expect(reportElapsed).toBeLessThan(500);

      const searchStart = performance.now();
      const searchResult = await repos.search.searchTransactions({
        text: 'swiggy',
        fromDate: '2026-10-01',
        toDate: '2026-12-31',
        accountId: acc.id,
        limit: 50,
        offset: 0,
      });
      const searchElapsed = performance.now() - searchStart;

      expect(searchResult.items.length).toBe(50);
      expect(searchResult.totalCount).toBeGreaterThan(500);
      expect(searchElapsed).toBeLessThan(300);
    } finally {
      await conn.close();
    }
  }, 30_000);

  it('scales pagination and reports cleanly at 100,000 transactions (T5.1)', async () => {
    const conn = await openNodeSqliteConnection(':memory:');
    try {
      const clock = createFixedClock(1765000000000);
      const repos = createRepositories({
        db: conn.db,
        clock,
        deviceId: '0192f0c4-0000-7000-8000-000000000001',
        generateId: () => '0192f0c4-0000-7000-8000-000000000099',
      });
      const acc = await repos.accounts.create({
        name: 'Scale Bank',
        type: 'bank',
        openingBalanceMinor: 5000000,
      });

      const insertStmt = conn.raw.prepare(
        `INSERT INTO transactions (id, account_id, category_id, amount_minor, currency, occurred_on, merchant, note, source, updated_at, device_id, version)
         VALUES (?, ?, ?, ?, 'INR', ?, ?, ?, 'manual', ?, '0192f0c4-0000-7000-8000-000000000001', 1)`,
      );
      const catId = SEED_CATEGORIES[0]?.id ?? '';
      conn.raw.exec('BEGIN IMMEDIATE;');
      for (let i = 0; i < 100_000; i++) {
        const month = (i % 12) + 1;
        const day = (i % 28) + 1;
        const date = `2026-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        insertStmt.run(
          `0192f0c4-0001-7000-8000-${String(i + 1).padStart(12, '0')}`,
          acc.id,
          catId,
          -((i % 2000) + 100),
          date,
          i % 2 === 0 ? 'Swiggy' : 'BigBasket',
          null,
          1765000000000 + i,
        );
      }
      conn.raw.exec('COMMIT;');

      const start = performance.now();
      const [page, totals] = await Promise.all([
        repos.search.searchTransactions({ text: 'swiggy', limit: 50, offset: 5000 }),
        repos.reports.getMonthTotals('2026-12'),
      ]);
      const elapsed = performance.now() - start;

      expect(page.items).toHaveLength(50);
      expect(page.totalCount).toBe(50_000);
      expect(totals.transactionCount).toBeGreaterThan(8000);
      expect(elapsed).toBeLessThan(600);
    } finally {
      await conn.close();
    }
  }, 30_000);
});
