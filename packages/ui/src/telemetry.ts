import { redactSensitiveText } from '@tallyo/ai';

const SENSITIVE_KEYS = new Set([
  'merchant',
  'note',
  'amount',
  'amountminor',
  'token',
  'password',
  'passphrase',
  'authorization',
  'apikey',
  'secret',
  'email',
]);

/** Strip amounts, merchants, notes, tokens, and PII from error/log payloads before Sentry reporting (T5.4). */
export function sanitizeTelemetryPayload(input: unknown): unknown {
  if (typeof input === 'string') {
    return redactSensitiveText(input).replace(/(?:₹|Rs\.?|INR)\s*\d[\d,.]*/gi, '[REDACTED_AMOUNT]');
  }
  if (Array.isArray(input)) {
    return input.map(sanitizeTelemetryPayload);
  }
  if (input && typeof input === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(input)) {
      if (SENSITIVE_KEYS.has(key.toLowerCase())) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = sanitizeTelemetryPayload(val);
      }
    }
    return out;
  }
  return input;
}

/** Format an Error safely for privacy-preserving logging and Sentry free-tier reporting. */
export function sanitizeErrorForReporting(err: unknown): { name: string; message: string } {
  if (err instanceof Error) {
    return {
      name: err.name,
      message: String(sanitizeTelemetryPayload(err.message)),
    };
  }
  return {
    name: 'UnknownError',
    message: String(sanitizeTelemetryPayload(String(err))),
  };
}
