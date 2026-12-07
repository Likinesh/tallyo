import { parseLocalDate } from './dates.js';
import { CurrencyMismatchError, ValidationError } from './errors.js';
import { addMoney, subtractMoney } from './money.js';
import type { Account, Transaction } from './types.js';

/** Compute an account's current balance from opening balance plus non-deleted transactions. */
export function calculateAccountBalance(
  account: Pick<Account, 'id' | 'openingBalanceMinor'>,
  transactions: readonly Pick<Transaction, 'accountId' | 'amountMinor' | 'deletedAt'>[],
): number {
  let balance = account.openingBalanceMinor;
  for (const tx of transactions) {
    if (tx.deletedAt === null && tx.accountId === account.id) {
      balance = addMoney(balance, tx.amountMinor);
    }
  }
  return balance;
}

/** Compute total net worth across accounts (loans counted as liabilities). */
export function calculateNetWorth(
  accounts: readonly Pick<Account, 'id' | 'type' | 'openingBalanceMinor' | 'deletedAt'>[],
  transactions: readonly Pick<Transaction, 'accountId' | 'amountMinor' | 'deletedAt'>[],
): number {
  let netWorth = 0;
  for (const account of accounts) {
    if (account.deletedAt !== null) continue;
    const balance = calculateAccountBalance(account, transactions);
    if (account.type === 'loan') {
      netWorth = subtractMoney(netWorth, balance);
    } else {
      netWorth = addMoney(netWorth, balance);
    }
  }
  return netWorth;
}

/** Input parameters for building a linked transfer transaction pair. */
export interface BuildTransferPairInput {
  fromTxId: string;
  toTxId: string;
  transferGroupId: string;
  fromAccountId: string;
  toAccountId: string;
  amountMinor: number;
  currency: string;
  occurredOn: string;
  note?: string | null;
  now: number;
  deviceId: string;
}

/** Build two linked transfer rows with opposite signs and a shared transferGroupId. */
export function buildTransferPair(input: BuildTransferPairInput): {
  outgoing: Transaction;
  incoming: Transaction;
} {
  if (input.fromAccountId === input.toAccountId) {
    throw new ValidationError('Transfer source and destination accounts must differ');
  }
  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    throw new ValidationError('Transfer amountMinor must be a positive integer');
  }
  parseLocalDate(input.occurredOn);

  const base = {
    categoryId: null,
    currency: input.currency.toUpperCase(),
    occurredOn: input.occurredOn,
    merchant: null,
    note: input.note ?? null,
    transferGroupId: input.transferGroupId,
    recurringRuleId: null,
    source: 'manual' as const,
    aiCategoryConfidence: null,
    updatedAt: input.now,
    deletedAt: null,
    deviceId: input.deviceId,
    version: 1,
  };

  return {
    outgoing: {
      ...base,
      id: input.fromTxId,
      accountId: input.fromAccountId,
      amountMinor: -input.amountMinor,
    },
    incoming: {
      ...base,
      id: input.toTxId,
      accountId: input.toAccountId,
      amountMinor: input.amountMinor,
    },
  };
}

/** Input parameters for editing an existing linked transfer pair. */
export interface UpdateTransferPairInput {
  amountMinor?: number;
  occurredOn?: string;
  note?: string | null;
  now: number;
  deviceId: string;
}

/** Update both legs of a transfer pair consistently and bump their versions. */
export function updateTransferPair(
  outgoing: Transaction,
  incoming: Transaction,
  patch: UpdateTransferPairInput,
): { outgoing: Transaction; incoming: Transaction } {
  if (
    !outgoing.transferGroupId ||
    outgoing.transferGroupId !== incoming.transferGroupId ||
    outgoing.amountMinor >= 0 ||
    incoming.amountMinor <= 0
  ) {
    throw new ValidationError('Invalid transfer pair provided for update');
  }
  if (outgoing.currency !== incoming.currency) {
    throw new CurrencyMismatchError(outgoing.currency, incoming.currency);
  }

  const nextMagnitude = patch.amountMinor ?? incoming.amountMinor;
  if (!Number.isSafeInteger(nextMagnitude) || nextMagnitude <= 0) {
    throw new ValidationError('Transfer amountMinor must be a positive integer');
  }
  const nextDate = patch.occurredOn ?? outgoing.occurredOn;
  parseLocalDate(nextDate);
  const nextNote = patch.note !== undefined ? patch.note : outgoing.note;

  return {
    outgoing: {
      ...outgoing,
      amountMinor: -nextMagnitude,
      occurredOn: nextDate,
      note: nextNote,
      updatedAt: patch.now,
      deviceId: patch.deviceId,
      version: outgoing.version + 1,
    },
    incoming: {
      ...incoming,
      amountMinor: nextMagnitude,
      occurredOn: nextDate,
      note: nextNote,
      updatedAt: patch.now,
      deviceId: patch.deviceId,
      version: incoming.version + 1,
    },
  };
}

/** Reassign non-deleted transactions from one category to a replacement category. */
export function reassignCategoryTransactions(
  transactions: readonly Transaction[],
  fromCategoryId: string,
  toCategoryId: string,
  now: number,
  deviceId: string,
): Transaction[] {
  if (fromCategoryId === toCategoryId) {
    throw new ValidationError('Replacement category must differ from the deleted category');
  }
  const updated: Transaction[] = [];
  for (const tx of transactions) {
    if (tx.deletedAt === null && tx.categoryId === fromCategoryId) {
      updated.push({
        ...tx,
        categoryId: toCategoryId,
        updatedAt: now,
        deviceId,
        version: tx.version + 1,
      });
    }
  }
  return updated;
}
