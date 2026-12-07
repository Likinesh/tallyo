import { describe, expect, it } from 'vitest';
import {
  ValidationError,
  addDays,
  addMonths,
  addYears,
  compareLocalDates,
  createFixedClock,
  daysInMonth,
  diffDays,
  formatDate,
  getMonthRange,
  isValidLocalDate,
  toLocalDateString,
  toMonthKey,
} from '../index.js';

describe('clock and dates', () => {
  it('provides injectable fixed clock with IST offset support', () => {
    // 2026-12-06T20:00:00Z -> in IST (+330 min) this is 2026-12-07 01:30
    const epochMs = Date.UTC(2026, 11, 6, 20, 0, 0);
    const utcClock = createFixedClock(epochMs, 0);
    const istClock = createFixedClock(epochMs, 330);

    expect(utcClock.now()).toBe(epochMs);
    expect(utcClock.today()).toBe('2026-12-06');
    expect(istClock.today()).toBe('2026-12-07');
    expect(toLocalDateString(epochMs, 330)).toBe('2026-12-07');
  });

  it('validates calendar dates strictly including leap years', () => {
    expect(isValidLocalDate('2024-02-29')).toBe(true);
    expect(isValidLocalDate('2025-02-29')).toBe(false);
    expect(isValidLocalDate('2025-04-31')).toBe(false);
    expect(isValidLocalDate('2025-13-01')).toBe(false);
    expect(isValidLocalDate('not-a-date')).toBe(false);
  });

  it('performs calendar arithmetic across month boundaries and leap years', () => {
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2025, 2)).toBe(28);
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2025-01-31', 1)).toBe('2025-02-28');
    expect(addYears('2024-02-29', 1)).toBe('2025-02-28');
    expect(diffDays('2026-12-01', '2026-12-06')).toBe(5);
    expect(compareLocalDates('2026-12-01', '2026-12-06')).toBe(-1);
    expect(toMonthKey('2026-12-06')).toBe('2026-12');
    expect(getMonthRange('2024-02')).toEqual({ start: '2024-02-01', end: '2024-02-29' });
  });

  it('formats dates cleanly via core/format', () => {
    expect(formatDate('2026-12-06', { locale: 'en-IN', style: 'medium' })).toContain('2026');
    expect(() => formatDate('2025-02-29')).toThrow(ValidationError);
  });
});
