import { describe, expect, it } from 'vitest';
import { billLink, billStatus, nudgeText } from '../lib/quickBill';
import type { Expense, Member } from '../lib/types';

const mem = (id: string): Member => ({ id, name: id, emoji: '', colorIndex: 0, defaultShares: 1, claimedBy: null, active: true, createdAt: 0 });
const members = ['simon', 'alex', 'kal'].map(mem);

const bill = (claims: Record<string, Record<string, number>>, splits: [string, number][]): Expense =>
  ({
    id: 'b', kind: 'expense', description: 'Jumbo', amount: 10000, currency: 'SGD', groupAmount: 10000, createdAt: 1, deleted: false,
    payers: [{ memberId: 'simon', amount: 10000, origAmount: 10000 }],
    splits: splits.map(([memberId, amount]) => ({ memberId, amount })),
    itemised: {
      unclaimed: 'payer', people: ['simon'], request: null, done: {},
      items: {
        a: { id: 'a', name: 'Steak', amount: 6000, mode: 'equal', order: 0, claims: claims.a ?? {} },
        b: { id: 'b', name: 'Wine', amount: 4000, mode: 'equal', order: 1, claims: claims.b ?? {} },
      },
    },
  }) as unknown as Expense;

const payment = (from: string, amount: number): Expense =>
  ({ id: 'p' + from, kind: 'payment', createdAt: 2, deleted: false, payers: [{ memberId: from, amount }], splits: [{ memberId: 'simon', amount }] }) as unknown as Expense;

describe('billStatus', () => {
  it('counts claimed items and who owes', () => {
    const s = billStatus(members, [bill({ b: { alex: 1 } }, [['simon', 6000], ['alex', 4000]])])!;
    expect(s.itemsClaimed).toBe(1);
    expect(s.unclaimed).toBe(6000);
    expect(s.people.find((p) => p.id === 'alex')).toEqual({ id: 'alex', share: 4000, owes: 4000, pending: 0, ticked: true });
    expect(s.people.find((p) => p.id === 'kal')!.ticked).toBe(false);
    expect(s.done).toBe(false);
  });

  it('is done when everything is claimed and paid', () => {
    const e = bill({ a: { simon: 1 }, b: { alex: 1 } }, [['simon', 6000], ['alex', 4000]]);
    expect(billStatus(members, [e])!.done).toBe(false);
    const s = billStatus(members, [e, payment('alex', 4000)])!;
    expect(s.paidUp).toBe(1);
    expect(s.done).toBe(true);
  });

  it('ticking more after paying owes the difference', () => {
    const e = bill({ a: { simon: 1, alex: 1 }, b: { alex: 1 } }, [['simon', 3000], ['alex', 7000]]);
    expect(billStatus(members, [e, payment('alex', 4000)])!.people.find((p) => p.id === 'alex')!.owes).toBe(3000);
  });

  it('builds a share link with a preview title', () => {
    const l = billLink('https://x.app', { id: 'g1', inviteCode: 'abc' }, { description: 'Jumbo', amount: 11900, currency: 'SGD' }, 'Simon');
    const u = new URL(l);
    expect(u.pathname).toBe('/join/g1');
    expect(u.searchParams.get('code')).toBe('abc');
    expect(u.searchParams.get('bill')).toBe('1');
    expect(u.searchParams.get('t')).toMatch(/^Jumbo · S\$119\.00$/);
  });

  it('is not done until the payer confirms the payment', () => {
    const e = bill({ a: { simon: 1 }, b: { alex: 1 } }, [['simon', 6000], ['alex', 4000]]);
    const s = billStatus(members, [e, { ...payment('alex', 4000), groupAmount: 4000, confirmed: false }])!;
    expect(s.people.find((p) => p.id === 'alex')).toMatchObject({ owes: 0, pending: 4000 });
    expect([s.paidUp, s.toConfirm, s.done]).toEqual([0, 1, false]);
  });

  it('writes a nudge with one line per item', () => {
    const t = nudgeText('Jumbo', [{ name: 'Teh', amount: 300 }, { name: 'Prata', amount: 850 }, { name: 'Prata', amount: 850 }], 'SGD', 'https://x.app/j');
    expect(t.split('\n').filter((l) => l.startsWith('•'))).toEqual(['• Teh: S$3.00', '• Prata ×2: S$8.50 each']);
    expect(t).toContain('3 items not claimed yet');
    expect(t.endsWith('\nhttps://x.app/j')).toBe(true);
  });
});
