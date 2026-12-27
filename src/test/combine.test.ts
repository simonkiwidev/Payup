import { describe, expect, it } from 'vitest';
import { cleanCombined, combinedSettle, households } from '../lib/combine';
import type { Expense } from '../lib/types';

const ex = (payer: string, amount: number, splits: [string, number][]): Expense =>
  ({ payers: [{ memberId: payer, amount }], splits: splits.map(([memberId, a]) => ({ memberId, amount: a })), deleted: false }) as unknown as Expense;

// Alice is owed 158, Bruce owes 52, Cara owes 106
const expenses = [ex('alice', 21000, [['bruce', 5200], ['cara', 10600], ['alice', 5200]])];
const ids = ['alice', 'bruce', 'cara'];

describe('combined accounts', () => {
  it('without combining, Bruce and Cara each pay Alice', () => {
    const { transfers } = combinedSettle(expenses, true, ids, {});
    expect(transfers).toEqual(
      expect.arrayContaining([
        { from: 'bruce', to: 'alice', amount: 5200 },
        { from: 'cara', to: 'alice', amount: 10600 },
      ]),
    );
  });

  it("Bruce's debt is folded into Alice's account", () => {
    const { transfers, inside } = combinedSettle(expenses, true, ids, { bruce: 'alice' });
    expect(transfers).toEqual([{ from: 'cara', to: 'alice', amount: 10600 }]);
    expect(inside).toEqual([{ from: 'bruce', to: 'alice', amount: 5200 }]);
  });

  it('a combined account that owes overall pays from the primary', () => {
    // Bruce owes Cara 100, Alice is owed 30 by Cara → together they owe Cara 70
    const e = [ex('cara', 10000, [['bruce', 10000]]), ex('alice', 3000, [['cara', 3000]])];
    const { transfers, inside } = combinedSettle(e, true, ids, { bruce: 'alice' });
    expect(transfers).toEqual([{ from: 'alice', to: 'cara', amount: 7000 }]);
    expect(inside).toEqual([{ from: 'bruce', to: 'alice', amount: 10000 }]);
  });

  it('works with simplify off too', () => {
    const { transfers } = combinedSettle(expenses, false, ids, { bruce: 'alice' });
    expect(transfers).toEqual([{ from: 'cara', to: 'alice', amount: 10600 }]);
  });

  it('ignores broken links', () => {
    expect(cleanCombined({ bruce: 'alice', zed: 'alice', cara: 'cara' }, ids)).toEqual({ bruce: 'alice' });
    // a chain (Bruce → Alice → Cara) can't be followed, so the link that points at a non-primary is dropped
    expect(cleanCombined({ bruce: 'alice', alice: 'cara' }, ids)).toEqual({ alice: 'cara' });
    expect([...households({ bruce: 'alice', cara: 'alice' })]).toEqual([['alice', ['alice', 'bruce', 'cara']]]);
  });

  it("Napier trip: Aunty's payments add up to exactly what she owes", () => {
    // balances: Simon +468.54, Kathryn +75.88, Kal −248.40, Aunty −296.02; Kal shares Simon's account
    const e = [ex('simon', 46854, [['kal', 24840], ['aunty', 22014]]), ex('kathryn', 7588, [['aunty', 7588]])];
    const { transfers, inside } = combinedSettle(e, true, ['simon', 'kathryn', 'kal', 'aunty'], { kal: 'simon' });
    expect(transfers).toEqual(
      expect.arrayContaining([
        { from: 'aunty', to: 'simon', amount: 22014 },
        { from: 'aunty', to: 'kathryn', amount: 7588 },
      ]),
    );
    expect(transfers).toHaveLength(2);
    expect(transfers.filter((t) => t.from === 'aunty').reduce((a, t) => a + t.amount, 0)).toBe(29602);
    expect(inside).toEqual([{ from: 'kal', to: 'simon', amount: 24840 }]);
  });
});
