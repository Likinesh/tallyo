import { addDays } from './dates.js';
import type { AccountType } from './types.js';

/** Individual step state inside the first-run onboarding checklist. */
export interface OnboardingChecklistItem {
  id: 'account' | 'transaction' | 'budget' | 'backup';
  label: string;
  done: boolean;
}

/** Summary of onboarding milestone progress computed from local ledger state. */
export interface OnboardingChecklistSummary {
  items: OnboardingChecklistItem[];
  completedCount: number;
  totalCount: number;
  allComplete: boolean;
}

/** Synthetic demo dataset bundle for exploring Tallyo without real financial records. */
export interface SyntheticDemoDataset {
  accounts: { name: string; type: AccountType; openingBalanceMinor: number }[];
  transactions: {
    accountIndex: number;
    categoryName: string;
    amountMinor: number;
    occurredOn: string;
    merchant: string;
    note: string;
  }[];
  budgets: { categoryName: string; month: string; limitMinor: number }[];
  goals: { name: string; targetMinor: number; savedMinor: number; dueOn: string }[];
}

/** Compute onboarding checklist status from current user ledger counts and backup state. */
export function buildOnboardingChecklist(input: {
  accountsCount: number;
  transactionsCount: number;
  budgetsCount: number;
  lastBackupAt: string | null | undefined;
}): OnboardingChecklistSummary {
  const items: OnboardingChecklistItem[] = [
    {
      id: 'account',
      label: 'Create or verify your first account',
      done: input.accountsCount > 0,
    },
    {
      id: 'transaction',
      label: 'Record or import your first transaction',
      done: input.transactionsCount > 0,
    },
    {
      id: 'budget',
      label: 'Set a monthly category budget',
      done: input.budgetsCount > 0,
    },
    {
      id: 'backup',
      label: 'Export an encrypted recovery backup',
      done: Boolean(input.lastBackupAt && input.lastBackupAt.trim().length > 0),
    },
  ];
  const completedCount = items.filter((i) => i.done).length;
  return {
    items,
    completedCount,
    totalCount: items.length,
    allComplete: completedCount === items.length,
  };
}

/** Generate a deterministic synthetic demo dataset anchored on the supplied calendar date. */
export function buildSyntheticDemoDataset(today: string): SyntheticDemoDataset {
  const month = today.slice(0, 7);
  return {
    accounts: [
      { name: 'Demo Bank Checking', type: 'bank', openingBalanceMinor: 5_000_000 },
      { name: 'Demo UPI Wallet', type: 'wallet', openingBalanceMinor: 350_000 },
    ],
    transactions: [
      {
        accountIndex: 0,
        categoryName: 'Salary',
        amountMinor: 8_500_000,
        occurredOn: addDays(today, -14),
        merchant: 'Acme Tech Payroll',
        note: '[Demo] Monthly salary',
      },
      {
        accountIndex: 0,
        categoryName: 'Rent',
        amountMinor: -1_850_000,
        occurredOn: addDays(today, -10),
        merchant: 'Horizon Residency',
        note: '[Demo] Monthly rent',
      },
      {
        accountIndex: 1,
        categoryName: 'Food',
        amountMinor: -42_000,
        occurredOn: addDays(today, -7),
        merchant: 'FreshMart Groceries',
        note: '[Demo] Weekly produce',
      },
      {
        accountIndex: 1,
        categoryName: 'Travel',
        amountMinor: -15_000,
        occurredOn: addDays(today, -5),
        merchant: 'Metro Smart Card',
        note: '[Demo] Commute recharge',
      },
      {
        accountIndex: 1,
        categoryName: 'Food',
        amountMinor: -24_500,
        occurredOn: addDays(today, -3),
        merchant: 'Blue Tokai Coffee',
        note: '[Demo] Breakfast & coffee',
      },
      {
        accountIndex: 0,
        categoryName: 'Bills & Utilities',
        amountMinor: -99_900,
        occurredOn: addDays(today, -2),
        merchant: 'City Fiber Internet',
        note: '[Demo] Broadband bill',
      },
      {
        accountIndex: 1,
        categoryName: 'Food',
        amountMinor: -64_000,
        occurredOn: addDays(today, -1),
        merchant: 'Biryani House',
        note: '[Demo] Dinner with friends',
      },
      {
        accountIndex: 1,
        categoryName: 'Travel',
        amountMinor: -12_000,
        occurredOn: today,
        merchant: 'City Cab',
        note: '[Demo] Morning ride',
      },
    ],
    budgets: [
      { categoryName: 'Food', month, limitMinor: 800_000 },
      { categoryName: 'Travel', month, limitMinor: 300_000 },
    ],
    goals: [
      {
        name: '[Demo] Emergency Cushion',
        targetMinor: 10_000_000,
        savedMinor: 2_500_000,
        dueOn: addDays(today, 180),
      },
    ],
  };
}
