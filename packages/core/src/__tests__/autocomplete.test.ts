import { describe, expect, it } from 'vitest';
import {
  buildMerchantAutocompleteIndex,
  buildNoteAutocompleteIndex,
  filterAutocompleteSuggestions,
} from '../autocomplete.js';
import type { Transaction } from '../types.js';

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-1',
    accountId: 'acc-1',
    categoryId: 'cat-1',
    amountMinor: -10000,
    currency: 'INR',
    occurredOn: '2026-12-01',
    merchant: 'Swiggy',
    note: null,
    transferGroupId: null,
    recurringRuleId: null,
    source: 'manual',
    aiCategoryConfidence: null,
    deviceId: 'dev-1',
    version: 1,
    updatedAt: 1000,
    deletedAt: null,
    ...overrides,
  };
}

describe('merchant and note autocomplete index (E-05)', () => {
  it('groups merchants case-insensitively and preserves latest category, amount, and account', () => {
    const txs: Transaction[] = [
      makeTx({
        id: '1',
        merchant: 'swiggy',
        amountMinor: -12000,
        categoryId: 'cat-old',
        accountId: 'acc-1',
        occurredOn: '2026-12-01',
        updatedAt: 1000,
      }),
      makeTx({
        id: '2',
        merchant: 'Swiggy',
        amountMinor: -24500,
        categoryId: 'cat-food',
        accountId: 'acc-2',
        occurredOn: '2026-12-05',
        updatedAt: 2000,
      }),
      makeTx({
        id: '3',
        merchant: 'Blue Tokai',
        amountMinor: -18000,
        categoryId: 'cat-coffee',
        occurredOn: '2026-12-04',
        updatedAt: 1500,
      }),
      makeTx({
        id: '4',
        merchant: 'TransferMerchant',
        transferGroupId: 'tg-1',
        occurredOn: '2026-12-09',
      }),
    ];

    const index = buildMerchantAutocompleteIndex(txs);
    expect(index).toHaveLength(2);
    expect(index[0]).toMatchObject({
      value: 'Swiggy',
      frequency: 2,
      lastAmountMinor: 24500,
      lastType: 'expense',
      lastCategoryId: 'cat-food',
      lastAccountId: 'acc-2',
    });
    expect(index[1]?.value).toBe('Blue Tokai');
  });

  it('builds note autocomplete index and ranks prefix matches before substring matches', () => {
    const txs: Transaction[] = [
      makeTx({
        id: '1',
        merchant: 'Metro',
        note: 'Office Journey',
        amountMinor: -4000,
        occurredOn: '2026-12-03',
      }),
      makeTx({
        id: '2',
        merchant: 'Food',
        note: 'Late Night Office Meal',
        amountMinor: -15000,
        occurredOn: '2026-12-06',
      }),
    ];

    const notes = buildNoteAutocompleteIndex(txs);
    expect(notes).toHaveLength(2);

    const matches = filterAutocompleteSuggestions(notes, 'off');
    expect(matches.map((m) => m.value)).toEqual(['Office Journey', 'Late Night Office Meal']);

    // Hides suggestion once exact text is already chosen
    expect(filterAutocompleteSuggestions(notes, 'Office Journey')).toEqual([]);
  });
});
