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

interface Rational {
  num: bigint;
  den: bigint;
}

function gcdBigInt(a: bigint, b: bigint): bigint {
  let x = a < 0n ? -a : a;
  let y = b < 0n ? -b : b;
  while (y !== 0n) {
    const t = y;
    y = x % y;
    x = t;
  }
  return x === 0n ? 1n : x;
}

function makeRational(num: bigint, den: bigint): Rational {
  if (den === 0n) {
    throw new InvalidAmountError('Division by zero in amount expression');
  }
  const sign = den < 0n ? -1n : 1n;
  const n = num * sign;
  const d = den < 0n ? -den : den;
  const g = gcdBigInt(n, d);
  return { num: n / g, den: d / g };
}

function tokenToRational(tok: string): Rational {
  let body = tok;
  let scalePower = 0n;
  if (body.endsWith('k') || body.endsWith('K')) {
    scalePower = 3n;
    body = body.slice(0, -1);
  }
  const [whole = '0', frac = ''] = body.split('.');
  const digits = `${whole}${frac}`.replace(/^0+(?=\d)/, '') || '0';
  const fracLen = BigInt(frac.length);
  if (scalePower >= fracLen) {
    return makeRational(BigInt(digits) * 10n ** (scalePower - fracLen), 1n);
  }
  return makeRational(BigInt(digits), 10n ** (fracLen - scalePower));
}

/** Safely evaluate a calculator-style amount expression (e.g. "450+120", "3*150") into integer minor units without eval or float drift. */
export function parseMoneyExpression(input: string, currency: string = DEFAULT_CURRENCY): number {
  const cleaned = input
    .trim()
    .replaceAll(',', '')
    .replaceAll('_', '')
    .replace(/(?:INR|USD|EUR|GBP|JPY|Rs\.?|₹|\$|€|£)/gi, '')
    .replace(/\s+/g, '');

  if (cleaned.length === 0) {
    throw new InvalidAmountError('Amount cannot be empty');
  }

  const tokens: string[] = [];
  let i = 0;
  while (i < cleaned.length) {
    const ch = cleaned[i] ?? '';
    if ('+-*/()'.includes(ch)) {
      tokens.push(ch);
      i++;
      continue;
    }
    if ((ch >= '0' && ch <= '9') || ch === '.') {
      let end = i;
      let dotCount = 0;
      while (end < cleaned.length) {
        const c = cleaned[end] ?? '';
        if (c >= '0' && c <= '9') {
          end++;
        } else if (c === '.') {
          dotCount++;
          if (dotCount > 1) {
            throw new InvalidAmountError(`Invalid number in expression: "${input}"`);
          }
          end++;
        } else {
          break;
        }
      }
      const numBody = cleaned.slice(i, end);
      if (numBody === '.' || numBody.endsWith('.')) {
        throw new InvalidAmountError(`Invalid number in expression: "${input}"`);
      }
      if (end < cleaned.length && (cleaned[end] === 'k' || cleaned[end] === 'K')) {
        end++;
      }
      tokens.push(cleaned.slice(i, end));
      i = end;
      continue;
    }
    throw new InvalidAmountError(`Unexpected character "${ch}" in amount expression`);
  }

  let pos = 0;
  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpr(): Rational {
    let left = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = consume();
      const right = parseTerm();
      left =
        op === '+'
          ? makeRational(left.num * right.den + right.num * left.den, left.den * right.den)
          : makeRational(left.num * right.den - right.num * left.den, left.den * right.den);
    }
    return left;
  }

  function parseTerm(): Rational {
    let left = parseFactor();
    while (peek() === '*' || peek() === '/') {
      const op = consume();
      const right = parseFactor();
      left =
        op === '*'
          ? makeRational(left.num * right.num, left.den * right.den)
          : makeRational(left.num * right.den, left.den * right.num);
    }
    return left;
  }

  function parseFactor(): Rational {
    const tok = peek();
    if (!tok) {
      throw new InvalidAmountError(`Unexpected end of amount expression: "${input}"`);
    }
    if (tok === '+' || tok === '-') {
      consume();
      const inner = parseFactor();
      return tok === '-' ? { num: -inner.num, den: inner.den } : inner;
    }
    if (tok === '(') {
      consume();
      const inner = parseExpr();
      if (consume() !== ')') {
        throw new InvalidAmountError(`Unbalanced parentheses in amount expression: "${input}"`);
      }
      return inner;
    }
    if (/^(?:\d+(?:\.\d+)?|\.\d+)[kK]?$/.test(tok)) {
      consume();
      return tokenToRational(tok);
    }
    throw new InvalidAmountError(`Invalid token "${tok}" in amount expression: "${input}"`);
  }

  const result = parseExpr();
  if (pos !== tokens.length) {
    throw new InvalidAmountError(`Unexpected trailing input in amount expression: "${input}"`);
  }

  const decimals = BigInt(getCurrencyDecimals(currency));
  const scaledNum = result.num * 10n ** decimals;
  const sign = scaledNum < 0n ? -1n : 1n;
  const absNum = scaledNum < 0n ? -scaledNum : scaledNum;
  const roundedAbs = (absNum + result.den / 2n) / result.den;
  const finalBigInt = roundedAbs === 0n ? 0n : sign * roundedAbs;
  const minor = Number(finalBigInt);

  if (!Number.isSafeInteger(minor)) {
    throw new InvalidAmountError(`Amount exceeds safe integer range: "${input}"`);
  }
  return minor;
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
