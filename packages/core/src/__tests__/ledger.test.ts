import { describe, expect, it } from 'vitest';
import {
  ValidationError,
  buildTransferPair,
  calculateAccountBalance,
  calculateNetWorth,
  reassignCategoryTransactions,
  updateTransferPair,
  type Account,
  type Transaction,
} from '../index.js';

const NOW = 1765000000000;
const DEVICE = '0192f0c4-0000-7000-8000-000000000001';

function makeAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: '0192f0c4-0000-7000-8000-000000000010',
    name: 'HDFC Savings',
    type: 'bank',
    currency: 'INR',
    openingBalanceMinor: 100000,
    archived: false,
    updatedAt: NOW,
    deletedAt: null,
    deviceId: DEVICE,
    version: 1,
    ...overrides,
  };
}

function makeTx(overrides: Partial<Transaction> = {}): Transaction {
  return {
    id: '0192f0c4-0000-7000-8000-000000000100',
    accountId: '0192f0c4-0000-7000-8000-000000000010',
    categoryId: 'cat-food',
    amountMinor: -45000,
    currency: 'INR',
    occurredOn: '2026-12-01',
    merchant: 'Swiggy',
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

describe('ledger', () => {
  it('computes account balance from opening balance and non-deleted transactions', () => {
    const account = makeAccount({ openingBalanceMinor: 500000 });
    const txs = [
      makeTx({ id: 'tx-1', amountMinor: -45000 }),
      makeTx({ id: 'tx-2', amountMinor: 200000 }),
      makeTx({ id: 'tx-3', amountMinor: -99999, deletedAt: NOW + 1000 }),
      makeTx({ id: 'tx-other', accountId: 'other-acc', amountMinor: -10000 }),
    ];

    expect(calculateAccountBalance(account, txs)).toBe(655000);
  });

  it('computes net worth with loans subtracted as liabilities', () => {
    const bank = makeAccount({ id: 'acc-bank', type: 'bank', openingBalanceMinor: 500000 });
    const loan = makeAccount({ id: 'acc-loan', type: 'loan', openingBalanceMinor: 200000 });
    const txs = [
      makeTx({ id: 'tx-1', accountId: 'acc-bank', amountMinor: 100000 }),
      makeTx({ id: 'tx-2', accountId: 'acc-loan', amountMinor: -50000 }),
    ];
    // bank = 600000 asset; loan = 150000 liability -> net worth = 450000
    expect(calculateNetWorth([bank, loan], txs)).toBe(450000);
  });

  it('creates paired transfer rows with opposite signs and shared transferGroupId', () => {
    const pair = buildTransferPair({
      fromTxId: 'tx-out',
      toTxId: 'tx-in',
      transferGroupId: 'grp-1',
      fromAccountId: 'acc-bank',
      toAccountId: 'acc-wallet',
      amountMinor: 150000,
      currency: 'INR',
      occurredOn: '2026-12-06',
      note: 'UPI wallet topup',
      now: NOW,
      deviceId: DEVICE,
    });

    expect(pair.outgoing.amountMinor).toBe(-150000);
    expect(pair.incoming.amountMinor).toBe(150000);
    expect(pair.outgoing.transferGroupId).toBe('grp-1');
    expect(pair.incoming.transferGroupId).toBe('grp-1');
    expect(pair.outgoing.categoryId).toBeNull();
    expect(pair.incoming.categoryId).toBeNull();
  });

  it('rejects self-transfers or non-positive transfer amounts', () => {
    expect(() =>
      buildTransferPair({
        fromTxId: 'a',
        toTxId: 'b',
        transferGroupId: 'g',
        fromAccountId: 'same',
        toAccountId: 'same',
        amountMinor: 100,
        currency: 'INR',
        occurredOn: '2026-12-06',
        now: NOW,
        deviceId: DEVICE,
      }),
    ).toThrow(ValidationError);

    expect(() =>
      buildTransferPair({
        fromTxId: 'a',
        toTxId: 'b',
        transferGroupId: 'g',
        fromAccountId: 'a1',
        toAccountId: 'a2',
        amountMinor: 0,
        currency: 'INR',
        occurredOn: '2026-12-06',
        now: NOW,
        deviceId: DEVICE,
      }),
    ).toThrow(ValidationError);
  });

  it('updates both transfer rows atomically when amount or date changes', () => {
    const pair = buildTransferPair({
      fromTxId: 'tx-out',
      toTxId: 'tx-in',
      transferGroupId: 'grp-1',
      fromAccountId: 'acc-bank',
      toAccountId: 'acc-wallet',
      amountMinor: 150000,
      currency: 'INR',
      occurredOn: '2026-12-06',
      now: NOW,
      deviceId: DEVICE,
    });

    const updated = updateTransferPair(pair.outgoing, pair.incoming, {
      amountMinor: 250000,
      occurredOn: '2026-12-07',
      note: 'Updated topup',
      now: NOW + 5000,
      deviceId: DEVICE,
    });

    expect(updated.outgoing.amountMinor).toBe(-250000);
    expect(updated.incoming.amountMinor).toBe(250000);
    expect(updated.outgoing.occurredOn).toBe('2026-12-07');
    expect(updated.incoming.occurredOn).toBe('2026-12-07');
    expect(updated.outgoing.version).toBe(2);
    expect(updated.incoming.version).toBe(2);
  });

  it('reassigns category on matching non-deleted transactions', () => {
    const txs = [
      makeTx({ id: 'tx-1', categoryId: 'cat-old' }),
      makeTx({ id: 'tx-2', categoryId: 'cat-other' }),
      makeTx({ id: 'tx-3', categoryId: 'cat-old', deletedAt: NOW }),
    ];

    const updated = reassignCategoryTransactions(txs, 'cat-old', 'cat-new', NOW + 100, DEVICE);
    expect(updated).toHaveLength(1);
    expect(updated[0]?.id).toBe('tx-1');
    expect(updated[0]?.categoryId).toBe('cat-new');
    expect(updated[0]?.version).toBe(2);
  });
});
