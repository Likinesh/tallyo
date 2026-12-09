import type { Transaction } from './types.js';

/** Indexed autocomplete candidate built from prior non-transfer transactions. */
export interface AutocompleteSuggestion {
  value: string;
  kind: 'merchant' | 'note';
  lastAmountMinor: number;
  lastType: 'expense' | 'income';
  lastCategoryId: string | null;
  lastAccountId: string;
  lastMerchant: string | null;
  lastNote: string | null;
  frequency: number;
  lastOccurredOn: string;
  lastUpdatedAt: number;
}

function buildFieldAutocompleteIndex(
  transactions: readonly Transaction[],
  kind: 'merchant' | 'note',
  extractValue: (tx: Transaction) => string | null,
): AutocompleteSuggestion[] {
  const byKey = new Map<string, AutocompleteSuggestion>();

  for (const tx of transactions) {
    if (tx.deletedAt || tx.transferGroupId || tx.amountMinor === 0) {
      continue;
    }
    const raw = extractValue(tx)?.trim();
    if (!raw) continue;

    const key = raw.toLowerCase();
    const existing = byKey.get(key);
    const isNewer =
      !existing ||
      tx.occurredOn > existing.lastOccurredOn ||
      (tx.occurredOn === existing.lastOccurredOn && tx.updatedAt > existing.lastUpdatedAt);

    if (!existing) {
      byKey.set(key, {
        value: raw,
        kind,
        lastAmountMinor: Math.abs(tx.amountMinor),
        lastType: tx.amountMinor < 0 ? 'expense' : 'income',
        lastCategoryId: tx.categoryId,
        lastAccountId: tx.accountId,
        lastMerchant: tx.merchant,
        lastNote: tx.note,
        frequency: 1,
        lastOccurredOn: tx.occurredOn,
        lastUpdatedAt: tx.updatedAt,
      });
    } else if (isNewer) {
      byKey.set(key, {
        value: raw,
        kind,
        lastAmountMinor: Math.abs(tx.amountMinor),
        lastType: tx.amountMinor < 0 ? 'expense' : 'income',
        lastCategoryId: tx.categoryId,
        lastAccountId: tx.accountId,
        lastMerchant: tx.merchant,
        lastNote: tx.note,
        frequency: existing.frequency + 1,
        lastOccurredOn: tx.occurredOn,
        lastUpdatedAt: tx.updatedAt,
      });
    } else {
      byKey.set(key, {
        ...existing,
        frequency: existing.frequency + 1,
      });
    }
  }

  return Array.from(byKey.values()).sort((a, b) => {
    if (a.lastOccurredOn !== b.lastOccurredOn) {
      return a.lastOccurredOn < b.lastOccurredOn ? 1 : -1;
    }
    if (a.frequency !== b.frequency) {
      return b.frequency - a.frequency;
    }
    return b.lastUpdatedAt - a.lastUpdatedAt;
  });
}

/** Build merchant autocomplete suggestions ordered by recency and frequency. */
export function buildMerchantAutocompleteIndex(
  transactions: readonly Transaction[],
): AutocompleteSuggestion[] {
  return buildFieldAutocompleteIndex(transactions, 'merchant', (tx) => tx.merchant);
}

/** Build note/description autocomplete suggestions ordered by recency and frequency. */
export function buildNoteAutocompleteIndex(
  transactions: readonly Transaction[],
): AutocompleteSuggestion[] {
  return buildFieldAutocompleteIndex(transactions, 'note', (tx) => tx.note);
}

/** Filter and rank autocomplete suggestions for a partial query string. */
export function filterAutocompleteSuggestions(
  index: readonly AutocompleteSuggestion[],
  query: string,
  limit = 6,
): AutocompleteSuggestion[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) {
    return index.slice(0, limit);
  }

  const prefixMatches: AutocompleteSuggestion[] = [];
  const substringMatches: AutocompleteSuggestion[] = [];

  for (const item of index) {
    const candidate = item.value.toLowerCase();
    if (candidate === normalized) {
      continue;
    }
    if (candidate.startsWith(normalized)) {
      prefixMatches.push(item);
    } else if (candidate.includes(normalized)) {
      substringMatches.push(item);
    }
  }

  return [...prefixMatches, ...substringMatches].slice(0, limit);
}
