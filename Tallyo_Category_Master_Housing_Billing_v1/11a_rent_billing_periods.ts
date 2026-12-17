/**
 * Resolve invoice and service periods for Tallyo's two rental billing conventions.
 * Date strings use YYYY-MM-DD; calculations are calendar-based and timezone-independent.
 */
export type BillingCycleMode =
  'month_end_current_period' | 'month_start_previous_utilities' | 'custom' | 'unconfigured';

export interface BillingPeriodInput {
  billingMonth: string; // YYYY-MM; identifies the month whose rent is being billed
  mode: BillingCycleMode;
  customIssueDay?: number; // 1..28 only, to avoid missing dates in short months
  rentPeriodOffsetMonths?: number; // defaults to 0
  meteredPeriodOffsetMonths?: number; // defaults by mode: 0 or -1
  dueAfterDays?: number | null;
}

export interface BillingPeriodResult {
  billingMonth: string;
  invoiceOn: string;
  dueOn: string | null;
  rentPeriodStart: string;
  rentPeriodEnd: string;
  utilityPeriodStart: string;
  utilityPeriodEnd: string;
  rentPeriodOffsetMonths: number;
  meteredPeriodOffsetMonths: number;
}

function parseMonth(value: string): { year: number; monthIndex: number } {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(value);
  if (!match) throw new Error('billingMonth must be YYYY-MM');
  return { year: Number(match[1]), monthIndex: Number(match[2]) - 1 };
}
function monthBounds(year: number, monthIndex: number): { start: string; end: string } {
  const first = new Date(Date.UTC(year, monthIndex, 1));
  const last = new Date(Date.UTC(year, monthIndex + 1, 0));
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return { start: fmt(first), end: fmt(last) };
}
function shiftMonth(year: number, monthIndex: number, offset: number) {
  const d = new Date(Date.UTC(year, monthIndex + offset, 1));
  return { year: d.getUTCFullYear(), monthIndex: d.getUTCMonth() };
}
function addDays(dateText: string, days: number): string {
  const [y, m, d] = dateText.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

export function resolveHousingBillingPeriods(input: BillingPeriodInput): BillingPeriodResult {
  if (input.mode === 'unconfigured')
    throw new Error('Choose a billing cycle before generating a bill');
  const base = parseMonth(input.billingMonth);
  const rentOffset = input.rentPeriodOffsetMonths ?? 0;
  const utilityOffset =
    input.meteredPeriodOffsetMonths ?? (input.mode === 'month_start_previous_utilities' ? -1 : 0);
  if (!Number.isInteger(rentOffset) || rentOffset > 0 || rentOffset < -12)
    throw new Error('Invalid rent period offset');
  if (!Number.isInteger(utilityOffset) || utilityOffset > 0 || utilityOffset < -12)
    throw new Error('Invalid metered period offset');
  const rentMonth = shiftMonth(base.year, base.monthIndex, rentOffset);
  const utilityMonth = shiftMonth(base.year, base.monthIndex, utilityOffset);
  const rent = monthBounds(rentMonth.year, rentMonth.monthIndex);
  const utility = monthBounds(utilityMonth.year, utilityMonth.monthIndex);

  let invoiceOn: string;
  if (input.mode === 'month_end_current_period') {
    invoiceOn = monthBounds(base.year, base.monthIndex).end;
  } else if (input.mode === 'month_start_previous_utilities') {
    invoiceOn = monthBounds(base.year, base.monthIndex).start;
  } else {
    const day = input.customIssueDay;
    if (!Number.isInteger(day) || day! < 1 || day! > 28)
      throw new Error('Custom issue day must be between 1 and 28');
    invoiceOn = `${input.billingMonth}-${String(day).padStart(2, '0')}`;
  }
  const dueOn = input.dueAfterDays == null ? null : addDays(invoiceOn, input.dueAfterDays);
  return {
    billingMonth: input.billingMonth,
    invoiceOn,
    dueOn,
    rentPeriodStart: rent.start,
    rentPeriodEnd: rent.end,
    utilityPeriodStart: utility.start,
    utilityPeriodEnd: utility.end,
    rentPeriodOffsetMonths: rentOffset,
    meteredPeriodOffsetMonths: utilityOffset,
  };
}
