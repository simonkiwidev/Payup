import { describe, expect, it } from 'vitest';
import { computeBalances, involvement, pairwiseDebts, settleUpTransfers, simplifyDebts } from '../lib/balances';
import { computeSplit, toGroupCurrency } from '../lib/split';
import type { Transfer } from '../lib/types';

type E = { payers: { memberId: string; amount: number }[]; splits: { memberId: string; value: number; amount: number }[]; deleted: boolean };

function exp(payer: string, amount: number, among: string[], deleted = false): E {
  const r = computeSplit(amount, 'equal', among.map((m) => ({ memberId: m, value: 1 })));
  return { payers: [{ memberId: payer, amount }], splits: r.amounts, deleted };
}
function pay(from: string, to: string, amount: number): E {
  return { payers: [{ memberId: from, amount }], splits: [{ memberId: to, value: amount, amount }], deleted: false };
}
function applyTransfers(bal: Map<string, number>, ts: Transfer[]) {
  const b = new Map(bal);
  for (const t of ts) {
    b.set(t.from, (b.get(t.from) ?? 0) + t.amount);
    b.set(t.to, (b.get(t.to) ?? 0) - t.amount);
  }
  return b;
}
const allZero = (b: Map<string, number>) => [...b.values()].every((v) => v === 0);

describe('computeBalances', () => {
  it('nets paid minus owed and always sums to zero', () => {
    const b = computeBalances([exp('simon', 9000, ['simon', 'alex', 'sam']), exp('alex', 1000, ['simon', 'alex', 'sam'])]);
    expect(b.get('simon')).toBe(6000 - 334);
    expect(b.get('alex')).toBe(-3000 + 1000 - 333);
    expect(b.get('sam')).toBe(-3000 - 333);
    expect([...b.values()].reduce((a, c) => a + c)).toBe(0);
  });
  it('ignores deleted expenses and includes payments', () => {
    const b = computeBalances([exp('simon', 9000, ['simon', 'alex', 'sam']), exp('sam', 5000, ['simon', 'sam'], true), pay('alex', 'simon', 3000)]);
    expect(b.get('alex')).toBe(0);
    expect(b.get('simon')).toBe(3000);
    expect(b.get('sam')).toBe(-3000);
  });
  it('handles multiple payers', () => {
    const e: E = { payers: [{ memberId: 'a', amount: 6000 }, { memberId: 'b', amount: 3000 }], splits: computeSplit(9000, 'equal', ['a', 'b', 'c'].map((m) => ({ memberId: m, value: 1 }))).amounts, deleted: false };
    const b = computeBalances([e]);
    expect(b.get('a')).toBe(3000);
    expect(b.get('b')).toBe(0);
    expect(b.get('c')).toBe(-3000);
  });
});

describe('README manual test scenario', () => {
  it('Dinner / Taxi (EUR) / Hotel adds up to zero and settles', () => {
    const dinner = exp('simon', 9000, ['simon', 'alex', 'sam']);
    const taxiSplit = computeSplit(3000, 'equal', [{ memberId: 'simon', value: 1 }, { memberId: 'alex', value: 1 }]);
    const taxi = toGroupCurrency({ amount: 3000, currency: 'EUR', groupCurrency: 'SGD', fxRate: 1.455, payers: [{ memberId: 'alex', amount: 3000 }], splits: taxiSplit.amounts });
    const hotelSplit = computeSplit(30000, 'shares', [{ memberId: 'simon', value: 2 }, { memberId: 'alex', value: 1 }, { memberId: 'sam', value: 1 }]);
    const hotel = { payers: [{ memberId: 'sam', amount: 30000 }], splits: hotelSplit.amounts, deleted: false };
    const all = [dinner, { ...taxi, deleted: false }, hotel];
    const b = computeBalances(all);
    expect([...b.values()].reduce((a, c) => a + c)).toBe(0);
    // simon: paid 90, owes 30 + 21.83 + 150 = 201.83 → −111.83
    expect(b.get('simon')).toBe(-11183);
    // alex: paid 43.65, owes 30 + 21.82 + 75 = 126.82 → −83.17
    expect(b.get('alex')).toBe(-8317);
    // sam: paid 300, owes 30 + 75 = 105 → +195
    expect(b.get('sam')).toBe(19500);
    const t = simplifyDebts(b);
    expect(t).toHaveLength(2);
    expect(allZero(applyTransfers(b, t))).toBe(true);
  });
});

describe('simplifyDebts', () => {
  it('returns nothing when settled', () => {
    expect(simplifyDebts(new Map([['a', 0], ['b', 0]]))).toEqual([]);
  });
  it('settles exact equal-and-opposite pairs first', () => {
    const b = new Map([['a', 500], ['b', 300], ['c', -300], ['d', -500]]);
    const t = simplifyDebts(b);
    expect(t).toEqual([
      { from: 'd', to: 'a', amount: 500 },
      { from: 'c', to: 'b', amount: 300 },
    ]);
  });
  it('chains collapse into a single payment', () => {
    // a owes b 10, b owes c 10 → a pays c 10
    const b = computeBalances([pay('b', 'a', 1000), pay('c', 'b', 1000)]);
    expect(simplifyDebts(b)).toEqual([{ from: 'a', to: 'c', amount: 1000 }]);
  });
  it('uses at most n-1 payments and clears everyone', () => {
    const b = new Map([['a', 1000], ['b', 2000], ['c', -1500], ['d', -700], ['e', -800]]);
    const t = simplifyDebts(b);
    expect(t.length).toBeLessThanOrEqual(4);
    expect(allZero(applyTransfers(b, t))).toBe(true);
  });
  it('handles 1-cent rounding cases', () => {
    const b = computeBalances([exp('a', 100, ['a', 'b', 'c']), exp('b', 1, ['a', 'b', 'c'])]);
    // a: +100 − 34 − 1 = 65; b: +1 −33 −0 = −32; c: −33 −0 = −33
    expect(b.get('a')).toBe(65);
    expect(b.get('b')).toBe(-32);
    expect(b.get('c')).toBe(-33);
    const t = simplifyDebts(b);
    expect(t).toEqual([
      { from: 'c', to: 'a', amount: 33 },
      { from: 'b', to: 'a', amount: 32 },
    ]);
    const b2 = new Map([['a', 1], ['b', -1]]);
    expect(simplifyDebts(b2)).toEqual([{ from: 'b', to: 'a', amount: 1 }]);
  });
});

describe('pairwiseDebts (simplify off)', () => {
  it('nets each pair across expenses', () => {
    const t = pairwiseDebts([exp('a', 1000, ['a', 'b']), exp('b', 400, ['a', 'b'])]);
    expect(t).toEqual([{ from: 'b', to: 'a', amount: 300 }]);
  });
  it('keeps chains as separate debts', () => {
    const t = pairwiseDebts([pay('b', 'a', 1000), pay('c', 'b', 1000)]);
    expect(t).toHaveLength(2);
    const t2 = settleUpTransfers([pay('b', 'a', 1000), pay('c', 'b', 1000)], true);
    expect(t2).toHaveLength(1);
  });
  it('results always settle the net balances', () => {
    const es = [exp('a', 9001, ['a', 'b', 'c']), exp('b', 3333, ['b', 'c']), exp('c', 12345, ['a', 'b', 'c', 'd'])];
    const b = computeBalances(es);
    expect(allZero(applyTransfers(b, pairwiseDebts(es)))).toBe(true);
    expect(allZero(applyTransfers(b, simplifyDebts(b)))).toBe(true);
  });
});

describe('involvement', () => {
  it('reports lent, borrowed and not involved', () => {
    const e = exp('a', 9000, ['a', 'b', 'c']);
    expect(involvement(e, 'a')).toMatchObject({ involved: true, net: 6000 });
    expect(involvement(e, 'b')).toMatchObject({ involved: true, net: -3000 });
    expect(involvement(e, 'z')).toMatchObject({ involved: false, net: 0 });
    expect(involvement(e, null).involved).toBe(false);
  });
});
