import type { Expense, Transfer } from './types';

type Bal = Map<string, number>;

function add(m: Bal, id: string, v: number) {
  m.set(id, (m.get(id) ?? 0) + v);
}

/** Net balance per member in group minor units: positive = is owed money, negative = owes. */
export function computeBalances(expenses: Pick<Expense, 'payers' | 'splits' | 'deleted'>[], memberIds: string[] = []): Map<string, number> {
  const bal: Bal = new Map();
  for (const id of memberIds) bal.set(id, 0);
  for (const e of expenses) {
    if (e.deleted) continue;
    for (const p of e.payers) add(bal, p.memberId, p.amount);
    for (const s of e.splits) add(bal, s.memberId, -s.amount);
  }
  return bal;
}

/** Order-stable sort helper: by amount desc then by id */
function byAmountDesc(a: [string, number], b: [string, number]) {
  return b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
}

/**
 * Fewest payments ("simplify debts").
 * 1) settle exact equal-and-opposite pairs first;
 * 2) then repeatedly match the largest creditor with the largest debtor.
 */
export function simplifyDebts(balances: Map<string, number>): Transfer[] {
  const creditors: [string, number][] = [];
  const debtors: [string, number][] = [];
  for (const [id, v] of balances) {
    if (v > 0) creditors.push([id, v]);
    else if (v < 0) debtors.push([id, -v]);
  }
  creditors.sort(byAmountDesc);
  debtors.sort(byAmountDesc);
  const out: Transfer[] = [];

  // exact matches
  for (const d of debtors) {
    if (d[1] === 0) continue;
    const c = creditors.find((c) => c[1] === d[1]);
    if (c) {
      out.push({ from: d[0], to: c[0], amount: d[1] });
      c[1] = 0;
      d[1] = 0;
    }
  }

  // greedy largest vs largest
  for (;;) {
    const cs = creditors.filter((c) => c[1] > 0).sort(byAmountDesc);
    const ds = debtors.filter((d) => d[1] > 0).sort(byAmountDesc);
    if (cs.length === 0 || ds.length === 0) break;
    const c = cs[0];
    const d = ds[0];
    const amt = Math.min(c[1], d[1]);
    out.push({ from: d[0], to: c[0], amount: amt });
    c[1] -= amt;
    d[1] -= amt;
  }
  return out;
}

/**
 * Pairwise debts without simplification: within each expense the people who owe
 * pay the people who paid (in stable order), then each pair is netted across all expenses.
 */
export function pairwiseDebts(expenses: Pick<Expense, 'payers' | 'splits' | 'deleted'>[]): Transfer[] {
  const owes = new Map<string, number>(); // key "from|to"
  for (const e of expenses) {
    if (e.deleted) continue;
    const net = new Map<string, number>();
    const order: string[] = [];
    const touch = (id: string) => {
      if (!net.has(id)) {
        net.set(id, 0);
        order.push(id);
      }
    };
    for (const p of e.payers) {
      touch(p.memberId);
      add(net, p.memberId, p.amount);
    }
    for (const s of e.splits) {
      touch(s.memberId);
      add(net, s.memberId, -s.amount);
    }
    const cred = order.filter((id) => net.get(id)! > 0).map((id) => [id, net.get(id)!] as [string, number]);
    const debt = order.filter((id) => net.get(id)! < 0).map((id) => [id, -net.get(id)!] as [string, number]);
    let ci = 0;
    for (const d of debt) {
      while (d[1] > 0 && ci < cred.length) {
        const c = cred[ci];
        const amt = Math.min(c[1], d[1]);
        const key = d[0] + '|' + c[0];
        owes.set(key, (owes.get(key) ?? 0) + amt);
        c[1] -= amt;
        d[1] -= amt;
        if (c[1] === 0) ci++;
      }
    }
  }
  const out: Transfer[] = [];
  const done = new Set<string>();
  for (const [key, v] of owes) {
    const [a, b] = key.split('|');
    const pair = a < b ? a + '|' + b : b + '|' + a;
    if (done.has(pair)) continue;
    done.add(pair);
    const back = owes.get(b + '|' + a) ?? 0;
    const netAmt = v - back;
    if (netAmt > 0) out.push({ from: a, to: b, amount: netAmt });
    else if (netAmt < 0) out.push({ from: b, to: a, amount: -netAmt });
  }
  return out.sort((x, y) => y.amount - x.amount || (x.from + x.to < y.from + y.to ? -1 : 1));
}

/** Suggested settle-up payments for a group, respecting the simplify toggle. */
export function settleUpTransfers(expenses: Pick<Expense, 'payers' | 'splits' | 'deleted'>[], simplify: boolean, memberIds: string[] = []): Transfer[] {
  return simplify ? simplifyDebts(computeBalances(expenses, memberIds)) : pairwiseDebts(expenses);
}

/** What `memberId` paid minus their share for a single expense (positive = lent). */
export function involvement(e: Pick<Expense, 'payers' | 'splits'>, memberId: string | null) {
  if (!memberId) return { involved: false, paid: 0, share: 0, net: 0 };
  const paid = e.payers.filter((p) => p.memberId === memberId).reduce((a, p) => a + p.amount, 0);
  const share = e.splits.filter((s) => s.memberId === memberId).reduce((a, s) => a + s.amount, 0);
  const involved = e.payers.some((p) => p.memberId === memberId && p.amount !== 0) || e.splits.some((s) => s.memberId === memberId && s.amount !== 0);
  return { involved, paid, share, net: paid - share };
}
