import { describe, expect, it } from 'vitest';
import { computeItemised, normaliseItemised, setPercent, splitItem, toggleClaim } from '../lib/itemised';
import type { BillItem, Expense, Itemised } from '../lib/types';

let n = 0;
const item = (name: string, amount: number, mode: BillItem['mode'], claims: Record<string, number> = {}): BillItem => ({ id: `i${n}`, name, amount, mode, order: n++, claims });
const bill = (items: BillItem[], extra: Partial<Itemised> = {}): Itemised => ({
  items: Object.fromEntries(items.map((i) => [i.id, i])),
  unclaimed: 'payer',
  people: ['simon', 'kal', 'alex'],
  request: null,
  done: {},
  ...extra,
});
const paidBySimon = [{ memberId: 'simon', amount: 11900 }];

describe('itemised bills', () => {
  it('splits tax and service charge in proportion to what each person had (the $119 example)', () => {
    const r = computeItemised(
      bill([
        item('Steak', 5000, 'equal', { simon: 1 }),
        item('Pasta', 1700, 'equal', { kal: 1 }),
        item('Wine', 3300, 'equal', { alex: 1 }),
        item('GST 9%', 900, 'bill'),
        item('Service 10%', 1000, 'bill'),
      ]),
      paidBySimon,
    );
    expect(r.totals.simon).toBe(5000 + 450 + 500);
    expect(r.totals.kal).toBe(1700 + 153 + 170);
    expect(r.totals.alex).toBe(3300 + 297 + 330);
    expect(r.totals.simon + r.totals.kal + r.totals.alex).toBe(11900);
  });

  it('shares an item equally, by shares, or by exact amounts', () => {
    const r = computeItemised(
      bill([
        item('Pizza', 3000, 'equal', { simon: 1, kal: 1, alex: 1 }),
        item('Beer jug', 3000, 'shares', { simon: 2, kal: 1 }),
        item('Platter', 2000, 'exact', { kal: 1200, alex: 800 }),
      ]),
      [{ memberId: 'simon', amount: 8000 }],
    );
    expect(r.totals).toEqual({ simon: 1000 + 2000, kal: 1000 + 1000 + 1200, alex: 1000 + 800 });
  });

  it('puts unclaimed items on the payer by default, with tax following them', () => {
    const r = computeItemised(bill([item('Noodles', 1000, 'equal', { kal: 1 }), item('Mystery dish', 1000, 'equal'), item('Service', 200, 'bill')]), [{ memberId: 'simon', amount: 2200 }]);
    expect(r.unclaimed).toBe(1000);
    expect(r.totals).toEqual({ kal: 1100, simon: 1100 });
  });

  it('can split unclaimed items between everyone on the bill instead', () => {
    const r = computeItemised(bill([item('Noodles', 1200, 'equal')], { unclaimed: 'everyone' }), [{ memberId: 'simon', amount: 1200 }]);
    expect(r.totals).toEqual({ simon: 400, kal: 400, alex: 400 });
  });

  it('treats a partly filled exact item as partly unclaimed', () => {
    const r = computeItemised(bill([item('Platter', 2000, 'exact', { kal: 500 })]), [{ memberId: 'simon', amount: 2000 }]);
    expect(r.totals).toEqual({ kal: 500, simon: 1500 });
    expect(r.unclaimed).toBe(1500);
  });

  it('handles a discount as a negative % of bill line', () => {
    const r = computeItemised(bill([item('A', 3000, 'equal', { simon: 1 }), item('B', 1000, 'equal', { kal: 1 }), item('10% off', -400, 'bill')]), [{ memberId: 'simon', amount: 3600 }]);
    expect(r.totals).toEqual({ simon: 2700, kal: 900 });
  });

  it('recomputes stored splits from the items (and into the group currency)', () => {
    const it = bill([item('Pad thai', 18000, 'equal', { kal: 1 }), item('Beer', 12000, 'equal', { simon: 1, kal: 1 })]);
    const e = {
      id: 'e', kind: 'expense', description: 'Dinner', category: 'food', date: '2026-12-20', notes: '',
      amount: 30000, currency: 'THB', fxRate: 0.038, groupAmount: 1140,
      payers: [{ memberId: 'simon', amount: 1140, origAmount: 30000 }], splitType: 'itemised', splits: [], itemised: it,
      recurring: null, createdBy: 'simon', createdAt: 0, updatedBy: null, updatedAt: null, deleted: false,
    } as Expense;
    const out = normaliseItemised(e);
    expect(out.splits.map((s) => [s.memberId, s.origAmount, s.amount])).toEqual([
      ['kal', 24000, 912],
      ['simon', 6000, 228],
    ]);
  });
});

describe('percentage of one item', () => {
  it('splits 20/80, leaves the rest unclaimed, and treats 3 × 33.33 as everything', () => {
    const r = computeItemised(bill([item('Crab', 1000, 'percent', { simon: 20, kal: 80 })]), paidBySimon);
    expect(r.totals.simon + r.totals.kal).toBe(1000);
    expect(r.totals.kal).toBe(800);
    const part = computeItemised(bill([item('Crab', 1000, 'percent', { kal: 30 })]), paidBySimon);
    expect([part.totals.kal, part.unclaimed]).toEqual([300, 700]);
    expect(computeItemised(bill([item('Crab', 1000, 'percent', { simon: 33.33, kal: 33.33, alex: 33.33 })]), paidBySimon).unclaimed).toBe(0);
  });
  it('fills in the other person', () => {
    const two = toggleClaim('percent', toggleClaim('percent', {}, 'a'), 'b');
    expect(two).toEqual({ a: '50', b: '50' });
    expect(setPercent(two, 'a', '20')).toEqual({ a: '20', b: '80' });
    expect(toggleClaim('percent', two, 'b')).toEqual({ a: '100' });
  });
});

it('% of bill includes someone who joins later without anyone adding them to it', () => {
  const items = [item('Rice', 1000, 'equal', { simon: 1 }), item('Soup', 1000, 'equal'), item('GST', 200, 'bill')];
  expect(computeItemised(bill(items), paidBySimon).totals).toEqual({ simon: 2200 });
  items[1].claims = { zoe: 1 };
  expect(computeItemised(bill(items), paidBySimon).totals).toEqual({ simon: 1100, zoe: 1100 });
});

it('splits one item into lines without changing what anyone pays', () => {
  const cake = item('Lava cake', 3201, 'equal', { kal: 1, alex: 1 });
  const wine = item('Wine', 1000, 'exact', { kal: 501, alex: 499 });
  const b = bill([cake, wine]);
  const before = computeItemised(b, paidBySimon).totals;
  for (const i of [cake, wine]) for (const l of splitItem(b, i.id, 3)) b.items[l.id] = l;
  // and one of the new lines again: ids must not clash
  for (const l of splitItem(b, cake.id, 2)) b.items[l.id] = l;
  const lines = Object.values(b.items).sort((x, y) => x.order - y.order);
  expect(lines.map((l) => l.name)).toEqual([...Array(4).fill('Lava cake'), ...Array(3).fill('Wine')]);
  expect(lines.reduce((a, l) => a + l.amount, 0)).toBe(4201);
  const after = computeItemised(b, paidBySimon).totals;
  for (const m of ['kal', 'alex']) expect(Math.abs(after[m] - before[m])).toBeLessThanOrEqual(3);
  expect(after.kal + after.alex).toBe(4201);
});
