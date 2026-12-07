import { describe, expect, it } from 'vitest';
import {
  advanceRecurringDate,
  calculateBudgetProgress,
  collectDueRecurringOccurrences,
  type Budget,
  type Category,
  type RecurringRule,
  type Transaction,
} from '../index.js';

const NOW = 1765000000000;
const DEVICE = '0192f0c4-0000-7000-8000-000000000001';

const categories: Category[] = [
  {
    id: 'cat-food',
    name: 'Food and Dining',
    parentId: null,
    kind: 'expense',
    icon: null,
    color: null,
    updatedAt: NOW,
    deletedAt: null,
    deviceId: DEVICE,
    version: 1,
  },
  {
    id: 'cat-cafe',
    name: 'Coffee & Cafes',
    parentId: 'cat-food',
    kind: 'expense',
    icon: null,
    color: null,
    updatedAt: NOW,
    deletedAt: null,
    deviceId: DEVICE,
    version: 1,
  },
];

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx',
    accountId: 'acc-1',
    categoryId: 'cat-food',
    amountMinor: -10000,
    currency: 'INR',
    occurredOn: '2026-12-05',
    merchant: 'Cafe',
    note: null,
    transferGroupId: null,
    recurringRuleId: null,
    source: 'manual',
    aiCategoryConfidence: null,
    updatedAt: NOW,
    deletedAt: null,
    deviceId: DEVICE,
    version: 1,
    ...overrides,
  };
}

describe('budgets', () => {
  it('calculates spent across child categories excluding transfers and flags over-budget', () => {
    const budget: Budget = {
      id: 'b-dec',
      categoryId: 'cat-food',
      month: '2026-12',
      limitMinor: 50000,
      rollover: false,
      updatedAt: NOW,
      deletedAt: null,
      deviceId: DEVICE,
      version: 1,
    };

    const txs = [
      makeTx({ id: 't1', categoryId: 'cat-food', amountMinor: -30000 }),
      makeTx({ id: 't2', categoryId: 'cat-cafe', amountMinor: -25000 }),
      makeTx({ id: 't3', categoryId: 'cat-food', amountMinor: -99999, transferGroupId: 'grp-1' }),
      makeTx({ id: 't4', categoryId: 'cat-food', amountMinor: -10000, occurredOn: '2026-11-30' }),
    ];

    const progress = calculateBudgetProgress(budget, txs, categories);
    expect(progress.spentMinor).toBe(55000);
    expect(progress.effectiveLimitMinor).toBe(50000);
    expect(progress.remainingMinor).toBe(-5000);
    expect(progress.isOverBudget).toBe(true);
  });

  it('carries unspent rollover from prior month when rollover is enabled', () => {
    const novBudget: Budget = {
      id: 'b-nov',
      categoryId: 'cat-food',
      month: '2026-11',
      limitMinor: 50000,
      rollover: true,
      updatedAt: NOW,
      deletedAt: null,
      deviceId: DEVICE,
      version: 1,
    };
    const decBudget: Budget = {
      ...novBudget,
      id: 'b-dec',
      month: '2026-12',
      limitMinor: 50000,
      rollover: true,
    };

    const txs = [
      makeTx({ id: 't-nov', occurredOn: '2026-11-15', amountMinor: -35000 }),
      makeTx({ id: 't-dec', occurredOn: '2026-12-03', amountMinor: -20000 }),
    ];

    const progress = calculateBudgetProgress(decBudget, txs, categories, novBudget);
    // Nov unspent = 50000 - 35000 = 15000 -> Dec effective limit = 65000
    expect(progress.rolloverMinor).toBe(15000);
    expect(progress.effectiveLimitMinor).toBe(65000);
    expect(progress.spentMinor).toBe(20000);
    expect(progress.remainingMinor).toBe(45000);
    expect(progress.isOverBudget).toBe(false);
  });
});

describe('recurring rules', () => {
  it('advances across month boundaries and leap years cleanly', () => {
    expect(advanceRecurringDate('2024-01-31', 'monthly', 1)).toBe('2024-02-29');
    expect(advanceRecurringDate('2025-01-31', 'monthly', 1)).toBe('2025-02-28');
    expect(advanceRecurringDate('2024-02-29', 'yearly', 1)).toBe('2025-02-28');
    expect(advanceRecurringDate('2026-12-28', 'daily', 5)).toBe('2027-01-02');
    expect(advanceRecurringDate('2026-12-25', 'weekly', 2)).toBe('2027-01-08');
  });

  it('collects missed days up to target date without creating duplicates', () => {
    const rule: RecurringRule = {
      id: 'rule-1',
      template: {
        accountId: 'acc-1',
        categoryId: 'cat-food',
        amountMinor: -10000,
        currency: 'INR',
        merchant: 'Milk',
        note: null,
      },
      frequency: 'daily',
      intervalN: 1,
      nextDueOn: '2026-12-01',
      endsOn: '2026-12-04',
      updatedAt: NOW,
      deletedAt: null,
      deviceId: DEVICE,
      version: 1,
    };

    const existing = [
      makeTx({
        id: 'existing-1',
        recurringRuleId: 'rule-1',
        occurredOn: '2026-12-02',
        source: 'recurring',
      }),
    ];

    const result = collectDueRecurringOccurrences(rule, '2026-12-06', existing);
    expect(result.dueDates).toEqual(['2026-12-01', '2026-12-03', '2026-12-04']);
    expect(result.nextDueOn).toBe('2026-12-05');
  });
});
