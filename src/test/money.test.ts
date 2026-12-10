import { describe, expect, it } from 'vitest';
import { allocate, convertMinor, currencyDecimals, formatMoney, parseMoney, toDecimalString } from '../lib/money';

describe('currency decimals', () => {
  it('knows minor units per currency', () => {
    expect(currencyDecimals('SGD')).toBe(2);
    expect(currencyDecimals('JPY')).toBe(0);
    expect(currencyDecimals('KWD')).toBe(3);
  });
});

describe('formatMoney', () => {
  it('formats with symbols and grouping', () => {
    expect(formatMoney(4520, 'SGD')).toBe('S$45.20');
    expect(formatMoney(4000, 'EUR')).toBe('€40.00');
    expect(formatMoney(400000, 'JPY')).toBe('¥400,000');
    expect(formatMoney(123456789, 'USD')).toBe('US$1,234,567.89');
  });
  it('adds signs only when asked (and always for negatives)', () => {
    expect(formatMoney(1200, 'SGD', { sign: true })).toBe('+S$12.00');
    expect(formatMoney(-1200, 'SGD', { sign: true })).toBe('−S$12.00');
    expect(formatMoney(-1200, 'SGD')).toBe('−S$12.00');
    expect(formatMoney(0, 'SGD', { sign: true })).toBe('S$0.00');
  });
});

describe('parseMoney', () => {
  it('parses decimal strings to minor units without floats', () => {
    expect(parseMoney('45.2', 'SGD')).toBe(4520);
    expect(parseMoney('0.1', 'SGD')).toBe(10);
    expect(parseMoney('1,234.56', 'SGD')).toBe(123456);
    expect(parseMoney('45,20', 'EUR')).toBe(4520);
    expect(parseMoney('4000', 'JPY')).toBe(4000);
    expect(parseMoney('19.999', 'SGD')).toBe(2000);
    expect(parseMoney('abc', 'SGD')).toBeNull();
    expect(parseMoney('', 'SGD')).toBeNull();
  });
  it('round-trips through toDecimalString', () => {
    for (const v of [0, 1, 5, 99, 100, 4520, 123456]) expect(parseMoney(toDecimalString(v, 'SGD'), 'SGD')).toBe(v);
    expect(toDecimalString(5, 'SGD')).toBe('0.05');
    expect(toDecimalString(4000, 'JPY')).toBe('4000');
  });
});

describe('allocate (rounding)', () => {
  it('splits evenly with leftover cents to the first people in order', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(200, [1, 1, 1])).toEqual([67, 67, 66]);
    expect(allocate(1, [1, 1, 1])).toEqual([1, 0, 0]);
  });
  it('always sums exactly to the total', () => {
    for (let total = 1; total < 500; total += 7) {
      const w = [3, 1, 7, 2];
      const parts = allocate(total, w);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
    }
  });
  it('skips zero weights', () => {
    expect(allocate(101, [1, 0, 1])).toEqual([51, 0, 50]);
  });
});

describe('convertMinor', () => {
  it('converts once and rounds to the target currency', () => {
    expect(convertMinor(3000, 'EUR', 'SGD', 1.455)).toBe(4365);
    expect(convertMinor(4000, 'EUR', 'SGD', 1.4553)).toBe(5821); // 58.212
    expect(convertMinor(1000, 'JPY', 'SGD', 0.0089)).toBe(890); // ¥1000 → S$8.90
    expect(convertMinor(1000, 'SGD', 'JPY', 112.34)).toBe(1123); // S$10 → ¥1123.4
    expect(convertMinor(4520, 'SGD', 'SGD', 99)).toBe(4520);
  });
  it('rounds half away from float noise', () => {
    expect(convertMinor(1005, 'USD', 'SGD', 1)).toBe(1005);
    expect(convertMinor(1, 'USD', 'SGD', 0.5)).toBe(1); // 0.5 cent rounds up
  });
});
