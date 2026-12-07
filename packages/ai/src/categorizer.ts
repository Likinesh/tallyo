import { addMonths } from '@tallyo/core';
import type { OnDeviceClassifier } from './classifier.js';
import { lookupDictionaryCategory, normalizeMerchant } from './dictionary.js';
import type { CloudAiProvider } from './providers.js';
import { bucketAmount, redactSensitiveText } from './redact.js';

/** Input payload for running the 5-step auto-categorization pipeline (FR-11). */
export interface CategorizationInput {
  merchant: string;
  amountMinor: number;
  currency?: string;
  occurredOn: string;
  categories: readonly { id: string; name: string }[];
  userRules: readonly { pattern: string; categoryId: string }[];
  history: readonly { merchant: string | null; categoryId: string | null; occurredOn: string }[];
  classifier?: OnDeviceClassifier;
  cloudProvider?: CloudAiProvider | null;
  cloudEnabled?: boolean;
}

/** Result returned by categorizeMerchant indicating winning stage and confidence. */
export interface CategorizationResult {
  categoryId: string | null;
  categoryName: string | null;
  confidence: number;
  source: 'user_rule' | 'history' | 'dictionary' | 'on_device' | 'cloud' | 'none';
}

/** Run the 5-stage categorization pipeline: rules -> history -> dictionary -> on-device -> optional cloud. */
export async function categorizeMerchant(
  input: CategorizationInput,
): Promise<CategorizationResult> {
  const normalized = normalizeMerchant(input.merchant);
  const categoryById = new Map<string, string>();
  const categoryByName = new Map<string, string>();
  for (const c of input.categories) {
    categoryById.set(c.id, c.name);
    categoryByName.set(c.name.toLowerCase(), c.id);
  }

  // 1. User rules (exact or substring match on normalized merchant)
  if (normalized) {
    for (const rule of input.userRules) {
      const pat = normalizeMerchant(rule.pattern);
      if (pat && (normalized === pat || normalized.includes(pat))) {
        if (categoryById.has(rule.categoryId)) {
          return {
            categoryId: rule.categoryId,
            categoryName: categoryById.get(rule.categoryId) ?? null,
            confidence: 1,
            source: 'user_rule',
          };
        }
      }
    }

    // 2. 12-month history: >= 80% of >= 3 past transactions
    const cutoffDate = addMonths(input.occurredOn, -12);
    const counts = new Map<string, number>();
    let total = 0;
    for (const h of input.history) {
      if (!h.merchant || !h.categoryId || h.occurredOn < cutoffDate) continue;
      if (normalizeMerchant(h.merchant) === normalized) {
        counts.set(h.categoryId, (counts.get(h.categoryId) ?? 0) + 1);
        total++;
      }
    }
    if (total >= 3) {
      let bestCat: string | null = null;
      let bestCount = 0;
      for (const [catId, cnt] of counts.entries()) {
        if (cnt > bestCount) {
          bestCount = cnt;
          bestCat = catId;
        }
      }
      if (bestCat && bestCount / total >= 0.8 && categoryById.has(bestCat)) {
        return {
          categoryId: bestCat,
          categoryName: categoryById.get(bestCat) ?? null,
          confidence: bestCount / total,
          source: 'history',
        };
      }
    }
  }

  // 3. Built-in merchant dictionary
  const dictCatName = lookupDictionaryCategory(input.merchant);
  if (dictCatName) {
    const matchedId = categoryByName.get(dictCatName.toLowerCase()) ?? null;
    if (matchedId) {
      return {
        categoryId: matchedId,
        categoryName: categoryById.get(matchedId) ?? dictCatName,
        confidence: 0.9,
        source: 'dictionary',
      };
    }
  }

  // 4. On-device TF-IDF + logistic regression classifier (>= 0.7 confidence)
  if (input.classifier) {
    const pred = input.classifier.predict(input.merchant);
    if (pred && pred.confidence >= 0.7 && categoryById.has(pred.categoryId)) {
      return {
        categoryId: pred.categoryId,
        categoryName: categoryById.get(pred.categoryId) ?? null,
        confidence: pred.confidence,
        source: 'on_device',
      };
    }
  }

  // 5. Optional cloud fallback (redacted merchant + coarse amount bucket only)
  if (input.cloudEnabled && input.cloudProvider) {
    const redactedMerchant = redactSensitiveText(input.merchant);
    if (redactedMerchant.length > 0) {
      const cloudRes = await input.cloudProvider.categorize({
        redactedMerchant,
        amountBucket: bucketAmount(input.amountMinor, input.currency ?? 'INR'),
        categories: input.categories.map((c) => c.name),
      });
      const matchedId = categoryByName.get(cloudRes.categoryName.toLowerCase()) ?? null;
      if (matchedId) {
        return {
          categoryId: matchedId,
          categoryName: categoryById.get(matchedId) ?? cloudRes.categoryName,
          confidence: cloudRes.confidence,
          source: 'cloud',
        };
      }
    }
  }

  return {
    categoryId: null,
    categoryName: null,
    confidence: 0,
    source: 'none',
  };
}
