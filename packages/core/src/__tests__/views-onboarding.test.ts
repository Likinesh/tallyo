import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SAVED_VIEWS,
  parseSavedViewsJson,
  removeSavedView,
  serializeSavedViewsJson,
  upsertSavedView,
} from '../views.js';
import { buildOnboardingChecklist, buildSyntheticDemoDataset } from '../onboarding.js';
import {
  parseImportBatchesJson,
  prependImportBatch,
  removeImportBatch,
  serializeImportBatchesJson,
} from '../imports.js';

describe('saved filter views (E-07)', () => {
  it('provides built-in views and supports persisting custom views', () => {
    expect(DEFAULT_SAVED_VIEWS.map((v) => v.id)).toEqual([
      'view-uncategorized',
      'view-over-2000',
      'view-last-7-days',
    ]);
    expect(parseSavedViewsJson(undefined)).toEqual([]);

    const saved = upsertSavedView([], {
      id: 'view-custom-1',
      name: 'Coffee Trips',
      text: 'blue tokai',
      uncategorizedOnly: false,
      absMinAmountMinor: 10000,
      daysWindow: 30,
    });
    expect(parseSavedViewsJson(serializeSavedViewsJson(saved))).toEqual(saved);
    expect(removeSavedView(saved, 'view-custom-1')).toEqual([]);
  });
});

describe('onboarding checklist and synthetic demo data (E-09)', () => {
  it('computes milestone completion from counts and backup timestamp', () => {
    const empty = buildOnboardingChecklist({
      accountsCount: 0,
      transactionsCount: 0,
      budgetsCount: 0,
      lastBackupAt: null,
    });
    expect(empty.completedCount).toBe(0);
    expect(empty.allComplete).toBe(false);

    const partial = buildOnboardingChecklist({
      accountsCount: 2,
      transactionsCount: 5,
      budgetsCount: 0,
      lastBackupAt: '1765000000000',
    });
    expect(partial.completedCount).toBe(3);
    expect(partial.totalCount).toBe(4);
    expect(partial.items.find((i) => i.id === 'budget')?.done).toBe(false);
  });

  it('generates deterministic non-empty synthetic demo accounts, transactions, and goals', () => {
    const demo = buildSyntheticDemoDataset('2026-12-09');
    expect(demo.accounts.length).toBeGreaterThanOrEqual(2);
    expect(demo.transactions.length).toBeGreaterThanOrEqual(8);
    expect(demo.transactions.every((t) => t.amountMinor !== 0)).toBe(true);
    expect(demo.budgets.length).toBeGreaterThanOrEqual(1);
    expect(demo.goals.length).toBeGreaterThanOrEqual(1);
  });
});

describe('import batch history helpers (E-12)', () => {
  it('round-trips import batch records and supports removal after undo', () => {
    expect(parseImportBatchesJson(undefined)).toEqual([]);
    const list = prependImportBatch([], {
      batchId: 'imp-1',
      presetName: 'hdfc',
      accountName: 'HDFC Savings',
      createdAt: 1765000000000,
      insertedIds: ['tx-1', 'tx-2'],
      duplicatesCount: 1,
    });
    const parsed = parseImportBatchesJson(serializeImportBatchesJson(list));
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.insertedIds).toEqual(['tx-1', 'tx-2']);
    expect(removeImportBatch(parsed, 'imp-1')).toEqual([]);
  });
});
