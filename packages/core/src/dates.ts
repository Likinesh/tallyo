import { z } from 'zod';
import { ValidationError } from './errors.js';

const LOCAL_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MONTH_KEY_REGEX = /^(\d{4})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

/** Parsed calendar date components. */
export interface LocalDateParts {
  year: number;
  month: number;
  day: number;
}

/** Return true if a year is a Gregorian leap year. */
export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

/** Return the number of days in a given 1-based month (1..12) of a year. */
export function daysInMonth(year: number, month: number): number {
  if (!Number.isInteger(month) || month < 1 || month > 12) {
    throw new ValidationError(`Invalid month: ${month}`);
  }
  switch (month) {
    case 2:
      return isLeapYear(year) ? 29 : 28;
    case 4:
    case 6:
    case 9:
    case 11:
      return 30;
    default:
      return 31;
  }
}

/** Return true if a string is a valid YYYY-MM-DD calendar date. */
export function isValidLocalDate(value: string): boolean {
  const match = LOCAL_DATE_REGEX.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) return false;
  return day >= 1 && day <= daysInMonth(year, month);
}

/** Zod schema validating a calendar date string in YYYY-MM-DD format. */
export const LocalDateSchema = z
  .string()
  .refine(isValidLocalDate, 'Date must be a valid YYYY-MM-DD calendar date');

/** Parse a YYYY-MM-DD string into numeric year, month, and day parts. */
export function parseLocalDate(value: string): LocalDateParts {
  if (!isValidLocalDate(value)) {
    throw new ValidationError(`Invalid calendar date: ${value}`);
  }
  const match = LOCAL_DATE_REGEX.exec(value);
  if (!match) {
    throw new ValidationError(`Invalid calendar date: ${value}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

/** Format numeric year, month (1..12), and day (1..31) into YYYY-MM-DD. */
export function formatLocalDateParts(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  const formatted = `${y}-${m}-${d}`;
  if (!isValidLocalDate(formatted)) {
    throw new ValidationError(`Invalid date parts: ${formatted}`);
  }
  return formatted;
}

/** Convert a UTC epoch millisecond timestamp into a YYYY-MM-DD date with optional minute offset. */
export function toLocalDateString(epochMs: number, offsetMinutes = 0): string {
  if (!Number.isFinite(epochMs)) {
    throw new ValidationError(`Invalid epoch timestamp: ${epochMs}`);
  }
  const shifted = new Date(epochMs + offsetMinutes * 60_000);
  return formatLocalDateParts(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
  );
}

/** Add signed days to a YYYY-MM-DD date and return the resulting YYYY-MM-DD date. */
export function addDays(localDate: string, days: number): string {
  if (!Number.isInteger(days)) {
    throw new ValidationError(`Days must be an integer: ${days}`);
  }
  const { year, month, day } = parseLocalDate(localDate);
  const utc = Date.UTC(year, month - 1, day + days);
  return toLocalDateString(utc, 0);
}

/** Add signed months to a YYYY-MM-DD date, clamping to the target month's last day. */
export function addMonths(localDate: string, months: number): string {
  if (!Number.isInteger(months)) {
    throw new ValidationError(`Months must be an integer: ${months}`);
  }
  const { year, month, day } = parseLocalDate(localDate);
  const totalMonths = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const clampedDay = Math.min(day, daysInMonth(targetYear, targetMonth));
  return formatLocalDateParts(targetYear, targetMonth, clampedDay);
}

/** Add signed years to a YYYY-MM-DD date, clamping leap-day dates to Feb 28 when needed. */
export function addYears(localDate: string, years: number): string {
  if (!Number.isInteger(years)) {
    throw new ValidationError(`Years must be an integer: ${years}`);
  }
  return addMonths(localDate, years * 12);
}

/** Compare two YYYY-MM-DD dates, returning -1, 0, or 1. */
export function compareLocalDates(a: string, b: string): -1 | 0 | 1 {
  parseLocalDate(a);
  parseLocalDate(b);
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/** Return the signed number of days between fromDate and toDate (toDate - fromDate). */
export function diffDays(fromDate: string, toDate: string): number {
  const from = parseLocalDate(fromDate);
  const to = parseLocalDate(toDate);
  const fromMs = Date.UTC(from.year, from.month - 1, from.day);
  const toMs = Date.UTC(to.year, to.month - 1, to.day);
  return Math.round((toMs - fromMs) / MS_PER_DAY);
}

/** Extract the YYYY-MM month key from a YYYY-MM-DD date. */
export function toMonthKey(localDate: string): string {
  parseLocalDate(localDate);
  return localDate.slice(0, 7);
}

/** Return the inclusive start and end YYYY-MM-DD dates for a YYYY-MM month key. */
export function getMonthRange(monthKey: string): { start: string; end: string } {
  const match = MONTH_KEY_REGEX.exec(monthKey);
  if (!match) {
    throw new ValidationError(`Invalid month key: ${monthKey}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new ValidationError(`Invalid month key: ${monthKey}`);
  }
  const lastDay = daysInMonth(year, month);
  return {
    start: formatLocalDateParts(year, month, 1),
    end: formatLocalDateParts(year, month, lastDay),
  };
}

/** Shift a YYYY-MM month key by a signed number of months. */
export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const { start } = getMonthRange(monthKey);
  return toMonthKey(addMonths(start, deltaMonths));
}
