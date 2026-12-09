import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  InvalidAmountError,
  addMoney,
  convertMoney,
  formatMoney,
  parseMoney,
  parseMoneyExpression,
  splitMoney,
  subtractMoney,
  sumMoney,
} from '../index.js';

describe('money', () => {
  describe('parseMoney', () => {
    it('parses basic INR integers and decimals into minor units', () => {
      expect(parseMoney('450')).toBe(45000);
      expect(parseMoney('450.50')).toBe(45050);
      expect(parseMoney('450.5')).toBe(45050);
      expect(parseMoney('0')).toBe(0);
      expect(parseMoney('0.05')).toBe(5);
    });

    it('parses en-IN lakh and crore grouping and currency symbols', () => {
      expect(parseMoney('₹1,20,000')).toBe(12000000);
      expect(parseMoney('₹ 1,23,45,678.90')).toBe(1234567890);
      expect(parseMoney('INR 45,000.25')).toBe(4500025);
      expect(parseMoney('Rs. 1,500')).toBe(150000);
      expect(parseMoney('-₹1,200.50')).toBe(-120050);
      expect(parseMoney('₹-1,200.50')).toBe(-120050);
    });

    it('parses shorthand k/lakh/crore amounts accurately without float drift', () => {
      expect(parseMoney('4.5k')).toBe(450000);
      expect(parseMoney('1.25k')).toBe(125000);
      expect(parseMoney('-2k')).toBe(-200000);
    });

    it('handles zero-decimal currencies like JPY', () => {
      expect(parseMoney('1000', 'JPY')).toBe(1000);
    });

    it('throws InvalidAmountError on invalid inputs', () => {
      expect(() => parseMoney('')).toThrow(InvalidAmountError);
      expect(() => parseMoney('abc')).toThrow(InvalidAmountError);
      expect(() => parseMoney('12.345')).toThrow(InvalidAmountError);
      expect(() => parseMoney('NaN')).toThrow(InvalidAmountError);
      expect(() => parseMoney('Infinity')).toThrow(InvalidAmountError);
      expect(() => parseMoney('12..34')).toThrow(InvalidAmountError);
    });
  });

  describe('parseMoneyExpression', () => {
    it('evaluates calculator expressions safely without float drift or eval', () => {
      expect(parseMoneyExpression('450')).toBe(45000);
      expect(parseMoneyExpression('450+120')).toBe(57000);
      expect(parseMoneyExpression('3 * 150')).toBe(45000);
      expect(parseMoneyExpression('0.1 + 0.2')).toBe(30);
      expect(parseMoneyExpression('(1200 + 300) / 2')).toBe(75000);
      expect(parseMoneyExpression('₹1,200.50 - 200.25')).toBe(100025);
      expect(parseMoneyExpression('4.5k + 500')).toBe(500000);
      expect(parseMoneyExpression('100 / 3')).toBe(3333);
      expect(parseMoneyExpression('1000 / 3', 'JPY')).toBe(333);
    });

    it('throws InvalidAmountError on division by zero or invalid expressions', () => {
      expect(() => parseMoneyExpression('')).toThrow(InvalidAmountError);
      expect(() => parseMoneyExpression('100 / 0')).toThrow(InvalidAmountError);
      expect(() => parseMoneyExpression('(100 + 20')).toThrow(InvalidAmountError);
      expect(() => parseMoneyExpression('450 +')).toThrow(InvalidAmountError);
      expect(() => parseMoneyExpression('alert(1)')).toThrow(InvalidAmountError);
    });
  });

  describe('formatMoney', () => {
    it('formats INR with en-IN lakh/crore grouping', () => {
      expect(formatMoney(12000000, { currency: 'INR', locale: 'en-IN' })).toBe('₹1,20,000.00');
      expect(formatMoney(-45050, { currency: 'INR', locale: 'en-IN' })).toBe('-₹450.50');
      expect(formatMoney(45000, { currency: 'INR', locale: 'en-IN', showSign: true })).toBe(
        '+₹450.00',
      );
    });

    it('throws InvalidAmountError for non-integer minor units', () => {
      expect(() => formatMoney(12.5)).toThrow(InvalidAmountError);
      expect(() => formatMoney(Number.NaN)).toThrow(InvalidAmountError);
    });
  });

  describe('arithmetic and splitting', () => {
    it('adds and subtracts integers accurately', () => {
      expect(addMoney(10050, 20025)).toBe(30075);
      expect(subtractMoney(10050, 20025)).toBe(-9975);
      expect(sumMoney([100, -250, 350])).toBe(200);
    });

    it('splits evenly without losing a paisa', () => {
      expect(splitMoney(100, 3)).toEqual([34, 33, 33]);
      expect(splitMoney(-100, 3)).toEqual([-34, -33, -33]);
      expect(splitMoney(0, 4)).toEqual([0, 0, 0, 0]);
    });

    it('rejects invalid split counts', () => {
      expect(() => splitMoney(100, 0)).toThrow(InvalidAmountError);
      expect(() => splitMoney(100, -2)).toThrow(InvalidAmountError);
      expect(() => splitMoney(100, 1.5)).toThrow(InvalidAmountError);
    });

    it('converts amounts using exchange rate', () => {
      expect(convertMoney(10000, 83.5, 'USD', 'INR')).toBe(835000);
      expect(convertMoney(1000, 1.5, 'USD', 'JPY')).toBe(15);
      expect(() => convertMoney(1000, 0)).toThrow(InvalidAmountError);
      expect(() => convertMoney(1000, -1)).toThrow(InvalidAmountError);
    });
  });

  describe('property tests', () => {
    it('sums are exact regardless of grouping and order', () => {
      fc.assert(
        fc.property(fc.array(fc.integer({ min: -10_000_000, max: 10_000_000 })), (xs) => {
          const forward = sumMoney(xs);
          const reversed = sumMoney([...xs].reverse());
          expect(forward).toBe(reversed);
          const expected = xs.reduce((acc, v) => addMoney(acc, v), 0);
          expect(forward).toBe(expected);
        }),
      );
    });

    it('splits always add back exactly to the total and differ by at most 1 minor unit', () => {
      fc.assert(
        fc.property(
          fc.integer({ min: -100_000_000, max: 100_000_000 }),
          fc.integer({ min: 1, max: 50 }),
          (total, parts) => {
            const shares = splitMoney(total, parts);
            expect(shares).toHaveLength(parts);
            expect(sumMoney(shares)).toBe(total);
            const min = Math.min(...shares);
            const max = Math.max(...shares);
            expect(max - min).toBeLessThanOrEqual(1);
          },
        ),
      );
    });
  });
});
