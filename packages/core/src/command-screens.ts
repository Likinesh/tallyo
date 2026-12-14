import { getMonthRange } from './dates.js';
import { addMoney, subtractMoney } from './money.js';
import { collectDueRecurringOccurrences } from './recurring.js';
import { hashSecretWithSalt, verifySecretHash } from './security.js';
import type { Account, Category, RecurringRule, Transaction } from './types.js';

function isDateBetween(date: string, start: string, end: string): boolean {
  return date >= start && date <= end;
}

const ESSENTIAL_ROOT_NAMES = new Set([
  'housing',
  'groceries & household',
  'groceries',
  'utilities & connectivity',
  'utilities',
  'health & medical',
  'health',
  'transportation',
  'transport',
  'insurance & protection',
  'insurance',
  'debt & loan payments',
  'emi and loans',
  'rent',
  'fuel',
  'mobile & internet',
  'mobile and internet',
]);

/** Cashflow breakdown summary excluding own-account transfers and investment contributions. */
export interface CashflowAnalysisReport {
  month: string;
  actualIncomeMinor: number;
  actualOutflowMinor: number;
  essentialOutflowMinor: number;
  discretionaryOutflowMinor: number;
  netCashflowMinor: number;
  projectedIncomeMinor: number;
  projectedOutflowMinor: number;
  excludedTransfersAndInvestmentsMinor: number;
  byGroup: { label: string; kind: 'essential' | 'discretionary'; amountMinor: number }[];
}

/** Calendar obligation entry separating invoice, service period, due, payment, and recurring dates. */
export interface FinancialCalendarEvent {
  id: string;
  date: string;
  title: string;
  kind: 'housing_invoice' | 'housing_due' | 'housing_payment' | 'recurring' | 'income';
  amountMinor: number;
  status: 'scheduled' | 'paid' | 'due';
  detail: string;
  sourceType?: 'housing_bill' | 'recurring_rule';
  sourceId?: string;
  agreementId?: string;
}

/** Authenticated one-time pairing metadata (never contains raw passphrase or recovery key). */
export interface DevicePairingPayload {
  pairingId: string;
  deviceId: string;
  deviceName: string;
  wrappedKeyHint: string;
  codeSalt: string;
  codeDigest: string;
  createdAtMs: number;
  expiresAtMs: number;
}

/** Build Cashflow Analysis (Screen 06) separating actual vs projected and essential vs discretionary. */
export function buildCashflowAnalysis(params: {
  month: string;
  today: string;
  accounts: readonly Account[];
  categories: readonly Category[];
  transactions: readonly Transaction[];
  recurringRules: readonly RecurringRule[];
}): CashflowAnalysisReport {
  const { start, end } = getMonthRange(params.month);
  const accountMap = new Map(params.accounts.map((a) => [a.id, a]));
  const catMap = new Map(params.categories.map((c) => [c.id, c]));

  let actualIncomeMinor = 0;
  let essentialOutflowMinor = 0;
  let discretionaryOutflowMinor = 0;
  let excludedTransfersAndInvestmentsMinor = 0;
  const groupTotals = new Map<
    string,
    { kind: 'essential' | 'discretionary'; amountMinor: number }
  >();

  for (const tx of params.transactions) {
    if (tx.deletedAt !== null || !isDateBetween(tx.occurredOn, start, end)) continue;
    const acc = accountMap.get(tx.accountId);
    if (tx.transferGroupId !== null || acc?.type === 'investment') {
      excludedTransfersAndInvestmentsMinor = addMoney(
        excludedTransfersAndInvestmentsMinor,
        Math.abs(tx.amountMinor),
      );
      continue;
    }
    if (tx.amountMinor > 0) {
      actualIncomeMinor = addMoney(actualIncomeMinor, tx.amountMinor);
    } else if (tx.amountMinor < 0) {
      const absMinor = Math.abs(tx.amountMinor);
      const cat = tx.categoryId ? catMap.get(tx.categoryId) : undefined;
      const root = cat?.parentId ? catMap.get(cat.parentId) : cat;
      const rootName = (root?.name ?? 'Uncategorized').trim();
      const kind: 'essential' | 'discretionary' = ESSENTIAL_ROOT_NAMES.has(rootName.toLowerCase())
        ? 'essential'
        : 'discretionary';
      if (kind === 'essential') {
        essentialOutflowMinor = addMoney(essentialOutflowMinor, absMinor);
      } else {
        discretionaryOutflowMinor = addMoney(discretionaryOutflowMinor, absMinor);
      }
      const existing = groupTotals.get(rootName) ?? { kind, amountMinor: 0 };
      groupTotals.set(rootName, { kind, amountMinor: addMoney(existing.amountMinor, absMinor) });
    }
  }

  let projectedIncomeMinor = actualIncomeMinor;
  let projectedOutflowMinor = addMoney(essentialOutflowMinor, discretionaryOutflowMinor);
  const projectionStart = params.today > start ? params.today : start;

  if (projectionStart <= end) {
    for (const rule of params.recurringRules) {
      if (rule.deletedAt !== null) continue;
      const amountMinor = rule.template.amountMinor;
      const accountId = rule.template.accountId;
      if (accountMap.get(accountId)?.type === 'investment') continue;
      const occurrences = collectDueRecurringOccurrences(rule, end, []).dueDates.filter(
        (d) => d >= projectionStart && d <= end,
      );
      for (const occDate of occurrences) {
        if (occDate === params.today) continue;
        if (amountMinor > 0) {
          projectedIncomeMinor = addMoney(projectedIncomeMinor, amountMinor);
        } else if (amountMinor < 0) {
          projectedOutflowMinor = addMoney(projectedOutflowMinor, Math.abs(amountMinor));
        }
      }
    }
  }

  const actualOutflowMinor = addMoney(essentialOutflowMinor, discretionaryOutflowMinor);
  const byGroup = [...groupTotals.entries()]
    .map(([label, val]) => ({ label, kind: val.kind, amountMinor: val.amountMinor }))
    .sort((a, b) => b.amountMinor - a.amountMinor);

  return {
    month: params.month,
    actualIncomeMinor,
    actualOutflowMinor,
    essentialOutflowMinor,
    discretionaryOutflowMinor,
    netCashflowMinor: subtractMoney(actualIncomeMinor, actualOutflowMinor),
    projectedIncomeMinor,
    projectedOutflowMinor,
    excludedTransfersAndInvestmentsMinor,
    byGroup,
  };
}

/** Build chronological Financial Calendar obligations keeping invoice, service, due & payment dates separate (Screen 07). */
export function buildFinancialCalendar(params: {
  month: string;
  bills: readonly {
    id: string;
    agreementId?: string;
    propertyName: string;
    billingMonth: string | null;
    invoiceOn: string | null;
    dueOn: string | null;
    rentPeriodStart: string | null;
    rentPeriodEnd: string | null;
    utilityPeriodStart: string | null;
    utilityPeriodEnd: string | null;
    totalMinor: number;
    paidMinor: number;
    status: string;
    paidOn?: string | null;
  }[];
  recurringRules: readonly RecurringRule[];
}): FinancialCalendarEvent[] {
  const { start, end } = getMonthRange(params.month);
  const events: FinancialCalendarEvent[] = [];

  for (const bill of params.bills) {
    const periodSummary = [
      bill.rentPeriodStart && bill.rentPeriodEnd
        ? `Rent ${bill.rentPeriodStart}..${bill.rentPeriodEnd}`
        : null,
      bill.utilityPeriodStart && bill.utilityPeriodEnd
        ? `Utilities ${bill.utilityPeriodStart}..${bill.utilityPeriodEnd}`
        : null,
    ]
      .filter(Boolean)
      .join(' · ');

    if (bill.invoiceOn && isDateBetween(bill.invoiceOn, start, end)) {
      events.push({
        id: `${bill.id}:invoice`,
        date: bill.invoiceOn,
        title: `${bill.propertyName} invoice issued`,
        kind: 'housing_invoice',
        amountMinor: bill.totalMinor,
        status: bill.status === 'paid' ? 'paid' : 'scheduled',
        detail: periodSummary || `Billing month ${bill.billingMonth ?? params.month}`,
        sourceType: 'housing_bill',
        sourceId: bill.id,
        ...(bill.agreementId ? { agreementId: bill.agreementId } : {}),
      });
    }
    if (bill.dueOn && isDateBetween(bill.dueOn, start, end)) {
      events.push({
        id: `${bill.id}:due`,
        date: bill.dueOn,
        title: `${bill.propertyName} bill due`,
        kind: 'housing_due',
        amountMinor: Math.max(0, bill.totalMinor - bill.paidMinor),
        status: bill.status === 'paid' ? 'paid' : 'due',
        detail: `Status: ${bill.status}${periodSummary ? ` · ${periodSummary}` : ''}`,
        sourceType: 'housing_bill',
        sourceId: bill.id,
        ...(bill.agreementId ? { agreementId: bill.agreementId } : {}),
      });
    }
    if (bill.paidOn && isDateBetween(bill.paidOn, start, end)) {
      events.push({
        id: `${bill.id}:paid`,
        date: bill.paidOn,
        title: `${bill.propertyName} payment recorded`,
        kind: 'housing_payment',
        amountMinor: bill.paidMinor,
        status: 'paid',
        detail: `Actual payment on ${bill.paidOn} (separate from invoice/due dates)`,
        sourceType: 'housing_bill',
        sourceId: bill.id,
        ...(bill.agreementId ? { agreementId: bill.agreementId } : {}),
      });
    }
  }

  for (const rule of params.recurringRules) {
    if (rule.deletedAt !== null) continue;
    const amountMinor = rule.template.amountMinor;
    const merchant = rule.template.merchant ?? 'Recurring rule';
    const dueDates = collectDueRecurringOccurrences(rule, end, []).dueDates.filter((d) =>
      isDateBetween(d, start, end),
    );
    for (const date of dueDates) {
      events.push({
        id: `${rule.id}:${date}`,
        date,
        title: merchant,
        kind: amountMinor > 0 ? 'income' : 'recurring',
        amountMinor: Math.abs(amountMinor),
        status: 'scheduled',
        detail: `${rule.frequency} schedule`,
        sourceType: 'recurring_rule',
        sourceId: rule.id,
      });
    }
  }

  return events.sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

/** Generate an authenticated one-time pairing payload + QR URI without exposing raw passphrases or recovery keys. */
export async function createPairingPayload(params: {
  deviceId: string;
  deviceName: string;
  oneTimeCode: string;
  wrappedKeyHint: string;
  nowMs: number;
  ttlMinutes?: number;
}): Promise<{ payload: DevicePairingPayload; qrText: string }> {
  const ttlMs = Math.max(1, params.ttlMinutes ?? 10) * 60_000;
  const codeSalt = `pair_${params.deviceId.slice(0, 8)}_${params.nowMs}`;
  const codeDigest = await hashSecretWithSalt(params.oneTimeCode.trim(), codeSalt);
  const pairingId = `pair_${params.nowMs.toString(36)}_${params.deviceId.slice(0, 8)}`;

  const payload: DevicePairingPayload = {
    pairingId,
    deviceId: params.deviceId,
    deviceName: params.deviceName,
    wrappedKeyHint: params.wrappedKeyHint,
    codeSalt,
    codeDigest,
    createdAtMs: params.nowMs,
    expiresAtMs: params.nowMs + ttlMs,
  };

  const qrText =
    `tallyo://pair?id=${encodeURIComponent(pairingId)}` +
    `&deviceId=${encodeURIComponent(params.deviceId)}` +
    `&name=${encodeURIComponent(params.deviceName)}` +
    `&hint=${encodeURIComponent(params.wrappedKeyHint)}` +
    `&exp=${payload.expiresAtMs}`;

  return { payload, qrText };
}

/** Verify a user-entered one-time pairing code against an unexpired pairing payload. */
export async function verifyPairingPayloadCode(
  payload: DevicePairingPayload,
  codeInput: string,
  nowMs: number,
): Promise<boolean> {
  if (nowMs > payload.expiresAtMs) return false;
  if (!codeInput.trim()) return false;
  return verifySecretHash(codeInput.trim(), payload.codeSalt, payload.codeDigest);
}
