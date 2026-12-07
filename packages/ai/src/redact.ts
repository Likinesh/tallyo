import { ValidationError } from '@tallyo/core';

const EMAIL_PATTERN = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const UPI_PATTERN = /\b[a-z0-9._-]{2,}@[a-z0-9]{2,}\b/gi;
const LONG_DIGITS_OR_CARD_PATTERN = /(?:\b\d[\d\s-]{6,}\d\b|\b\d{8,}\b)/g;
const PHONE_PATTERN =
  /(?:\+?\d{1,3}[\s-]?)?(?:\b[6-9]\d{4}[\s-]?\d{5}\b|\b0\d{2,4}[\s-]?\d{6,8}\b)/g;
const PERSON_NAME_CONTEXT_PATTERN =
  /\b([Pp]aid\s+to|[Ss]ent\s+to|[Rr]eceived\s+from|[Tt]ransfer(?:red)?\s+to|[Ff]rom|[Tt]o)\s+(?:(?:[Mm]r\.?|[Mm]rs\.?|[Mm]s\.?|[Dd]r\.?)\s+)?[A-Z][a-z]+(?:\s+[A-Z][a-z]+){1,2}\b/g;

/** Remove or mask account numbers, card numbers, UPI IDs, emails, phones, and person names. */
export function redactSensitiveText(input: string): string {
  let out = input;
  out = out.replace(EMAIL_PATTERN, '[REDACTED_EMAIL]');
  out = out.replace(UPI_PATTERN, '[REDACTED_UPI]');
  out = out.replace(PHONE_PATTERN, '[REDACTED_PHONE]');
  out = out.replace(LONG_DIGITS_OR_CARD_PATTERN, '[REDACTED_NUMBER]');
  out = out.replace(
    PERSON_NAME_CONTEXT_PATTERN,
    (_m, prefix: string) => `${prefix} [REDACTED_NAME]`,
  );
  return out.replace(/\s+/g, ' ').trim();
}

/** Verify text contains no raw emails, UPI IDs, phones, or 8+ digit card/account runs before cloud AI calls. */
export function assertRedacted(input: string): void {
  EMAIL_PATTERN.lastIndex = 0;
  UPI_PATTERN.lastIndex = 0;
  LONG_DIGITS_OR_CARD_PATTERN.lastIndex = 0;
  PHONE_PATTERN.lastIndex = 0;

  if (
    EMAIL_PATTERN.test(input) ||
    UPI_PATTERN.test(input) ||
    LONG_DIGITS_OR_CARD_PATTERN.test(input) ||
    PHONE_PATTERN.test(input)
  ) {
    throw new ValidationError(
      'Input contains unredacted personal data (account/card number, UPI ID, phone, or email). Redact before calling cloud AI.',
    );
  }
}

/** Map an exact integer minor-unit amount into a coarse privacy-safe INR bucket string. */
export function bucketAmount(amountMinor: number, currency = 'INR'): string {
  const major = Math.abs(amountMinor) / 100;
  const code = currency.toUpperCase();
  if (major < 100) return `<100 ${code}`;
  if (major < 500) return `100-500 ${code}`;
  if (major < 2000) return `500-2000 ${code}`;
  if (major < 10000) return `2000-10000 ${code}`;
  return `10000+ ${code}`;
}
