import { ValidationError } from './errors.js';
import { getMonthRange, shiftMonthKey } from './dates.js';

export type HousingBillingMode =
  'month_end_current_period' | 'month_start_previous_utilities' | 'custom' | 'unconfigured';

export type HousingPricingMode =
  'fixed' | 'metered' | 'quantity' | 'per_day' | 'per_person' | 'per_item';

export interface HousingBillPeriodInput {
  billingMonth: string;
  mode: HousingBillingMode;
  issueDay?: number | null;
  rentPeriodOffsetMonths?: number;
  utilityPeriodOffsetMonths?: number;
}

export interface HousingBillPeriod {
  billingMonth: string;
  invoiceOn: string;
  rentPeriodStart: string;
  rentPeriodEnd: string;
  utilityPeriodStart: string;
  utilityPeriodEnd: string;
}

export interface HousingChargeCalculationInput {
  pricingMode: HousingPricingMode;
  rateMinor: number;
  quantityMilli?: number | null;
  previousReadingMilli?: number | null;
  currentReadingMilli?: number | null;
  manualAmountMinor?: number | null;
  overrideReason?: string | null;
}

export interface HousingChargeCalculation {
  calculatedAmountMinor: number;
  amountMinor: number;
  manualAmountMinor: number | null;
  isManualOverride: boolean;
  overrideReason: string | null;
  formula: string;
}

function addPeriodOffset(month: string, offset: number): { start: string; end: string } {
  if (!Number.isInteger(offset) || Math.abs(offset) > 120) {
    throw new ValidationError('Service-period offset must be a whole number from -120 to 120.');
  }
  return getMonthRange(shiftMonthKey(month, offset));
}

/** Resolve invoice, rent, and utility dates without conflating billing month with service period. */
export function resolveHousingBillPeriod(input: HousingBillPeriodInput): HousingBillPeriod {
  if (input.mode === 'unconfigured') {
    throw new ValidationError('Choose a billing convention before creating a bill.');
  }
  const rentOffset = input.rentPeriodOffsetMonths ?? 0;
  const defaultUtilityOffset = input.mode === 'month_start_previous_utilities' ? -1 : 0;
  const utilityOffset = input.utilityPeriodOffsetMonths ?? defaultUtilityOffset;
  const rent = addPeriodOffset(input.billingMonth, rentOffset);
  const utilities = addPeriodOffset(input.billingMonth, utilityOffset);
  const range = getMonthRange(input.billingMonth);
  let issueDay: number;
  if (input.mode === 'month_end_current_period') issueDay = Number(range.end.slice(-2));
  else if (input.mode === 'month_start_previous_utilities') issueDay = 1;
  else {
    issueDay = input.issueDay ?? 0;
    if (!Number.isInteger(issueDay) || issueDay < 1 || issueDay > 28) {
      throw new ValidationError('Custom billing issue day must be between 1 and 28.');
    }
  }
  const invoiceOn = `${input.billingMonth}-${String(issueDay).padStart(2, '0')}`;
  return {
    billingMonth: input.billingMonth,
    invoiceOn,
    rentPeriodStart: rent.start,
    rentPeriodEnd: rent.end,
    utilityPeriodStart: utilities.start,
    utilityPeriodEnd: utilities.end,
  };
}

export function parseHousingQuantityMilli(raw: string): number {
  const value = raw.trim();
  const match = /^(\d+)(?:\.(\d{1,3}))?$/.exec(value);
  if (!match)
    throw new ValidationError(
      'Quantity must be a non-negative number with up to three decimal places.',
    );
  const milli = Number(match[1]) * 1000 + Number((match[2] ?? '').padEnd(3, '0'));
  if (!Number.isSafeInteger(milli)) throw new ValidationError('Quantity is too large.');
  return milli;
}

export function formatHousingQuantityMilli(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new ValidationError('Quantity must be a non-negative integer in thousandths.');
  const whole = Math.floor(value / 1000);
  const fraction = String(value % 1000)
    .padStart(3, '0')
    .replace(/0+$/, '');
  return fraction ? `${whole}.${fraction}` : String(whole);
}

function assertMinor(value: number, field: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new ValidationError(`${field} must be a non-negative integer in minor currency units.`);
  }
}

/** Calculate a housing line in integer paise and require an audit reason for every override. */
export function calculateHousingCharge(
  input: HousingChargeCalculationInput,
): HousingChargeCalculation {
  assertMinor(input.rateMinor, 'Rate');
  let calculatedAmountMinor: number;
  let formula: string;
  if (input.pricingMode === 'fixed') {
    calculatedAmountMinor = input.rateMinor;
    formula = 'Configured fixed amount';
  } else if (input.pricingMode === 'metered') {
    const previous = input.previousReadingMilli;
    const current = input.currentReadingMilli;
    if (
      typeof previous !== 'number' ||
      typeof current !== 'number' ||
      !Number.isSafeInteger(previous) ||
      !Number.isSafeInteger(current) ||
      previous < 0 ||
      current < previous
    ) {
      throw new ValidationError(
        'Meter readings must be non-negative and the current reading cannot be lower.',
      );
    }
    const quantityMilli = current - previous;
    const product = quantityMilli * input.rateMinor;
    if (!Number.isSafeInteger(product))
      throw new ValidationError('Calculated charge exceeds the supported amount.');
    calculatedAmountMinor = Math.round(product / 1000);
    formula = `(${previous} → ${current}) × ${input.rateMinor} paise per unit`;
  } else {
    const quantity = input.quantityMilli;
    if (typeof quantity !== 'number' || !Number.isSafeInteger(quantity) || quantity < 0) {
      throw new ValidationError('Enter a non-negative quantity in thousandths.');
    }
    const product = quantity * input.rateMinor;
    if (!Number.isSafeInteger(product))
      throw new ValidationError('Calculated charge exceeds the supported amount.');
    calculatedAmountMinor = Math.round(product / 1000);
    formula = `${quantity} thousandths × ${input.rateMinor} paise per unit`;
  }
  const rawManual = input.manualAmountMinor;
  const isManualOverride = rawManual !== null && rawManual !== undefined;
  const manualAmountMinor = isManualOverride ? rawManual : null;
  let normalizedOverrideReason: string | null = null;
  if (manualAmountMinor !== null) {
    assertMinor(manualAmountMinor, 'Override amount');
    const trimmedReason = input.overrideReason?.trim();
    if (!trimmedReason) {
      throw new ValidationError('Enter a reason for the manual amount override.');
    }
    normalizedOverrideReason = trimmedReason;
  }
  return {
    calculatedAmountMinor,
    amountMinor: manualAmountMinor ?? calculatedAmountMinor,
    manualAmountMinor,
    isManualOverride,
    overrideReason: normalizedOverrideReason,
    formula,
  };
}

/** Select a dated rate only when the full service period falls inside its effective dates. */
export function isHousingRateEffectiveForPeriod(input: {
  effectiveFrom?: string | null;
  effectiveTo?: string | null;
  periodStart: string;
  periodEnd: string;
}): boolean {
  return (
    (!input.effectiveFrom || input.effectiveFrom <= input.periodStart) &&
    (!input.effectiveTo || input.effectiveTo >= input.periodEnd)
  );
}
