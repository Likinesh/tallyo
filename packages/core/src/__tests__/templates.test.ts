import { describe, expect, it } from 'vitest';
import {
  DEFAULT_QUICK_TEMPLATES,
  buildRepeatLastDraft,
  parseQuickTemplatesJson,
  removeQuickTemplate,
  serializeQuickTemplatesJson,
  upsertQuickTemplate,
} from '../templates.js';
import type { Transaction } from '../types.js';

function makeTx(overrides: Partial<Transaction>): Transaction {
  return {
    id: 'tx-1',
    accountId: 'acc-1',
    categoryId: 'cat-1',
    amountMinor: -15000,
    currency: 'INR',
    occurredOn: '2026-12-08',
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

describe('quick add templates and repeat last (E-02)', () => {
  it('returns default starter templates when settings value is missing or malformed', () => {
    expect(parseQuickTemplatesJson(undefined)).toEqual(DEFAULT_QUICK_TEMPLATES);
    expect(parseQuickTemplatesJson(null)).toEqual(DEFAULT_QUICK_TEMPLATES);
    expect(parseQuickTemplatesJson('{not-json')).toEqual(DEFAULT_QUICK_TEMPLATES);
    expect(parseQuickTemplatesJson('[]')).toEqual([]);
  });

  it('round-trips custom templates with upsert and removal', () => {
    const added = upsertQuickTemplate([], {
      id: 'tpl-coffee',
      label: 'Coffee ₹120',
      type: 'expense',
      amountMinor: 12000,
      merchant: 'Blue Tokai',
      categoryName: 'Food',
      categoryId: 'cat-food',
      accountId: 'acc-hdfc',
      note: 'Morning brew',
    });

    const serialized = serializeQuickTemplatesJson(added);
    const parsed = parseQuickTemplatesJson(serialized);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.merchant).toBe('Blue Tokai');

    const updated = upsertQuickTemplate(parsed, {
      id: 'tpl-coffee',
      label: 'Coffee ₹140',
      type: 'expense',
      amountMinor: 14000,
      merchant: 'Blue Tokai',
      categoryName: 'Food',
      categoryId: 'cat-food',
      accountId: 'acc-hdfc',
      note: null,
    });
    expect(updated).toHaveLength(1);
    expect(updated[0]?.amountMinor).toBe(14000);

    expect(removeQuickTemplate(updated, 'tpl-coffee')).toEqual([]);
  });

  it('picks the most recent non-transfer transaction for Repeat Last', () => {
    const txs: Transaction[] = [
      makeTx({
        id: 'tx-old',
        occurredOn: '2026-12-01',
        updatedAt: 5000,
        merchant: 'Old Shop',
        amountMinor: -5000,
      }),
      makeTx({
        id: 'tx-transfer',
        occurredOn: '2026-12-10',
        updatedAt: 9000,
        transferGroupId: 'tg-1',
        merchant: null,
        amountMinor: -20000,
      }),
      makeTx({
        id: 'tx-latest',
        occurredOn: '2026-12-09',
        updatedAt: 7000,
        merchant: 'Andhra Bhawan',
        amountMinor: -29600,
        categoryId: 'cat-food',
        accountId: 'acc-sbi',
        note: 'Lunch',
      }),
    ];

    const draft = buildRepeatLastDraft(txs);
    expect(draft).toEqual({
      type: 'expense',
      amountMinor: 29600,
      merchant: 'Andhra Bhawan',
      categoryId: 'cat-food',
      accountId: 'acc-sbi',
      note: 'Lunch',
    });
    expect(buildRepeatLastDraft(txs.filter((item) => item.id === 'tx-transfer'))).toBeNull();
  });
});
