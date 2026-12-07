import { describe, expect, it } from 'vitest';
import {
  parseNaturalLanguageRule,
  parseNaturalLanguageWithFallback,
  type CloudAiProvider,
} from '../index.js';

const TODAY = '2026-12-06'; // Sunday

const PHRASE_CASES: readonly {
  phrase: string;
  amountMinor: number | null;
  type: 'expense' | 'income' | 'transfer';
  occurredOn: string | null;
  merchantContains?: string;
}[] = [
  {
    phrase: 'spent 450 on Swiggy yesterday',
    amountMinor: -45000,
    type: 'expense',
    occurredOn: '2026-12-05',
    merchantContains: 'Swiggy',
  },
  {
    phrase: 'paid 1200 at Zomato today',
    amountMinor: -120000,
    type: 'expense',
    occurredOn: '2026-12-06',
    merchantContains: 'Zomato',
  },
  {
    phrase: '4.5k for groceries at BigBasket',
    amountMinor: -450000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'BigBasket',
  },
  {
    phrase: '   SPENT   ₹1,20,000   on   Rent   today  ',
    amountMinor: -12000000,
    type: 'expense',
    occurredOn: '2026-12-06',
    merchantContains: 'Rent',
  },
  {
    phrase: 'Uber 320 last friday',
    amountMinor: -32000,
    type: 'expense',
    occurredOn: '2026-12-04',
    merchantContains: 'Uber',
  },
  {
    phrase: 'received 85000 salary from Employer',
    amountMinor: 8500000,
    type: 'income',
    occurredOn: TODAY,
    merchantContains: 'Employer',
  },
  {
    phrase: 'got 1500 refund from Amazon on 12 nov',
    amountMinor: 150000,
    type: 'income',
    occurredOn: '2026-11-12',
    merchantContains: 'Amazon',
  },
  {
    phrase: 'coffee at Third Wave 280',
    amountMinor: -28000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'Third Wave',
  },
  {
    phrase: 'Rs. 1,499.50 to Airtel broadband',
    amountMinor: -149950,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'Airtel',
  },
  {
    phrase: 'petrol 2000 at IndianOil',
    amountMinor: -200000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'IndianOil',
  },
  {
    phrase: 'transferred 5000 from HDFC to Paytm',
    amountMinor: 500000,
    type: 'transfer',
    occurredOn: TODAY,
  },
  {
    phrase: 'spent 199 on Netflix subscription',
    amountMinor: -19900,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'Netflix',
  },
  {
    phrase: 'INR 750 at Apollo Pharmacy',
    amountMinor: -75000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'Apollo',
  },
  { phrase: '250 auto ride', amountMinor: -25000, type: 'expense', occurredOn: TODAY },
  {
    phrase: 'earned 12k freelance from Client',
    amountMinor: 1200000,
    type: 'income',
    occurredOn: TODAY,
    merchantContains: 'Client',
  },
  {
    phrase: 'spent 899.25 on Myntra on 01 dec',
    amountMinor: -89925,
    type: 'expense',
    occurredOn: '2026-12-01',
    merchantContains: 'Myntra',
  },
  {
    phrase: 'movie tickets 650 at BookMyShow',
    amountMinor: -65000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'BookMyShow',
  },
  { phrase: 'electricity bill 3200', amountMinor: -320000, type: 'expense', occurredOn: TODAY },
  {
    phrase: 'paid 1500 to Gym',
    amountMinor: -150000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'Gym',
  },
  {
    phrase: 'cashback 100 from GPay',
    amountMinor: 10000,
    type: 'income',
    occurredOn: TODAY,
    merchantContains: 'GPay',
  },
  {
    phrase: 'bought books for 850 at Crossword',
    amountMinor: -85000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'Crossword',
  },
  { phrase: 'metro card recharge 500', amountMinor: -50000, type: 'expense', occurredOn: TODAY },
  {
    phrase: 'flight ticket 6.5k on IndiGo',
    amountMinor: -650000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'IndiGo',
  },
  { phrase: 'interest credited 420', amountMinor: 42000, type: 'income', occurredOn: TODAY },
  {
    phrase: 'dinner 1800 at Mainland China yesterday',
    amountMinor: -180000,
    type: 'expense',
    occurredOn: '2026-12-05',
    merchantContains: 'Mainland China',
  },
  {
    phrase: 'paid 499 at Jio',
    amountMinor: -49900,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'Jio',
  },
  {
    phrase: 'milk and bread 120 at DMart',
    amountMinor: -12000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'DMart',
  },
  {
    phrase: 'donation 2500 to NGO',
    amountMinor: -250000,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'NGO',
  },
  { phrase: 'salon 600', amountMinor: -60000, type: 'expense', occurredOn: TODAY },
  { phrase: 'dividend 3,500 received', amountMinor: 350000, type: 'income', occurredOn: TODAY },
  {
    phrase: 'spent ₹99 on iCloud',
    amountMinor: -9900,
    type: 'expense',
    occurredOn: TODAY,
    merchantContains: 'iCloud',
  },
  { phrase: 'just some text without money', amountMinor: null, type: 'expense', occurredOn: TODAY },
];

describe('natural-language parser (T3.5)', () => {
  it.each(PHRASE_CASES)(
    'parses "$phrase"',
    ({ phrase, amountMinor, type, occurredOn, merchantContains }) => {
      const parsed = parseNaturalLanguageRule(phrase, TODAY);
      expect(parsed.amountMinor).toBe(amountMinor);
      expect(parsed.type).toBe(type);
      expect(parsed.occurredOn).toBe(occurredOn);
      if (merchantContains) {
        expect((parsed.merchant ?? '').toLowerCase()).toContain(merchantContains.toLowerCase());
      }
    },
  );

  it('uses LLM fallback only when incomplete and validates response with Zod', async () => {
    const mockProvider: CloudAiProvider = {
      name: 'mock',
      async categorize() {
        return { categoryName: 'Food and Dining', confidence: 0.9 };
      },
      async parseNaturalLanguage() {
        return {
          amountMinor: -45000,
          currency: 'INR',
          occurredOn: '2026-12-05',
          merchant: 'Swiggy',
          type: 'expense',
          categoryName: 'Food and Dining',
        };
      },
      async summarize() {
        return 'Summary';
      },
      async chatWithTools() {
        return { answer: 'Answer', toolCalls: [] };
      },
    };

    const res = await parseNaturalLanguageWithFallback({
      message: 'lunch yesterday',
      today: TODAY,
      categories: ['Food and Dining', 'Other'],
      provider: mockProvider,
      cloudEnabled: true,
    });
    expect(res.amountMinor).toBe(-45000);
    expect(res.merchant).toBe('Swiggy');

    // Falls back safely if cloud returns invalid schema / throws
    const brokenProvider: CloudAiProvider = {
      ...mockProvider,
      async parseNaturalLanguage() {
        throw new Error('Malformed LLM output');
      },
    };
    const fallback = await parseNaturalLanguageWithFallback({
      message: 'lunch yesterday',
      today: TODAY,
      categories: ['Food and Dining'],
      provider: brokenProvider,
      cloudEnabled: true,
    });
    expect(fallback.occurredOn).toBe('2026-12-05');
    expect(fallback.amountMinor).toBeNull();
  });
});
