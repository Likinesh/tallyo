import { parseLocalDate } from './dates.js';
import { InvalidAmountError } from './errors.js';
import { DEFAULT_CURRENCY, DEFAULT_LOCALE } from './types.js';

const CURRENCY_DECIMALS: Readonly<Record<string, number>> = {
  BHD: 3,
  INR: 2,
  JPY: 0,
  KRW: 0,
  KWD: 3,
  OMR: 3,
  USD: 2,
  EUR: 2,
  GBP: 2,
};

/** Return the number of minor-unit decimal places for an ISO 4217 currency. */
export function getCurrencyDecimals(currency: string = DEFAULT_CURRENCY): number {
  return CURRENCY_DECIMALS[currency.toUpperCase()] ?? 2;
}

/** Format integer minor units as a localized currency string (defaults to INR en-IN). */
export function formatMoney(
  amountMinor: number,
  options?: { currency?: string; locale?: string; showSign?: boolean },
): string {
  if (!Number.isSafeInteger(amountMinor)) {
    throw new InvalidAmountError(`Amount minor units must be a safe integer: ${amountMinor}`);
  }
  const currency = (options?.currency ?? DEFAULT_CURRENCY).toUpperCase();
  const locale = options?.locale ?? DEFAULT_LOCALE;
  const decimals = getCurrencyDecimals(currency);
  const divisor = 10 ** decimals;
  const majorValue = amountMinor / divisor;

  const formatted = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(Math.abs(majorValue));

  if (amountMinor < 0) {
    return `-${formatted}`;
  }
  if (options?.showSign && amountMinor > 0) {
    return `+${formatted}`;
  }
  return formatted;
}

/** Format a YYYY-MM-DD local calendar date using the given locale without timezone drift. */
export function formatDate(
  localDate: string,
  options?: { locale?: string; style?: 'short' | 'medium' | 'long' },
): string {
  const { year, month, day } = parseLocalDate(localDate);
  const locale = options?.locale ?? DEFAULT_LOCALE;
  const dateStyle = options?.style ?? 'medium';
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return new Intl.DateTimeFormat(locale, {
    dateStyle,
    timeZone: 'UTC',
  }).format(utcDate);
}
