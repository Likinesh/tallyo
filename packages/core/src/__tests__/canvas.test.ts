import { describe, expect, it } from 'vitest';
import { buildExpenseCanvasAnalytics } from '../canvas.js';
import { formatMoney } from '../format.js';
import type { Budget, Category, Transaction } from '../types.js';

function makeCat(id: string, name: string, color = '#4F46E5'): Category {
  return {
    id,
    name,
    parentId: null,
    kind: 'expense',
    icon: null,
    color,
    updatedAt: 1,
    deletedAt: null,
    deviceId: 'dev-1',
    version: 1,
  };
}

function makeTx(
  id: string,
  occurredOn: string,
  amountMinor: number,
  categoryId: string | null,
  merchant: string,
  updatedAt = 1,
): Transaction {
  return {
    id,
    accountId: 'acc-1',
    categoryId,
    amountMinor,
    currency: 'INR',
    occurredOn,
    merchant,
    note: null,
    transferGroupId: null,
    recurringRuleId: null,
    source: 'import',
    aiCategoryConfidence: null,
    updatedAt,
    deletedAt: null,
    deviceId: 'dev-1',
    version: 1,
  };
}

describe('buildExpenseCanvasAnalytics', () => {
  const categories: Category[] = [
    makeCat('cat-1rk', '1RK GGN', '#4F46E5'),
    makeCat('cat-pg', 'Noida PG', '#2563EB'),
    makeCat('cat-food', 'Food', '#F59E0B'),
    makeCat('cat-train', 'Train', '#0EA5E9'),
  ];

  const txs: Transaction[] = [
    makeTx('t1', '2026-08-16', -326345, 'cat-train', 'BZA - NDLS', 1),
    makeTx('t2', '2026-08-20', -1200000, 'cat-pg', 'Noida Boys PG Rent + Deposit', 2),
    makeTx('t3', '2026-09-23', -2013000, 'cat-1rk', 'Room Rent + Deposit', 3),
    makeTx('t4', '2026-09-23', -43400, 'cat-food', 'Eggs + Bread + Travel', 4),
    makeTx('t5a', '2026-10-04', -1617000, 'cat-1rk', 'Oct Rent', 5),
    makeTx('t5b', '2026-11-04', -1152000, 'cat-1rk', 'Nov Rent', 6),
    makeTx('t5c', '2026-11-20', -1500000, 'cat-food', 'Nov Living', 7),
    makeTx('t5d', '2026-12-03', -1661600, 'cat-1rk', 'Dec Rent', 8),
    makeTx('t5e', '2026-12-07', -1447713, 'cat-food', 'Dec Living', 9),
    makeTx('t6', '2026-12-05', -500000, 'cat-1rk', 'Extra housing', 10),
    // Soft-deleted and transfer rows must be excluded
    {
      ...makeTx('t-del', '2026-12-07', -99900, 'cat-food', 'Deleted', 7),
      deletedAt: 99,
    },
    {
      ...makeTx('t-xfer', '2026-12-07', -50000, null, 'Transfer', 8),
      transferGroupId: 'xg-1',
    },
  ];

  const budgets: Budget[] = [
    {
      id: 'b-food-dec',
      categoryId: 'cat-food',
      month: '2026-12',
      limitMinor: 3000000,
      rollover: false,
      updatedAt: 1,
      deletedAt: null,
      deviceId: 'dev-1',
      version: 1,
    },
  ];

  it('computes exact totals, rent-excluded daily burn over 114 inclusive days, peak day, and shares', () => {
    const res = buildExpenseCanvasAnalytics({
      transactions: txs,
      categories,
      budgets,
      scopeMonth: 'ALL',
    });

    expect(res.availableMonths).toEqual(['2026-08', '2026-09', '2026-10', '2026-11', '2026-12']);
    expect(res.kpis.totalSpentMinor).toBe(11461058);
    expect(formatMoney(res.kpis.totalSpentMinor)).toBe('₹1,14,610.58');
    expect(res.kpis.housingSpentMinor).toBe(8143600);
    expect(res.kpis.routineLivingSpentMinor).toBe(3317458);
    expect(res.kpis.calendarDays).toBe(114);
    expect(res.kpis.dailyAverageExclRentMinor).toBe(29101);
    expect(formatMoney(res.kpis.dailyAverageExclRentMinor)).toBe('₹291.01');
    expect(res.kpis.highestCategory?.categoryName).toBe('1RK GGN');
    expect(res.kpis.highestCategory?.spentMinor).toBe(6943600);
    expect(res.kpis.peakDay?.occurredOn).toBe('2026-09-23');
    expect(res.kpis.peakDay?.spentMinor).toBe(2056400);
    expect(res.kpis.loggedDatesCount).toBe(9);
    expect(res.kpis.transactionCount).toBe(10);

    expect(res.monthlyComparison).toHaveLength(5);
    expect(res.monthlyComparison[0]?.shortLabel).toBe("Aug '26");
    expect(res.monthlyComparison[1]?.housingSpentMinor).toBe(2013000);

    // Ledger day totals attach to the last row of each day group
    const sepRows = res.ledgerRows.filter((r) => r.occurredOn === '2026-09-23');
    expect(sepRows).toHaveLength(2);
    expect(sepRows[0]?.isSameDayContinuation).toBe(false);
    expect(sepRows[0]?.dayTotalMinor).toBeNull();
    expect(sepRows[1]?.isSameDayContinuation).toBe(true);
    expect(sepRows[1]?.dayTotalMinor).toBe(2056400);

    // Housing payments list
    expect(res.housingPayments).toHaveLength(6);
    expect(res.totalHousingMinor).toBe(8143600);
  });

  it('scopes KPIs, ledger, and budget comparisons when filtered to a specific month', () => {
    const res = buildExpenseCanvasAnalytics({
      transactions: txs,
      categories,
      budgets,
      scopeMonth: '2026-12',
    });

    expect(res.scopeMonth).toBe('2026-12');
    expect(res.kpis.totalSpentMinor).toBe(3609313);
    expect(res.kpis.housingSpentMinor).toBe(2161600);
    expect(res.kpis.routineLivingSpentMinor).toBe(1447713);
    expect(res.kpis.calendarDays).toBe(5);
    expect(res.kpis.dailyAverageExclRentMinor).toBe(289543);
    const foodBudget = res.budgetComparison.find((b) => b.categoryName === 'Food');
    expect(foodBudget?.targetMinor).toBe(3000000);
    expect(foodBudget?.actualSpentMinor).toBe(1447713);
    expect(foodBudget?.varianceMinor).toBe(1552287);
    expect(foodBudget?.percentUsed).toBe(48);
  });

  it('subtracts consolidated Rent & PG and Housing categories from Living Routine', () => {
    const consolidatedCats: Category[] = [
      makeCat('0192f0c4-0000-7000-8000-000000000105', 'Housing', '#8B5CF6'),
      makeCat('0192f0c4-0000-7000-8000-000000000301', 'Rent & PG', '#8B5CF6'),
      makeCat('0192f0c4-0000-7000-8000-000000000315', 'Dining Out & Delivery', '#EF4444'),
    ];
    const sampleTxs: Transaction[] = [
      makeTx(
        't-rent',
        '2026-08-05',
        -1200000,
        '0192f0c4-0000-7000-8000-000000000301',
        'Gurugram 1RK',
        1,
      ),
      makeTx('t-food', '2026-08-10', -743645, '0192f0c4-0000-7000-8000-000000000315', 'Swiggy', 2),
    ];

    const res = buildExpenseCanvasAnalytics({
      transactions: sampleTxs,
      categories: consolidatedCats,
      budgets: [],
      scopeMonth: 'ALL',
    });

    expect(res.kpis.totalSpentMinor).toBe(1943645);
    expect(res.kpis.housingSpentMinor).toBe(1200000);
    expect(res.kpis.routineLivingSpentMinor).toBe(743645);
    expect(res.monthlyComparison[0]?.housingSpentMinor).toBe(1200000);
    expect(res.monthlyComparison[0]?.livingRoutineMinor).toBe(743645);
    expect(res.housingPayments).toHaveLength(1);
  });
});
