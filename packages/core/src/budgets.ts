import { getMonthRange, shiftMonthKey } from './dates.js';
import { addMoney, subtractMoney } from './money.js';
import type { Budget, Category, Transaction } from './types.js';

/** Calculated progress metrics for a monthly category budget. */
export interface BudgetProgress {
  budgetId: string;
  categoryId: string;
  month: string;
  limitMinor: number;
  rolloverMinor: number;
  effectiveLimitMinor: number;
  spentMinor: number;
  remainingMinor: number;
  percentUsed: number;
  isOverBudget: boolean;
}

function collectCategoryTreeIds(
  rootCategoryId: string,
  categories: readonly Pick<Category, 'id' | 'parentId' | 'deletedAt'>[],
): Set<string> {
  const ids = new Set<string>([rootCategoryId]);
  for (const cat of categories) {
    if (cat.deletedAt === null && cat.parentId === rootCategoryId) {
      ids.add(cat.id);
    }
  }
  return ids;
}

function calculateSpentForMonth(
  categoryIds: ReadonlySet<string>,
  month: string,
  transactions: readonly Pick<
    Transaction,
    'categoryId' | 'amountMinor' | 'occurredOn' | 'transferGroupId' | 'deletedAt'
  >[],
): number {
  const { start, end } = getMonthRange(month);
  let spent = 0;
  for (const tx of transactions) {
    if (tx.deletedAt !== null) continue;
    if (tx.transferGroupId !== null) continue;
    if (tx.categoryId === null || !categoryIds.has(tx.categoryId)) continue;
    if (tx.occurredOn < start || tx.occurredOn > end) continue;
    if (tx.amountMinor < 0) {
      spent = addMoney(spent, Math.abs(tx.amountMinor));
    }
  }
  return spent;
}

/** Calculate monthly budget spent, rollover, remaining balance, and over-budget flag. */
export function calculateBudgetProgress(
  budget: Budget,
  transactions: readonly Pick<
    Transaction,
    'categoryId' | 'amountMinor' | 'occurredOn' | 'transferGroupId' | 'deletedAt'
  >[],
  categories: readonly Pick<Category, 'id' | 'parentId' | 'deletedAt'>[],
  previousMonthBudget?: Budget | null,
): BudgetProgress {
  const categoryIds = collectCategoryTreeIds(budget.categoryId, categories);
  const spentMinor = calculateSpentForMonth(categoryIds, budget.month, transactions);

  let rolloverMinor = 0;
  if (budget.rollover && previousMonthBudget && previousMonthBudget.deletedAt === null) {
    const expectedPrevMonth = shiftMonthKey(budget.month, -1);
    if (
      previousMonthBudget.categoryId === budget.categoryId &&
      previousMonthBudget.month === expectedPrevMonth
    ) {
      const prevSpent = calculateSpentForMonth(categoryIds, expectedPrevMonth, transactions);
      rolloverMinor = subtractMoney(previousMonthBudget.limitMinor, prevSpent);
    }
  }

  const effectiveLimitMinor = Math.max(0, addMoney(budget.limitMinor, rolloverMinor));
  const remainingMinor = subtractMoney(effectiveLimitMinor, spentMinor);
  const percentUsed =
    effectiveLimitMinor > 0 ? Math.round((spentMinor / effectiveLimitMinor) * 100) : 0;

  return {
    budgetId: budget.id,
    categoryId: budget.categoryId,
    month: budget.month,
    limitMinor: budget.limitMinor,
    rolloverMinor,
    effectiveLimitMinor,
    spentMinor,
    remainingMinor,
    percentUsed,
    isOverBudget: spentMinor > effectiveLimitMinor,
  };
}
