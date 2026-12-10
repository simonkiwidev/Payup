import { describe, expect, it } from 'vitest';
import { computeSplit, payersRemaining, toGroupCurrency } from '../lib/split';

const amounts = (r: ReturnType<typeof computeSplit>) => r.amounts.map((a) => a.amount);

describe('equal split', () => {
  it('splits evenly', () => {
    const r = computeSplit(9000, 'equal', [{ memberId: 'a', value: 1 }, { memberId: 'b', value: 1 }, { memberId: 'c', value: 1 }]);
    expect(r.ok).toBe(true);
    expect(amounts(r)).toEqual([3000, 3000, 3000]);
  });
  it('gives leftover cents in stable order', () => {
    const r = computeSplit(1000, 'equal', [{ memberId: 'a', value: 1 }, { memberId: 'b', value: 1 }, { memberId: 'c', value: 1 }]);
    expect(amounts(r)).toEqual([334, 333, 333]);
  });
  it('excludes unticked people', () => {
    const r = computeSplit(1001, 'equal', [{ memberId: 'a', value: 1 }, { memberId: 'b', value: 0 }, { memberId: 'c', value: 1 }]);
    expect(amounts(r)).toEqual([501, 0, 500]);
  });
  it('needs at least one person', () => {
    expect(computeSplit(100, 'equal', [{ memberId: 'a', value: 0 }]).ok).toBe(false);
  });
});

describe('exact split', () => {
  it('accepts amounts that add up', () => {
    const r = computeSplit(5000, 'exact', [{ memberId: 'a', value: 2000 }, { memberId: 'b', value: 3000 }]);
    expect(r.ok).toBe(true);
    expect(amounts(r)).toEqual([2000, 3000]);
  });
  it('reports what is left to assign', () => {
    const r = computeSplit(5000, 'exact', [{ memberId: 'a', value: 2000 }, { memberId: 'b', value: 2500 }]);
    expect(r.ok).toBe(false);
    expect(r.remaining).toBe(500);
    expect(computeSplit(5000, 'exact', [{ memberId: 'a', value: 6000 }]).remaining).toBe(-1000);
  });
});

describe('percent split', () => {
  it('splits by percentage and sums exactly', () => {
    const r = computeSplit(1000, 'percent', [{ memberId: 'a', value: 33.33 }, { memberId: 'b', value: 33.33 }, { memberId: 'c', value: 33.34 }]);
    expect(r.ok).toBe(true);
    expect(amounts(r).reduce((x, y) => x + y)).toBe(1000);
    expect(amounts(r)).toEqual([334, 333, 333]);
  });
  it('blocks when not 100%', () => {
    const r = computeSplit(1000, 'percent', [{ memberId: 'a', value: 50 }, { memberId: 'b', value: 40 }]);
    expect(r.ok).toBe(false);
    expect(r.remaining).toBeCloseTo(10);
  });
});

describe('shares split', () => {
  it('splits 2:1:1', () => {
    const r = computeSplit(30000, 'shares', [{ memberId: 'a', value: 2 }, { memberId: 'b', value: 1 }, { memberId: 'c', value: 1 }]);
    expect(amounts(r)).toEqual([15000, 7500, 7500]);
  });
  it('handles uneven shares with rounding', () => {
    const r = computeSplit(100, 'shares', [{ memberId: 'a', value: 1 }, { memberId: 'b', value: 1 }, { memberId: 'c', value: 1 }]);
    expect(amounts(r)).toEqual([34, 33, 33]);
    const r2 = computeSplit(1000, 'shares', [{ memberId: 'a', value: 1.5 }, { memberId: 'b', value: 1 }]);
    expect(amounts(r2)).toEqual([600, 400]);
  });
});

describe('adjustment split', () => {
  it('adds adjustments on top of an equal split of the rest', () => {
    // total 100, a +10 → rest 90 split 3 ways = 30 each; a = 40
    const r = computeSplit(10000, 'adjust', [{ memberId: 'a', value: 1000 }, { memberId: 'b', value: 0 }, { memberId: 'c', value: 0 }]);
    expect(amounts(r)).toEqual([4000, 3000, 3000]);
  });
  it('supports negative adjustments and rounding', () => {
    const r = computeSplit(1000, 'adjust', [{ memberId: 'a', value: -100 }, { memberId: 'b', value: 0 }, { memberId: 'c', value: 0 }]);
    // rest 1100 / 3 = 367,367,366 → a = 267
    expect(amounts(r)).toEqual([267, 367, 366]);
    expect(amounts(r).reduce((x, y) => x + y)).toBe(1000);
  });
  it('rejects adjustments bigger than the total', () => {
    expect(computeSplit(1000, 'adjust', [{ memberId: 'a', value: 2000 }]).ok).toBe(false);
  });
});

describe('multiple payers', () => {
  it('must add up to the total', () => {
    expect(payersRemaining(9000, [{ memberId: 'a', amount: 5000 }, { memberId: 'b', amount: 4000 }])).toBe(0);
    expect(payersRemaining(9000, [{ memberId: 'a', amount: 5000 }])).toBe(4000);
  });
});

describe('toGroupCurrency', () => {
  it('converts the total once and allocates payers and shares exactly', () => {
    const r = toGroupCurrency({
      amount: 3000,
      currency: 'EUR',
      groupCurrency: 'SGD',
      fxRate: 1.455,
      payers: [{ memberId: 'alex', amount: 3000 }],
      splits: [
        { memberId: 'simon', value: 1, amount: 1500 },
        { memberId: 'alex', value: 1, amount: 1500 },
      ],
    });
    expect(r.groupAmount).toBe(4365);
    expect(r.payers.map((p) => p.amount)).toEqual([4365]);
    expect(r.splits.map((s) => s.amount)).toEqual([2183, 2182]);
    expect(r.splits[0].origAmount).toBe(1500);
  });
  it('keeps same-currency amounts untouched', () => {
    const r = toGroupCurrency({
      amount: 1000,
      currency: 'SGD',
      groupCurrency: 'SGD',
      fxRate: 1,
      payers: [{ memberId: 'a', amount: 600 }, { memberId: 'b', amount: 400 }],
      splits: [{ memberId: 'a', value: 1, amount: 334 }, { memberId: 'b', value: 1, amount: 333 }, { memberId: 'c', value: 1, amount: 333 }],
    });
    expect(r.payers.map((p) => p.amount)).toEqual([600, 400]);
    expect(r.splits.map((s) => s.amount)).toEqual([334, 333, 333]);
  });
  it('splits multiple foreign payers proportionally', () => {
    const r = toGroupCurrency({
      amount: 1000,
      currency: 'JPY',
      groupCurrency: 'SGD',
      fxRate: 0.0089,
      payers: [{ memberId: 'a', amount: 500 }, { memberId: 'b', amount: 500 }],
      splits: [{ memberId: 'a', value: 1, amount: 500 }, { memberId: 'b', value: 1, amount: 500 }],
    });
    expect(r.groupAmount).toBe(890);
    expect(r.payers.map((p) => p.amount)).toEqual([445, 445]);
  });
});
