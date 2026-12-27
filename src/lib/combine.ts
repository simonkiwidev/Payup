import { computeBalances, settleUpTransfers, simplifyDebts } from './balances';
import type { Expense, Transfer } from './types';

/** member id → primary id. A primary maps to itself; anyone not combined is left out. */
export type Combined = Record<string, string>;

/** Clean up a stored map: drop self-links, unknown people and chains, and households of one. */
export function cleanCombined(raw: Combined | undefined, memberIds: string[]): Combined {
  const ids = new Set(memberIds);
  const out: Combined = {};
  for (const [id, primary] of Object.entries(raw ?? {})) {
    if (id === primary || !ids.has(id) || !ids.has(primary) || raw?.[primary]) continue;
    out[id] = primary;
  }
  return out;
}

export const primaryOf = (c: Combined, id: string) => c[id] ?? id;

/** primary id → everyone in that combined account (primary first) */
export function households(c: Combined): Map<string, string[]> {
  const h = new Map<string, string[]>();
  for (const [id, primary] of Object.entries(c)) {
    if (!h.has(primary)) h.set(primary, [primary]);
    h.get(primary)!.push(id);
  }
  return h;
}

type Ex = Pick<Expense, 'payers' | 'splits' | 'deleted'>;

/**
 * Settle-up payments with combined accounts: everyone in a combined account counts
 * as its primary, so money owed by one member and to another cancels out, and other
 * people pay (or are paid by) the primary.
 * `inside` lists what members of each combined account then owe each other, so they
 * can square up between themselves.
 */
export function combinedSettle(expenses: Ex[], simplify: boolean, memberIds: string[], raw: Combined | undefined): { transfers: Transfer[]; inside: Transfer[] } {
  const c = cleanCombined(raw, memberIds);
  if (Object.keys(c).length === 0) return { transfers: settleUpTransfers(expenses, simplify, memberIds), inside: [] };
  const map = (id: string) => primaryOf(c, id);
  const merged = expenses.map((e) => ({
    deleted: e.deleted,
    payers: e.payers.map((p) => ({ ...p, memberId: map(p.memberId) })),
    splits: e.splits.map((s) => ({ ...s, memberId: map(s.memberId) })),
  }));
  const ids = [...new Set(memberIds.map(map))];
  const transfers = settleUpTransfers(merged, simplify, ids).filter((t) => t.from !== t.to);

  // Once the account is settled with everyone else through the primary, the primary
  // holds the account's whole balance; what's left is between its members.
  const bal = computeBalances(expenses, memberIds);
  const inside: Transfer[] = [];
  for (const [primary, people] of households(c)) {
    const total = people.reduce((a, id) => a + (bal.get(id) ?? 0), 0);
    const local = new Map(people.map((id) => [id, (bal.get(id) ?? 0) - (id === primary ? total : 0)]));
    inside.push(...simplifyDebts(local));
  }
  return { transfers, inside };
}
