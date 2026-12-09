import { describe, expect, it } from 'vitest';
import { parseSmsNotificationAlert } from '../sms-parser.js';

describe('on-device bank/UPI SMS and notification parser (F-02)', () => {
  it('extracts structured expense draft from debit SMS without keeping raw text', () => {
    const parsed = parseSmsNotificationAlert(
      'Rs. 450.50 debited from A/c XX4321 on 08-12-2026 to VPA swiggy@icici (UPI Ref 63421901).',
      '2026-12-09',
    );
    expect(parsed).toMatchObject({
      type: 'expense',
      amountMinor: 45050,
      occurredOn: '2026-12-08',
      accountHint: 'XX4321',
    });
    expect(parsed?.merchant.toLowerCase()).toContain('swiggy');
    expect(JSON.stringify(parsed)).not.toContain('63421901');
  });

  it('extracts income credit alerts and rejects OTP/promotional messages', () => {
    const credit = parseSmsNotificationAlert(
      'INR 85,000.00 credited to Acct XX9910 on 2026-12-01 by NEFT-ACME PAYROLL.',
      '2026-12-09',
    );
    expect(credit).toMatchObject({
      type: 'income',
      amountMinor: 8500000,
      occurredOn: '2026-12-01',
      accountHint: 'XX9910',
    });

    expect(
      parseSmsNotificationAlert(
        'Your OTP is 481920 for Rs 500 transaction. Do not share.',
        '2026-12-09',
      ),
    ).toBeNull();
  });
});
