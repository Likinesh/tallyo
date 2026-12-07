import { z } from 'zod';
import { addDays, formatLocalDateParts, isValidLocalDate, parseMoney } from '@tallyo/core';
import { lookupDictionaryCategory } from './dictionary.js';
import type { CloudAiProvider } from './providers.js';

/** Schema for a parsed natural-language transaction draft (FR-12). */
export const NlDraftTransactionSchema = z.object({
  amountMinor: z.number().int().nullable(),
  currency: z.string().min(3).max(3).default('INR'),
  occurredOn: z.string().nullable(),
  merchant: z.string().nullable(),
  type: z.enum(['expense', 'income', 'transfer']),
  categoryName: z.string().nullable(),
});

/** Draft transaction structure produced by NL parsing. */
export type NlDraftTransaction = z.infer<typeof NlDraftTransactionSchema>;

const MONTH_MAP: Readonly<Record<string, number>> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

const WEEKDAY_MAP: Readonly<Record<string, number>> = {
  sunday: 0,
  sun: 0,
  monday: 1,
  mon: 1,
  tuesday: 2,
  tue: 2,
  wednesday: 3,
  wed: 3,
  thursday: 4,
  thu: 4,
  friday: 5,
  fri: 5,
  saturday: 6,
  sat: 6,
};

function resolveRelativeDate(text: string, today: string): { date: string; stripped: string } {
  const lower = text.toLowerCase();

  if (/\byesterday\b/i.test(lower)) {
    return { date: addDays(today, -1), stripped: text.replace(/\byesterday\b/gi, ' ') };
  }
  if (/\btoday\b/i.test(lower)) {
    return { date: today, stripped: text.replace(/\btoday\b/gi, ' ') };
  }
  if (/\btomorrow\b/i.test(lower)) {
    return { date: addDays(today, 1), stripped: text.replace(/\btomorrow\b/gi, ' ') };
  }

  const lastWeekdayMatch =
    /\blast\s+(sunday|sun|monday|mon|tuesday|tue|wednesday|wed|thursday|thu|friday|fri|saturday|sat)\b/i.exec(
      text,
    );
  if (lastWeekdayMatch) {
    const targetDay = WEEKDAY_MAP[(lastWeekdayMatch[1] ?? '').toLowerCase()];
    if (targetDay !== undefined) {
      const todayUtc = new Date(`${today}T00:00:00Z`);
      const todayDow = todayUtc.getUTCDay();
      let delta = todayDow - targetDay;
      if (delta <= 0) delta += 7;
      return {
        date: addDays(today, -delta),
        stripped: text.replace(lastWeekdayMatch[0], ' '),
      };
    }
  }

  const isoMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
  if (isoMatch && isoMatch[1] && isValidLocalDate(isoMatch[1])) {
    return { date: isoMatch[1], stripped: text.replace(isoMatch[0], ' ') };
  }

  const dayMonthMatch =
    /\b(?:on\s+)?(\d{1,2})\s+(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t|tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)(?:\s+(\d{4}))?\b/i.exec(
      text,
    );
  if (dayMonthMatch) {
    const day = Number(dayMonthMatch[1]);
    const month = MONTH_MAP[(dayMonthMatch[2] ?? '').toLowerCase()];
    const year = dayMonthMatch[3] ? Number(dayMonthMatch[3]) : Number(today.slice(0, 4));
    if (month && day >= 1 && day <= 31) {
      try {
        const resolved = formatLocalDateParts(year, month, day);
        return { date: resolved, stripped: text.replace(dayMonthMatch[0], ' ') };
      } catch {
        // Ignore invalid day-month combination
      }
    }
  }

  return { date: today, stripped: text };
}

function detectTransactionType(text: string): 'expense' | 'income' | 'transfer' {
  const lower = text.toLowerCase();
  if (
    /\b(transfer(?:red)?|moved?|sent\s+between)\b/.test(lower) &&
    /\bto\b/.test(lower) &&
    /\bfrom\b/.test(lower)
  ) {
    return 'transfer';
  }
  if (
    /\b(received|salary|refund|cashback|earned|dividend|interest\s+credited|credited|income|bonus)\b/.test(
      lower,
    )
  ) {
    return 'income';
  }
  return 'expense';
}

function extractAmountMinor(text: string): { amountMinor: number | null; stripped: string } {
  const match = /(?:(?:₹|Rs\.?|INR)\s*)?\d[\d,]*(?:\.\d{1,2})?\s*[kK]?\b/.exec(text);
  if (!match) {
    return { amountMinor: null, stripped: text };
  }
  try {
    const parsed = parseMoney(match[0], 'INR');
    return {
      amountMinor: Math.abs(parsed),
      stripped: `${text.slice(0, match.index)} ${text.slice(match.index + match[0].length)}`,
    };
  } catch {
    return { amountMinor: null, stripped: text };
  }
}

function extractMerchant(strippedText: string): string | null {
  const cleaned = strippedText.replace(/\s+/g, ' ').trim();
  const prepMatch = /\b(?:on|at|to|from)\s+([A-Za-z0-9][A-Za-z0-9\s.&'-]{1,50})$/i.exec(cleaned);
  if (prepMatch?.[1]) {
    return prepMatch[1]
      .replace(/\b(subscription|broadband|bill)\b/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }
  const midPrepMatch =
    /\b(?:on|at|to|from)\s+([A-Za-z0-9][A-Za-z0-9\s.&'-]{1,40}?)(?:\s+(?:for|via|using|with)\b|$)/i.exec(
      cleaned,
    );
  if (midPrepMatch?.[1]) {
    return midPrepMatch[1].replace(/\s+/g, ' ').trim();
  }
  // Fallback: leading capitalized merchant phrase like "Uber 320" -> "Uber"
  const leadToken = /^([A-Za-z][A-Za-z0-9.&'-]{2,30})\b/.exec(cleaned);
  if (
    leadToken?.[1] &&
    !/^(spent|paid|bought|received|earned|got|transferred|salary|cashback|interest|dividend|movie|dinner|coffee|flight|electricity|metro|petrol|milk|salon|donation|just)$/i.test(
      leadToken[1],
    )
  ) {
    return leadToken[1];
  }
  return null;
}

/** Deterministically parse a natural-language financial phrase into a draft transaction using rules. */
export function parseNaturalLanguageRule(message: string, today: string): NlDraftTransaction {
  const normalized = message.replace(/\s+/g, ' ').trim();
  const txType = detectTransactionType(normalized);
  const { date, stripped: withoutDate } = resolveRelativeDate(normalized, today);
  const { amountMinor: absAmount, stripped: withoutAmt } = extractAmountMinor(withoutDate);
  const merchant = extractMerchant(withoutAmt);

  let signedAmount = absAmount;
  if (absAmount !== null) {
    if (txType === 'expense') signedAmount = -Math.abs(absAmount);
    else signedAmount = Math.abs(absAmount);
  }

  const categoryName = merchant ? lookupDictionaryCategory(merchant) : null;

  return {
    amountMinor: signedAmount,
    currency: 'INR',
    occurredOn: date,
    merchant: merchant && merchant.length > 0 ? merchant : null,
    type: txType,
    categoryName,
  };
}

/** Parse natural-language input with rules first, falling back to an optional LLM validated by Zod. */
export async function parseNaturalLanguageWithFallback(params: {
  message: string;
  today: string;
  categories: readonly string[];
  provider?: CloudAiProvider | null;
  cloudEnabled?: boolean;
}): Promise<NlDraftTransaction> {
  const ruleResult = parseNaturalLanguageRule(params.message, params.today);
  const isComplete = ruleResult.amountMinor !== null && ruleResult.merchant !== null;
  if (isComplete || !params.cloudEnabled || !params.provider) {
    return ruleResult;
  }

  try {
    const rawLlm = await params.provider.parseNaturalLanguage({
      message: params.message,
      today: params.today,
      categories: params.categories,
    });
    const validated = NlDraftTransactionSchema.safeParse(rawLlm);
    if (validated.success) {
      return validated.data;
    }
    return ruleResult;
  } catch {
    return ruleResult;
  }
}
