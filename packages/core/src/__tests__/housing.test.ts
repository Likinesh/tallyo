import { describe, expect, it } from 'vitest';
import {
  calculateHousingCharge,
  formatHousingQuantityMilli,
  isHousingRateEffectiveForPeriod,
  parseHousingQuantityMilli,
  resolveHousingBillPeriod,
} from '../housing.js';

describe('housing billing rules', () => {
  it('resolves month-start rent and previous-month utilities across year boundaries', () => {
    expect(
      resolveHousingBillPeriod({ billingMonth: '2027-01', mode: 'month_start_previous_utilities' }),
    ).toEqual({
      billingMonth: '2027-01',
      invoiceOn: '2027-01-01',
      rentPeriodStart: '2027-01-01',
      rentPeriodEnd: '2027-01-31',
      utilityPeriodStart: '2026-12-01',
      utilityPeriodEnd: '2026-12-31',
    });
  });

  it('uses the last calendar day for month-end, including leap years', () => {
    expect(
      resolveHousingBillPeriod({ billingMonth: '2028-02', mode: 'month_end_current_period' })
        .invoiceOn,
    ).toBe('2028-02-29');
  });

  it('requires a configured convention and validates custom issue days', () => {
    expect(() =>
      resolveHousingBillPeriod({ billingMonth: '2026-12', mode: 'unconfigured' }),
    ).toThrow(/Choose a billing convention/);
    expect(() =>
      resolveHousingBillPeriod({ billingMonth: '2026-12', mode: 'custom', issueDay: 31 }),
    ).toThrow(/between 1 and 28/);
  });

  it('calculates meter values in integer minor units without hiding source precision', () => {
    expect(
      calculateHousingCharge({
        pricingMode: 'metered',
        previousReadingMilli: 52000,
        currentReadingMilli: 67500,
        rateMinor: 1100,
      }),
    ).toMatchObject({
      calculatedAmountMinor: 17050,
      amountMinor: 17050,
      formula: '(52000 → 67500) × 1100 paise per unit',
    });
  });

  it('requires a reason and preserves both sides of a manual override', () => {
    expect(() =>
      calculateHousingCharge({ pricingMode: 'fixed', rateMinor: 17050, manualAmountMinor: 17000 }),
    ).toThrow(/reason/);
    expect(
      calculateHousingCharge({
        pricingMode: 'fixed',
        rateMinor: 17050,
        manualAmountMinor: 17000,
        overrideReason: 'Landlord rounded bill',
      }),
    ).toMatchObject({
      calculatedAmountMinor: 17050,
      manualAmountMinor: 17000,
      amountMinor: 17000,
      isManualOverride: true,
    });
  });

  it('parses user quantities to integer thousandths without floating-point storage', () => {
    expect(parseHousingQuantityMilli('15.5')).toBe(15500);
    expect(formatHousingQuantityMilli(15500)).toBe('15.5');
    expect(() => parseHousingQuantityMilli('1.2345')).toThrow(/three decimal places/);
  });

  it('applies rates only to periods fully contained within their effective dates', () => {
    expect(
      isHousingRateEffectiveForPeriod({
        effectiveFrom: '2026-10-01',
        effectiveTo: '2026-10-31',
        periodStart: '2026-10-01',
        periodEnd: '2026-10-31',
      }),
    ).toBe(true);
    expect(
      isHousingRateEffectiveForPeriod({
        effectiveFrom: '2026-10-02',
        periodStart: '2026-10-01',
        periodEnd: '2026-10-31',
      }),
    ).toBe(false);
  });
});
