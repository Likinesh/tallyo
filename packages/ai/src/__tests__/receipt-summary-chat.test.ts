import { describe, expect, it } from 'vitest';
import { createFixedClock } from '@tallyo/core';
import {
  buildMonthlySummaryAggregates,
  executeChatTool,
  generateMonthlySummaryText,
  parseReceiptText,
  runFinanceChat,
  type CloudAiProvider,
} from '../index.js';

describe('receipt parser, monthly summary, and tool-calling chat (T3.6, T3.7, T4.4)', () => {
  it('extracts total, date, and merchant from Indian thermal receipt OCR text', () => {
    const sampleReceipt = `
      TAX INVOICE
      THIRD WAVE COFFEE ROASTERS
      GSTIN: 29AABCT1234F1Z5
      Date: 05/12/2026
      Cappuccino x2      440.00
      Croissant          180.00
      CGST 2.5%           15.50
      SGST 2.5%           15.50
      Grand Total:    ₹651.00
      Thank you for visiting!
    `;

    const draft = parseReceiptText(sampleReceipt, '2026-12-06');
    expect(draft.merchant).toContain('THIRD WAVE COFFEE ROASTERS');
    expect(draft.occurredOn).toBe('2026-12-05');
    expect(draft.amountMinor).toBe(-65100);
  });

  it('builds deterministic monthly summary aggregates and verifies numbers match output', async () => {
    const aggregates = buildMonthlySummaryAggregates({
      month: '2026-12',
      previousMonthExpenseMinor: 200000,
      transactions: [
        {
          id: '1',
          accountId: 'a1',
          categoryId: 'c-food',
          amountMinor: -150000,
          currency: 'INR',
          occurredOn: '2026-12-05',
          merchant: 'Swiggy',
          note: null,
          transferGroupId: null,
          recurringRuleId: null,
          source: 'manual',
          aiCategoryConfidence: null,
          updatedAt: 1,
          deletedAt: null,
          deviceId: 'd1',
          version: 1,
        },
        {
          id: '2',
          accountId: 'a1',
          categoryId: 'c-sal',
          amountMinor: 8500000,
          currency: 'INR',
          occurredOn: '2026-12-01',
          merchant: 'Employer',
          note: null,
          transferGroupId: null,
          recurringRuleId: null,
          source: 'manual',
          aiCategoryConfidence: null,
          updatedAt: 1,
          deletedAt: null,
          deviceId: 'd1',
          version: 1,
        },
      ],
      categoryNamesById: { 'c-food': 'Food and Dining', 'c-sal': 'Salary' },
      budgetProgress: [],
    });

    expect(aggregates.totalExpenseMinor).toBe(150000);
    expect(aggregates.totalIncomeMinor).toBe(8500000);
    expect(aggregates.momChangePercent).toBe(-25);

    const offlineSummary = await generateMonthlySummaryText(aggregates);
    expect(offlineSummary.text).toContain('1,500');
    expect(offlineSummary.text).toContain('85,000');
    expect(offlineSummary.aggregates.totalExpenseMinor).toBe(150000);
  });

  it('executes local finance chat query tools and redacts search rows', async () => {
    const clock = createFixedClock(1765000000000);
    const data = {
      accounts: [
        {
          id: 'a1',
          name: 'HDFC Bank',
          type: 'bank' as const,
          currency: 'INR',
          openingBalanceMinor: 100000,
          archived: false,
          updatedAt: clock.now(),
          deletedAt: null,
          deviceId: 'd1',
          version: 1,
        },
      ],
      categories: [{ id: 'c-food', name: 'Food and Dining' }],
      transactions: [
        {
          id: 't1',
          accountId: 'a1',
          categoryId: 'c-food',
          amountMinor: -45000,
          currency: 'INR',
          occurredOn: '2026-12-05',
          merchant: 'UPI/9876543210@okicici/Swiggy',
          note: 'Paid to Rahul Sharma',
          transferGroupId: null,
          recurringRuleId: null,
          source: 'manual' as const,
          aiCategoryConfidence: null,
          updatedAt: clock.now(),
          deletedAt: null,
          deviceId: 'd1',
          version: 1,
        },
      ],
    };

    const searchRes = executeChatTool(
      { name: 'transactions_search', arguments: { text: 'swiggy', limit: 5 } },
      data,
    ) as { rows: { merchant: string; note: string }[] };
    expect(searchRes.rows[0]?.merchant).not.toContain('9876543210@okicici');
    expect(searchRes.rows[0]?.note).not.toContain('Rahul Sharma');

    const mockProvider: CloudAiProvider = {
      name: 'mock',
      async categorize() {
        return { categoryName: 'Food and Dining', confidence: 0.9 };
      },
      async parseNaturalLanguage() {
        return {
          amountMinor: null,
          currency: 'INR',
          occurredOn: null,
          merchant: null,
          type: 'expense',
          categoryName: null,
        };
      },
      async summarize() {
        return 'Summary';
      },
      async chatWithTools(params) {
        const bal = params.executeTool({ name: 'account_balances', arguments: {} }) as {
          accounts: { name: string; balanceMinor: number }[];
        };
        return {
          answer: `Your ${bal.accounts[0]?.name} balance is ₹${((bal.accounts[0]?.balanceMinor ?? 0) / 100).toFixed(2)}.`,
          toolCalls: [{ name: 'account_balances', result: bal }],
        };
      },
    };

    const reply = await runFinanceChat({
      question: 'What is my balance?',
      data,
      provider: mockProvider,
    });
    expect(reply.answer).toContain('HDFC Bank');
    expect(reply.answer).toContain('550.00');
  });
});
