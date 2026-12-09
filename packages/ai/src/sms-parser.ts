import { formatLocalDateParts, isValidLocalDate } from '@tallyo/core';

/** Privacy-preserving draft extracted locally from bank or UPI SMS/notification text (F-02). */
export interface SmsParsedTransactionDraft {
  type: 'expense' | 'income';
  amountMinor: number;
  merchant: string;
  occurredOn: string;
  accountHint: string | null;
  confidence: number;
}

function parseAlertDate(rawText: string, fallbackToday: string): string {
  const isoMatch = /\b(\d{4}-\d{2}-\d{2})\b/.exec(rawText);
  if (isoMatch?.[1] && isValidLocalDate(isoMatch[1])) {
    return isoMatch[1];
  }
  const dmyMatch = /\b(\d{2})[-/](\d{2})[-/](\d{4})\b/.exec(rawText);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const month = Number(dmyMatch[2]);
    const year = Number(dmyMatch[3]);
    try {
      return formatLocalDateParts(year, month, day);
    } catch {
      return fallbackToday;
    }
  }
  return fallbackToday;
}

function cleanMerchantSegment(raw: string): string {
  return raw
    .replace(/\([^)]*\)/g, ' ')
    .replace(/@[a-z0-9._-]+/gi, ' ')
    .replace(/\b(?:upi|ref|neft|imps|avl|bal|on|for)\b.*$/i, '')
    .replace(/[^a-zA-Z0-9\s&.-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
}

/**
 * Parse Indian bank / UPI SMS or notification alert purely on device (F-02).
 * Never retains or returns raw message text, balances, OTPs, or reference numbers.
 */
export function parseSmsNotificationAlert(
  rawText: string,
  fallbackToday: string,
): SmsParsedTransactionDraft | null {
  const trimmed = rawText.trim();
  if (!trimmed || /\b(?:otp|one time password|verification code)\b/i.test(trimmed)) {
    return null;
  }

  const isDebit = /\b(?:debited|spent|paid|withdrawn|sent|dr)\b/i.test(trimmed);
  const isCredit = /\b(?:credited|received|deposited|refund|cr)\b/i.test(trimmed);
  if (!isDebit && !isCredit) {
    return null;
  }

  const amtMatch = /(?:rs\.?|inr|₹)\s*([0-9,]+(?:\.\d{1,2})?)/i.exec(trimmed);
  if (!amtMatch?.[1]) {
    return null;
  }
  const numericText = amtMatch[1].replace(/,/g, '');
  const parts = numericText.split('.');
  const major = Number(parts[0] ?? '0');
  const minorStr = (parts[1] ?? '').padEnd(2, '0').slice(0, 2);
  const amountMinor = major * 100 + Number(minorStr);
  if (!Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
    return null;
  }

  const accMatch =
    /(?:a\/c|acct|account|card)\s*(?:no\.?|ending|with)?\s*([x*\d]{2,}\d{2,4}|\*{2,}\d{2,4})/i.exec(
      trimmed,
    );
  const accountHint = accMatch?.[1]?.toUpperCase() ?? null;

  const merchantMatch =
    /(?:to vpa|to|at|by|from)\s+([A-Za-z0-9@._\-\s&]{2,60}?)(?=\s*\(|\s+(?:on|ref|avl|upi|bal)\b|[.;,]|$)/i.exec(
      trimmed,
    );
  const rawMerchant = merchantMatch?.[1] ? cleanMerchantSegment(merchantMatch[1]) : '';
  const merchant = rawMerchant || (isCredit ? 'Bank Credit' : 'UPI / Bank Spend');

  return {
    type: isCredit && !isDebit ? 'income' : 'expense',
    amountMinor,
    merchant,
    occurredOn: parseAlertDate(trimmed, fallbackToday),
    accountHint,
    confidence: merchantMatch ? 0.88 : 0.72,
  };
}
