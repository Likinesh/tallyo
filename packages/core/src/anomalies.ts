import { addDays, addMonths, addYears, diffDays } from './dates.js';
import type { Transaction } from './types.js';

/** Duplicate transaction alert pair. */
export interface DuplicateAlert {
  first: Transaction;
  second: Transaction;
}

/** Unusual amount alert computed from median + 3 * MAD. */
export interface UnusualAmountAlert {
  transaction: Transaction;
  medianMinor: number;
  madMinor: number;
}

/** Detected subscription pattern across >= 3 occurrences. */
export interface SubscriptionDetection {
  merchant: string;
  averageAmountMinor: number;
  intervalDays: 7 | 30 | 365;
  occurrences: Transaction[];
  nextExpectedOn: string;
}

/** Combined anomaly and subscription detection report (FR-16). */
export interface AnomalyReport {
  duplicates: DuplicateAlert[];
  unusualAmounts: UnusualAmountAlert[];
  subscriptions: SubscriptionDetection[];
}

function normalizeMerchantSimple(merchant: string | null): string {
  if (!merchant) return '';
  return merchant
    .toLowerCase()
    .replace(/\b(upi|pos|pvt|ltd|limited|india|llp)\b/g, ' ')
    .replace(/[^a-z\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function median(sorted: readonly number[]): number {
  if (sorted.length === 0) return 0;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid] ?? 0;
  }
  return Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

function classifyInterval(avgGap: number): 7 | 30 | 365 | null {
  if (avgGap >= 6 && avgGap <= 8) return 7;
  if (avgGap >= 28 && avgGap <= 32) return 30;
  if (avgGap >= 360 && avgGap <= 370) return 365;
  return null;
}

/** Detect duplicate charges, unusual MAD outliers, and recurring subscriptions (FR-16). */
export function detectAnomaliesAndSubscriptions(
  transactions: readonly Transaction[],
): AnomalyReport {
  const expenses = transactions
    .filter((t) => t.deletedAt === null && t.transferGroupId === null && t.amountMinor < 0)
    .sort((a, b) => (a.occurredOn < b.occurredOn ? -1 : a.occurredOn > b.occurredOn ? 1 : 0));

  // 1. Duplicates: same normalized merchant and exact amountMinor within 1 calendar day (24h)
  const duplicates: DuplicateAlert[] = [];
  for (let i = 0; i < expenses.length; i++) {
    const a = expenses[i];
    if (!a) continue;
    const normA = normalizeMerchantSimple(a.merchant);
    if (!normA) continue;
    for (let j = i + 1; j < expenses.length; j++) {
      const b = expenses[j];
      if (!b) continue;
      const dayGap = diffDays(a.occurredOn, b.occurredOn);
      if (dayGap > 1) break;
      if (a.amountMinor === b.amountMinor && normalizeMerchantSimple(b.merchant) === normA) {
        duplicates.push({ first: a, second: b });
      }
    }
  }

  // 2. Unusual amounts: > median + 3 * MAD for same merchant (>= 3 txs) or category (>= 4 txs)
  const byMerchant = new Map<string, Transaction[]>();
  const byCategory = new Map<string, Transaction[]>();
  for (const tx of expenses) {
    const norm = normalizeMerchantSimple(tx.merchant);
    if (norm) {
      const list = byMerchant.get(norm) ?? [];
      list.push(tx);
      byMerchant.set(norm, list);
    }
    if (tx.categoryId) {
      const list = byCategory.get(tx.categoryId) ?? [];
      list.push(tx);
      byCategory.set(tx.categoryId, list);
    }
  }

  const unusualSet = new Set<string>();
  const unusualAmounts: UnusualAmountAlert[] = [];

  for (const tx of expenses) {
    const norm = normalizeMerchantSimple(tx.merchant);
    const merchantGroup = norm ? byMerchant.get(norm) : undefined;
    const pool =
      merchantGroup && merchantGroup.length >= 3
        ? merchantGroup
        : tx.categoryId
          ? byCategory.get(tx.categoryId)
          : undefined;
    if (!pool || pool.length < 3) continue;

    const baseline = pool
      .filter((item) => item.id !== tx.id)
      .map((item) => Math.abs(item.amountMinor));
    if (baseline.length < 3) continue;
    baseline.sort((a, b) => a - b);
    const med = median(baseline);
    const deviations = baseline.map((v) => Math.abs(v - med)).sort((a, b) => a - b);
    const mad = Math.max(100, median(deviations)); // minimum 1 INR MAD guard against zero-variance noise

    const absAmt = Math.abs(tx.amountMinor);
    if (absAmt > med + 3 * mad && !unusualSet.has(tx.id)) {
      unusualSet.add(tx.id);
      unusualAmounts.push({ transaction: tx, medianMinor: med, madMinor: mad });
    }
  }

  // 3. Subscriptions: same merchant, amount within 5%, regular interval (7, 30, 365) >= 3 times
  const subscriptions: SubscriptionDetection[] = [];
  for (const [, group] of byMerchant.entries()) {
    if (group.length < 3) continue;
    const amounts = group.map((g) => Math.abs(g.amountMinor));
    const avgAmt = Math.round(amounts.reduce((acc, v) => acc + v, 0) / amounts.length);
    if (avgAmt === 0) continue;
    const within5Pct = amounts.every((a) => Math.abs(a - avgAmt) / avgAmt <= 0.05);
    if (!within5Pct) continue;

    const gaps: number[] = [];
    for (let i = 1; i < group.length; i++) {
      const prev = group[i - 1];
      const curr = group[i];
      if (prev && curr) {
        gaps.push(diffDays(prev.occurredOn, curr.occurredOn));
      }
    }
    if (gaps.length < 2) continue;
    const avgGap = gaps.reduce((acc, v) => acc + v, 0) / gaps.length;
    const intervalDays = classifyInterval(avgGap);
    if (!intervalDays) continue;

    const consistent = gaps.every(
      (g) => Math.abs(g - intervalDays) <= (intervalDays === 7 ? 2 : 5),
    );
    if (!consistent) continue;

    const latest = group[group.length - 1];
    if (!latest) continue;
    const nextDate =
      intervalDays === 7
        ? addDays(latest.occurredOn, 7)
        : intervalDays === 30
          ? addMonths(latest.occurredOn, 1)
          : addYears(latest.occurredOn, 1);

    subscriptions.push({
      merchant: latest.merchant ?? 'Subscription',
      averageAmountMinor: avgAmt,
      intervalDays,
      occurrences: group,
      nextExpectedOn: nextDate,
    });
  }

  return { duplicates, unusualAmounts, subscriptions };
}

/** Deterministic key for a duplicate transaction pair alert regardless of argument order. */
export function buildDuplicateAlertKey(firstId: string, secondId: string): string {
  return firstId <= secondId ? `dup:${firstId}:${secondId}` : `dup:${secondId}:${firstId}`;
}

/** Deterministic key for an unusual spend amount alert. */
export function buildUnusualAlertKey(transactionId: string): string {
  return `unusual:${transactionId}`;
}

/** Parse persisted dismissed anomaly keys JSON from settings. */
export function parseDismissedAnomaliesJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    for (const item of parsed) {
      if (typeof item === 'string' && item.trim().length > 0 && item.length <= 200) {
        seen.add(item);
      }
    }
    return [...seen];
  } catch {
    return [];
  }
}

/** Serialize dismissed anomaly keys for settings persistence. */
export function serializeDismissedAnomaliesJson(keys: readonly string[]): string {
  return JSON.stringify([...new Set(keys)].slice(0, 500));
}

/** Idempotently add an anomaly alert key to the dismissed list. */
export function addDismissedAnomalyKey(keys: readonly string[], key: string): string[] {
  if (!key || keys.includes(key)) return [...keys];
  return [...keys, key];
}

/** Filter out duplicate and unusual-amount alerts that the user marked as valid/dismissed. */
export function filterDismissedAnomalies(
  report: AnomalyReport,
  dismissedKeys: readonly string[],
): AnomalyReport {
  if (dismissedKeys.length === 0) return report;
  const dismissed = new Set(dismissedKeys);
  return {
    duplicates: report.duplicates.filter(
      (dup) => !dismissed.has(buildDuplicateAlertKey(dup.first.id, dup.second.id)),
    ),
    unusualAmounts: report.unusualAmounts.filter(
      (item) => !dismissed.has(buildUnusualAlertKey(item.transaction.id)),
    ),
    subscriptions: report.subscriptions,
  };
}
