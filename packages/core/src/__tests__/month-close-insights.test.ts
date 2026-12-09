import { describe, expect, it } from 'vitest';
import {
  evaluateMonthCloseChecklist,
  isDateInLockedMonth,
  parseLockedMonthsJson,
  serializeLockedMonthsJson,
  toggleLockedMonth,
} from '../month-close.js';
import {
  buildLocalAlerts,
  buildSpendingTrends,
  buildWeeklyDigest,
  runAskTallyoQuery,
  suggestMonthlyBudgets,
} from '../insights-ext.js';
import type { BudgetProgress } from '../budgets.js';
import type { Account, Category, RecurringRule, Transaction } from '../types.js';

function makeCat(id: string, name: string): Category {
  return {
    id,
    name,
    parentId: null,
    kind: 'expense',
    icon: null,
    color: null,
    updatedAt: 1000,
    deletedAt: null,
    deviceId: 'dev-1',
    version: 1,
  };
}

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-1',
    accountId: 'acc-1',
    categoryId: 'cat-food',
    amountMinor: -10000,
    currency: 'INR',
    occurredOn: '2026-12-08',
    merchant: 'Swiggy',
    note: null,
    transferGroupId: null,
    recurringRuleId: null,
    source: 'manual',
    aiCategoryConfidence: null,
    updatedAt: 1000,
    deletedAt: null,
    deviceId: 'dev-1',
    version: 1,
    ...overrides,
  };
}

describe('month close ritual and month lock (F-09)', () => {
  it('evaluates checklist items and enforces locked months cleanly', () => {
    const txs: Transaction[] = [
      makeTx({ id: 't1', occurredOn: '2026-11-15', categoryId: null }),
      makeTx({ id: 't2', occurredOn: '2026-12-05', categoryId: 'cat-food' }),
    ];
    const rules: RecurringRule[] = [
      {
        id: 'r1',
        template: {
          accountId: 'acc-1',
          categoryId: 'cat-food',
          amountMinor: -50000,
          currency: 'INR',
          merchant: 'Test Rent',
          note: null,
        },
        frequency: 'monthly',
        intervalN: 1,
        nextDueOn: '2026-12-10',
        endsOn: null,
        updatedAt: 1000,
        deletedAt: null,
        deviceId: 'dev-1',
        version: 1,
      },
    ];
    const accounts: Account[] = [
      {
        id: 'acc-1',
        name: 'Bank',
        type: 'bank',
        currency: 'INR',
        openingBalanceMinor: 0,
        archived: false,
        updatedAt: 1000,
        deletedAt: null,
        deviceId: 'dev-1',
        version: 1,
      },
    ];

    const locked = toggleLockedMonth([], '2026-11');
    const roundTrip = parseLockedMonthsJson(serializeLockedMonthsJson(locked));
    expect(isDateInLockedMonth('2026-11-20', roundTrip)).toBe(true);
    expect(isDateInLockedMonth('2026-12-05', roundTrip)).toBe(false);

    const status = evaluateMonthCloseChecklist({
      month: '2026-12',
      transactions: txs,
      recurringRules: rules,
      accounts,
      summaryReviewedMonths: ['2026-12'],
      lockedMonths: roundTrip,
      today: '2026-12-09',
    });
    expect(status.uncategorizedCount).toBe(0);
    expect(status.pendingRecurringCount).toBe(0);
    expect(status.summaryReviewed).toBe(true);
    expect(status.locked).toBe(false);
    expect(status.readyToLock).toBe(true);
    expect(
      evaluateMonthCloseChecklist({
        month: '2026-12',
        transactions: txs,
        recurringRules: rules,
        accounts,
        summaryReviewedMonths: [],
        lockedMonths: [],
        today: '2026-12-09',
      }).readyToLock,
    ).toBe(false);
  });
});

describe('weekly digest, budget suggestions, local alerts, and Ask Tallyo search (F-10, F-11, F-12, F-15)', () => {
  const categories: Category[] = [makeCat('cat-food', 'Food'), makeCat('cat-travel', 'Travel')];
  const accounts: Account[] = [
    {
      id: 'acc-1',
      name: 'Main Bank',
      type: 'bank',
      currency: 'INR',
      openingBalanceMinor: 500000,
      archived: false,
      updatedAt: 1000,
      deletedAt: null,
      deviceId: 'dev-1',
      version: 1,
    },
  ];
  const transactions: Transaction[] = [
    makeTx({ id: 't1', categoryId: 'cat-food', amountMinor: -50000, occurredOn: '2026-09-12' }),
    makeTx({ id: 't2', categoryId: 'cat-food', amountMinor: -70000, occurredOn: '2026-10-12' }),
    makeTx({ id: 't3', categoryId: 'cat-food', amountMinor: -60000, occurredOn: '2026-11-12' }),
    makeTx({ id: 't4', categoryId: 'cat-food', amountMinor: -40000, occurredOn: '2026-12-08' }),
    makeTx({ id: 't5', categoryId: 'cat-travel', amountMinor: -30000, occurredOn: '2026-12-01' }),
  ];

  it('builds weekly digest and suggests median 3-month budgets', () => {
    const digest = buildWeeklyDigest({
      today: '2026-12-09',
      transactions,
      categories,
    });
    expect(digest.thisWeekSpentMinor).toBe(40000);
    expect(digest.previousWeekSpentMinor).toBe(30000);
    expect(digest.topCategoryName).toBe('Food');

    const suggestions = suggestMonthlyBudgets({
      targetMonth: '2026-12',
      transactions,
      categories,
    });
    const foodSuggestion = suggestions.find((s) => s.categoryId === 'cat-food');
    expect(foodSuggestion?.suggestedLimitMinor).toBe(60000);
  });

  it('includes zero-spend months in the three-month median', () => {
    const suggestions = suggestMonthlyBudgets({
      targetMonth: '2026-12',
      transactions: [
        makeTx({
          id: 'one-month',
          categoryId: 'cat-travel',
          amountMinor: -30000,
          occurredOn: '2026-11-12',
        }),
      ],
      categories,
    });
    expect(suggestions.find((item) => item.categoryId === 'cat-travel')?.suggestedLimitMinor).toBe(
      0,
    );
    expect(suggestions.find((item) => item.categoryId === 'cat-travel')?.monthsSampled).toBe(3);
  });

  it('generates local alerts and answers Ask Tallyo search queries showing the tool used', () => {
    const budgets: BudgetProgress[] = [
      {
        budgetId: 'b1',
        categoryId: 'cat-food',
        month: '2026-12',
        limitMinor: 50000,
        rolloverMinor: 0,
        effectiveLimitMinor: 50000,
        spentMinor: 42000,
        remainingMinor: 8000,
        percentUsed: 84,
        isOverBudget: false,
      },
    ];
    const alerts = buildLocalAlerts({
      today: '2026-12-09',
      nowMs: 1765000000000,
      budgetsProgress: budgets,
      recurringRules: [],
      lastBackupAt: undefined,
      pendingSyncCount: 0,
      lastSyncedAt: 1765000000000,
    });
    expect(alerts.some((a) => a.kind === 'budget_warning')).toBe(true);
    expect(alerts.some((a) => a.kind === 'stale_backup')).toBe(true);

    const searchRes = runAskTallyoQuery({
      question: 'food spend last 30 days',
      today: '2026-12-09',
      transactions,
      categories,
      accounts,
    });
    expect(searchRes.toolDescription).toContain('Food');
    expect(searchRes.totalMinor).toBe(100000);
    expect(searchRes.matches).toHaveLength(2);
  });
});

describe('spending trends (F-14)', () => {
  it('calculates category history, weekday patterns, and the current no-spend streak', () => {
    const report = buildSpendingTrends({
      today: '2026-12-09',
      transactions: [
        makeTx({ id: 'a', amountMinor: -10000, occurredOn: '2026-12-07' }),
        makeTx({ id: 'b', amountMinor: -20000, occurredOn: '2026-12-01' }),
        makeTx({ id: 'c', categoryId: 'cat-travel', amountMinor: -5000, occurredOn: '2026-11-07' }),
        makeTx({
          id: 'transfer',
          amountMinor: -90000,
          occurredOn: '2026-12-08',
          transferGroupId: 'g1',
        }),
      ],
      categories: [makeCat('cat-food', 'Food'), makeCat('cat-travel', 'Travel')],
      monthsCount: 2,
    });

    expect(
      report.categorySeries.find((item) => item.categoryId === 'cat-food')?.monthlyMinor,
    ).toEqual([0, 30000]);
    expect(report.weekdayPattern.find((item) => item.day === 'Monday')?.spentMinor).toBe(10000);
    expect(report.noSpendStreakDays).toBe(2);

    expect(
      buildSpendingTrends({ today: '2026-12-09', transactions: [], categories: [], monthsCount: 1 })
        .noSpendStreakDays,
    ).toBe(0);
  });
});
