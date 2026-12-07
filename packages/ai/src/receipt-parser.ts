import { formatLocalDateParts, isValidLocalDate, parseMoney } from '@tallyo/core';

/** Draft transaction extracted from receipt OCR text (FR-13). */
export interface ReceiptDraft {
  merchant: string | null;
  occurredOn: string;
  amountMinor: number | null;
  currency: string;
  rawText: string;
}

/** Pluggable on-device OCR engine interface (Tesseract.js on desktop, ML Kit on mobile). */
export interface ReceiptOcrEngine {
  recognizeText(imageBytesOrUrl: Uint8Array | string): Promise<string>;
}

const MONTH_ABBR: Readonly<Record<string, number>> = {
  jan: 1,
  feb: 2,
  mar: 3,
  apr: 4,
  may: 5,
  jun: 6,
  jul: 7,
  aug: 8,
  sep: 9,
  oct: 10,
  nov: 11,
  dec: 12,
};

const SKIP_MERCHANT_LINE =
  /^(tax\s*invoice|invoice|receipt|bill|gstin|gst|tin|ph(?:one)?|tel|date|time|thank\s*you|welcome)/i;

function extractReceiptMerchant(lines: readonly string[]): string | null {
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length < 3) continue;
    if (SKIP_MERCHANT_LINE.test(trimmed)) continue;
    if (/^[\d\s\-/:.+*₹$]+$/.test(trimmed)) continue;
    if (/\b(?:gstin|fssai|cin)\b/i.test(trimmed)) continue;
    return trimmed.slice(0, 120);
  }
  return null;
}

function extractReceiptDate(text: string, fallbackToday: string): string {
  const iso = /\b(\d{4}-\d{2}-\d{2})\b/.exec(text);
  if (iso?.[1] && isValidLocalDate(iso[1])) {
    return iso[1];
  }

  const dmy = /\b(\d{1,2})[/-](\d{1,2})[/-](\d{4})\b/.exec(text);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    try {
      return formatLocalDateParts(y, m, d);
    } catch {
      // ignore invalid date match
    }
  }

  const named =
    /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,]+(\d{4})\b/i.exec(
      text,
    );
  if (named) {
    const d = Number(named[1]);
    const m = MONTH_ABBR[(named[2] ?? '').toLowerCase()];
    const y = Number(named[3]);
    if (m) {
      try {
        return formatLocalDateParts(y, m, d);
      } catch {
        // ignore invalid date match
      }
    }
  }

  return fallbackToday;
}

function extractReceiptTotalMinor(lines: readonly string[]): number | null {
  const totalKeyword =
    /\b(?:grand\s+total|net\s+total|amount\s+paid|total\s+payable|bill\s+amount|total)\b/i;
  const amountRegex = /(?:₹|Rs\.?|INR)?\s*(\d[\d,]*(?:\.\d{1,2})?)/g;

  const candidates: number[] = [];
  for (const line of lines) {
    if (!totalKeyword.test(line)) continue;
    if (/\b(sub\s*total|subtotal|cgst|sgst|tax)\b/i.test(line)) continue;
    let match: RegExpExecArray | null;
    amountRegex.lastIndex = 0;
    while ((match = amountRegex.exec(line)) !== null) {
      if (!match[1]) continue;
      try {
        const parsed = parseMoney(match[1], 'INR');
        if (parsed > 0) candidates.push(parsed);
      } catch {
        // ignore invalid number
      }
    }
  }

  if (candidates.length > 0) {
    return -Math.max(...candidates);
  }
  return null;
}

/** Extract merchant, date, and negative expense total from raw receipt OCR text. */
export function parseReceiptText(ocrText: string, fallbackToday: string): ReceiptDraft {
  const lines = ocrText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  return {
    merchant: extractReceiptMerchant(lines),
    occurredOn: extractReceiptDate(ocrText, fallbackToday),
    amountMinor: extractReceiptTotalMinor(lines),
    currency: 'INR',
    rawText: ocrText,
  };
}
