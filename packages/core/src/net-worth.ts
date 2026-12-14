import { diffDays, getMonthRange, shiftMonthKey } from './dates.js';
import { addMoney, subtractMoney } from './money.js';
import type { Account, Goal, Transaction } from './types.js';

/** Progress calculation for a savings goal (FR-18). */
export interface GoalProgress {
  goalId: string;
  name: string;
  targetMinor: number;
  savedMinor: number;
  dueOn: string | null;
  remainingMinor: number;
  percentComplete: number;
  requiredMonthlyMinor: number | null;
  requiredDailyMinor: number | null;
}

/** Monthly net worth snapshot point (FR-18). */
export interface NetWorthPoint {
  month: string;
  assetsMinor: number;
  liabilitiesMinor: number;
  netWorthMinor: number;
}

/** Calculate progress percentage, remaining amount, and required monthly savings for a goal. */
export function calculateGoalProgress(goal: Goal, today: string): GoalProgress {
  const remainingMinor = Math.max(0, subtractMoney(goal.targetMinor, goal.savedMinor));
  const percentComplete =
    goal.targetMinor > 0
      ? Math.min(100, Math.round((goal.savedMinor / goal.targetMinor) * 100))
      : 0;

  let requiredMonthlyMinor: number | null = null;
  let requiredDailyMinor: number | null = null;
  if (goal.dueOn && remainingMinor > 0) {
    const daysLeft = diffDays(today, goal.dueOn);
    if (daysLeft > 0) {
      const monthsLeft = Math.max(1, Math.round(daysLeft / 30));
      requiredMonthlyMinor = Math.ceil(remainingMinor / monthsLeft);
      requiredDailyMinor = Math.ceil(remainingMinor / daysLeft);
    } else {
      requiredMonthlyMinor = remainingMinor;
      requiredDailyMinor = remainingMinor;
    }
  }

  return {
    goalId: goal.id,
    name: goal.name,
    targetMinor: goal.targetMinor,
    savedMinor: goal.savedMinor,
    dueOn: goal.dueOn,
    remainingMinor,
    percentComplete,
    requiredMonthlyMinor,
    requiredDailyMinor,
  };
}

/** Reconstruct a monthly net worth timeline ending at endMonth over monthsCount months. */
export function calculateNetWorthTimeline(
  accounts: readonly Account[],
  transactions: readonly Transaction[],
  endMonth: string,
  monthsCount = 6,
): NetWorthPoint[] {
  const startMonth = shiftMonthKey(endMonth, -(monthsCount - 1));
  const points: NetWorthPoint[] = [];

  for (let i = 0; i < monthsCount; i++) {
    const month = shiftMonthKey(startMonth, i);
    const { end } = getMonthRange(month);
    let assetsMinor = 0;
    let liabilitiesMinor = 0;

    for (const acc of accounts) {
      if (acc.deletedAt !== null) continue;
      let balance = acc.openingBalanceMinor;
      for (const tx of transactions) {
        if (tx.deletedAt === null && tx.accountId === acc.id && tx.occurredOn <= end) {
          balance = addMoney(balance, tx.amountMinor);
        }
      }
      if (acc.type === 'loan') {
        liabilitiesMinor = addMoney(liabilitiesMinor, Math.max(0, balance));
      } else {
        assetsMinor = addMoney(assetsMinor, balance);
      }
    }

    points.push({
      month,
      assetsMinor,
      liabilitiesMinor,
      netWorthMinor: subtractMoney(assetsMinor, liabilitiesMinor),
    });
  }

  return points;
}
