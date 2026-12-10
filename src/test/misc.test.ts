import { describe, expect, it } from 'vitest';
import { advanceDate, dueOccurrences } from '../lib/dates';
import { suggestCategory } from '../lib/categories';
import { decodeRecovery, encodeRecovery } from '../lib/recovery';
import { buildCsv } from '../lib/csv';
import type { Expense, Group, Member } from '../lib/types';

describe('recurring dates', () => {
  it('advances by period', () => {
    expect(advanceDate('2026-01-01', 'weekly')).toBe('2026-01-08');
    expect(advanceDate('2026-01-01', 'fortnightly')).toBe('2026-01-15');
    expect(advanceDate('2026-01-31', 'monthly')).toBe('2026-02-28');
    expect(advanceDate('2026-02-28', 'monthly', 31)).toBe('2026-03-31');
    expect(advanceDate('2026-12-15', 'monthly')).toBe('2027-01-15');
    expect(advanceDate('2028-02-29', 'yearly')).toBe('2029-02-28');
  });
  it('lists every missed occurrence', () => {
    expect(dueOccurrences('2026-01-01', 'weekly', '2026-01-20')).toEqual({ dates: ['2026-01-01', '2026-01-08', '2026-01-15'], next: '2026-01-22' });
    expect(dueOccurrences('2026-02-01', 'monthly', '2026-01-20').dates).toEqual([]);
  });
});

describe('category suggestions', () => {
  it('maps keywords', () => {
    expect(suggestCategory('Taxi to airport')).toBe('transport');
    expect(suggestCategory('Dinner at Lau Pa Sat')).toBe('food');
    expect(suggestCategory('Hotel Ubud')).toBe('accommodation');
    expect(suggestCategory('zzz')).toBeNull();
  });
});

describe('recovery code', () => {
  it('round-trips', () => {
    const code = encodeRecovery('Simón', [{ g: 'g1', c: 'abcdefghij', m: 'm1' }]);
    expect(code.startsWith('PAYUP1-')).toBe(true);
    expect(decodeRecovery(code)).toEqual({ name: 'Simón', entries: [{ g: 'g1', c: 'abcdefghij', m: 'm1' }] });
    expect(decodeRecovery('nope')).toBeNull();
  });
});

describe('csv export', () => {
  it('writes a row per expense with each member share', () => {
    const g = { id: 'g', name: 'T', currency: 'SGD' } as Group;
    const ms = [{ id: 'a', name: 'Simon' }, { id: 'b', name: 'Alex, Jr' }] as Member[];
    const e = {
      id: 'e', kind: 'expense', description: 'Taxi "airport"', category: 'transport', date: '2026-01-02', notes: '',
      amount: 3000, currency: 'EUR', fxRate: 1.455, groupAmount: 4365,
      payers: [{ memberId: 'b', amount: 4365 }], splitType: 'equal',
      splits: [{ memberId: 'a', value: 1, amount: 2183 }, { memberId: 'b', value: 1, amount: 2182 }], deleted: false, createdAt: 1,
    } as Expense;
    const csv = buildCsv(g, ms, [e]);
    const lines = csv.trim().split('\r\n');
    expect(lines[0]).toContain('"Alex, Jr share (SGD)"');
    expect(lines[1]).toBe('2026-01-02,Expense,"Taxi ""airport""",Transport,30.00,EUR,1.455,43.65,"Alex, Jr",21.83,21.82,');
  });
});
