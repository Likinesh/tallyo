import { InvalidAmountError } from './errors.js';
import { formatMoney, getCurrencyDecimals } from './format.js';
import { DEFAULT_CURRENCY } from './types.js';

export { formatMoney, getCurrencyDecimals };

function assertSafeInteger(value: number, label: string): void {
  if (!Number.isSafeInteger(value)) {
    throw new InvalidAmountError(`${label} must be a safe integer: ${value}`);
  }
}

/** Parse a human-formatted currency string (e.g. "₹1,20,000.50" or "4.5k") into integer minor units. */
export function parseMoney(input: string, currency: string = DEFAULT_CURRENCY): number {
  const trimmed = input.trim();
  if (trimmed.length === 0) {
    throw new InvalidAmountError('Amount cannot be empty');
  }

  let working = trimmed
    .replaceAll(',', '')
    .replaceAll('_', '')
    .replace(/(?:INR|USD|EUR|GBP|JPY|Rs\.?|₹|\$|€|£)/gi, '')
    .replace(/\s+/g, '');

  let negative = false;
  if (working.startsWith('(') && working.endsWith(')')) {
    negative = true;
    working = working.slice(1, -1);
  } else if (working.startsWith('-')) {
    negative = true;
    working = working.slice(1);
  } else if (working.startsWith('+')) {
    working = working.slice(1);
  }

  let scalePower = 0;
  if (working.endsWith('k') || working.endsWith('K')) {
    scalePower = 3;
    working = working.slice(0, -1);
  }

  if (!/^\d+(?:\.\d+)?$/.test(working)) {
    throw new InvalidAmountError(`Invalid amount format: "${input}"`);
  }

  const [wholePart = '0', fracPart = ''] = working.split('.');
  const decimals = getCurrencyDecimals(currency);
  const totalDecimals = decimals + scalePower;

  if (fracPart.length > totalDecimals) {
    throw new InvalidAmountError(
      `Too many decimal places for ${currency} (max ${decimals}): "${input}"`,
    );
  }

  const paddedFrac = fracPart.padEnd(totalDecimals, '0');
  const combinedDigits = `${wholePart}${paddedFrac}`.replace(/^0+(?=\d)/, '');
  const magnitude = Number(combinedDigits);

  if (!Number.isSafeInteger(magnitude)) {
    throw new InvalidAmountError(`Amount exceeds safe integer range: "${input}"`);
  }

  if (magnitude === 0) return 0;
  return negative ? -magnitude : magnitude;
}

/** Add two integer minor-unit amounts safely. */
export function addMoney(aMinor: number, bMinor: number): number {
  assertSafeInteger(aMinor, 'First operand');
  assertSafeInteger(bMinor, 'Second operand');
  const sum = aMinor + bMinor;
  assertSafeInteger(sum, 'Sum');
  return sum;
}

/** Subtract bMinor from aMinor safely in integer minor units. */
export function subtractMoney(aMinor: number, bMinor: number): number {
  assertSafeInteger(aMinor, 'Minuend');
  assertSafeInteger(bMinor, 'Subtrahend');
  const diff = aMinor - bMinor;
  assertSafeInteger(diff, 'Difference');
  return diff;
}

/** Sum an array of integer minor-unit amounts safely. */
export function sumMoney(amountsMinor: readonly number[]): number {
  let total = 0;
  for (const amount of amountsMinor) {
    total = addMoney(total, amount);
  }
  return total;
}

/** Split an integer minor-unit total evenly into N integer parts without losing a paisa. */
export function splitMoney(totalMinor: number, parts: number): number[] {
  assertSafeInteger(totalMinor, 'Total');
  if (!Number.isSafeInteger(parts) || parts <= 0) {
    throw new InvalidAmountError(`Split parts must be a positive integer: ${parts}`);
  }
  if (totalMinor === 0) {
    return Array.from({ length: parts }, () => 0);
  }

  const sign = totalMinor < 0 ? -1 : 1;
  const absTotal = Math.abs(totalMinor);
  const base = Math.floor(absTotal / parts);
  const remainder = absTotal % parts;

  const shares: number[] = [];
  for (let i = 0; i < parts; i++) {
    const magnitude = i < remainder ? base + 1 : base;
    shares.push(magnitude === 0 ? 0 : sign * magnitude);
  }
  return shares;
}

/** Convert an integer minor-unit amount to another currency using an exchange rate. */
export function convertMoney(
  amountMinor: number,
  rate: number,
  fromCurrency: string = DEFAULT_CURRENCY,
  toCurrency: string = DEFAULT_CURRENCY,
): number {
  assertSafeInteger(amountMinor, 'Amount');
  if (!Number.isFinite(rate) || rate <= 0) {
    throw new InvalidAmountError(`Exchange rate must be a positive finite number: ${rate}`);
  }
  const fromDecimals = getCurrencyDecimals(fromCurrency);
  const toDecimals = getCurrencyDecimals(toCurrency);
  const decimalScale = 10 ** (toDecimals - fromDecimals);
  const converted = Math.round(amountMinor * rate * decimalScale);
  assertSafeInteger(converted, 'Converted amount');
  return converted === 0 ? 0 : converted;
}
