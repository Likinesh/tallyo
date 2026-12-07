import { describe, expect, it } from 'vitest';
import { ValidationError } from '@tallyo/core';
import { assertRedacted, bucketAmount, redactSensitiveText } from '../index.js';

const REDACTION_SAMPLES: readonly { input: string; mustNotContain: string[]; label: string }[] = [
  {
    label: '16-digit credit card number',
    input: 'Paid via card 4532 1234 5678 9012 at Amazon',
    mustNotContain: ['4532', '9012'],
  },
  {
    label: 'hyphenated card number',
    input: 'HDFC 4111-2222-3333-4444 pos purchase',
    mustNotContain: ['4111', '4444'],
  },
  {
    label: '12-digit bank account number',
    input: 'NEFT from account 123456789012 to landlord',
    mustNotContain: ['123456789012'],
  },
  {
    label: '8-digit reference/account run',
    input: 'IMPS ref 98765432 Swiggy order',
    mustNotContain: ['98765432'],
  },
  {
    label: 'UPI ID @okicici',
    input: 'UPI/DR/rahul.sharma@okicici/Swiggy',
    mustNotContain: ['rahul.sharma@okicici'],
  },
  {
    label: 'UPI ID @ybl',
    input: 'Paid to priya123@ybl for dinner',
    mustNotContain: ['priya123@ybl'],
  },
  {
    label: 'UPI ID @oksbi',
    input: 'Transfer to merchant.store@oksbi',
    mustNotContain: ['merchant.store@oksbi'],
  },
  {
    label: 'UPI ID @paytm',
    input: 'UPI/9876543210@paytm/Uber ride',
    mustNotContain: ['9876543210@paytm'],
  },
  {
    label: 'email address gmail',
    input: 'Receipt emailed to likith.k@gmail.com',
    mustNotContain: ['likith.k@gmail.com'],
  },
  {
    label: 'email address corporate',
    input: 'Invoice for ananya_verma@company.co.in',
    mustNotContain: ['ananya_verma@company.co.in'],
  },
  {
    label: 'Indian mobile +91 with spaces',
    input: 'Call driver +91 98765 43210 Uber',
    mustNotContain: ['98765', '43210'],
  },
  {
    label: 'Indian mobile +91 compact',
    input: 'Recharge for +919811223344 Airtel',
    mustNotContain: ['9811223344'],
  },
  {
    label: '10-digit mobile starting with 9',
    input: 'GPay 9845012345 coffee shop',
    mustNotContain: ['9845012345'],
  },
  {
    label: '10-digit mobile starting with 7',
    input: 'PhonePe 7766554433 grocery',
    mustNotContain: ['7766554433'],
  },
  {
    label: 'landline with STD code',
    input: 'Clinic bill 080-23456789 Apollo',
    mustNotContain: ['23456789'],
  },
  {
    label: 'person name after paid to',
    input: 'Paid to Rahul Sharma for lunch split',
    mustNotContain: ['Rahul Sharma'],
  },
  {
    label: 'person name after sent to',
    input: 'Sent to Priya Nair rent share',
    mustNotContain: ['Priya Nair'],
  },
  {
    label: 'person name after from',
    input: 'Received from Amit Verma cab split',
    mustNotContain: ['Amit Verma'],
  },
  {
    label: 'person name with honorific',
    input: 'Paid to Mr. Suresh Rao tuition fee',
    mustNotContain: ['Suresh Rao'],
  },
  {
    label: 'combined PII in single UPI narration',
    input: 'UPI/9988776655@okaxis/Paid to Neha Gupta acct 554433221100 mail neha@test.in',
    mustNotContain: ['9988776655@okaxis', 'Neha Gupta', '554433221100', 'neha@test.in'],
  },
  {
    label: 'preserves merchant name while stripping numbers',
    input: 'UPI/SWIGGY/453212345678/order',
    mustNotContain: ['453212345678'],
  },
  {
    label: 'preserves clean merchant text unchanged',
    input: 'Swiggy Instamart Groceries',
    mustNotContain: [],
  },
];

describe('redactor (T3.3)', () => {
  it.each(REDACTION_SAMPLES)('redacts $label', ({ input, mustNotContain }) => {
    const output = redactSensitiveText(input);
    for (const secret of mustNotContain) {
      expect(output).not.toContain(secret);
    }
    expect(() => assertRedacted(output)).not.toThrow();
  });

  it('assertRedacted rejects unredacted PII before cloud AI calls', () => {
    expect(() => assertRedacted('UPI rahul@okicici Swiggy')).toThrow(ValidationError);
    expect(() => assertRedacted('Card 4532123456789012')).toThrow(ValidationError);
    expect(() => assertRedacted('user@gmail.com')).toThrow(ValidationError);
    expect(() => assertRedacted('Phone +91 9876543210')).toThrow(ValidationError);
    expect(() => assertRedacted('Swiggy Food')).not.toThrow();
  });

  it('buckets amounts coarsely so exact personal amounts stay local', () => {
    expect(bucketAmount(-5000)).toBe('<100 INR');
    expect(bucketAmount(-45000)).toBe('100-500 INR');
    expect(bucketAmount(-150000)).toBe('500-2000 INR');
    expect(bucketAmount(-600000)).toBe('2000-10000 INR');
    expect(bucketAmount(-2500000)).toBe('10000+ INR');
  });
});
