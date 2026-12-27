import { useMemo } from 'react';
import { computeBalances, settleUpTransfers } from '../lib/balances';
import type { Expense, Group, Member, Transfer } from '../lib/types';

export interface GroupSummary {
  balances: Map<string, number>;
  transfers: Transfer[];
  myBalance: number;
  /** people I'm linked with by suggested payments: + they owe me, − I owe them */
  myLines: { memberId: string; amount: number }[];
}

export function summarize(_group: Group | null, members: Member[], expenses: Expense[], me: string | null): GroupSummary {
  const ids = members.map((m) => m.id);
  const live = expenses.filter((e) => !e.deleted);
  const balances = computeBalances(live, ids);
  const transfers = settleUpTransfers(live, true, ids) // always the fewest payments;
  const myBalance = me ? (balances.get(me) ?? 0) : 0;
  const lines = new Map<string, number>();
  if (me) {
    for (const t of transfers) {
      if (t.to === me) lines.set(t.from, (lines.get(t.from) ?? 0) + t.amount);
      if (t.from === me) lines.set(t.to, (lines.get(t.to) ?? 0) - t.amount);
    }
  }
  return { balances, transfers, myBalance, myLines: [...lines].map(([memberId, amount]) => ({ memberId, amount })).filter((l) => l.amount !== 0) };
}

export function useSummary(group: Group | null, members: Member[], expenses: Expense[], me: string | null) {
  return useMemo(() => summarize(group, members, expenses, me), [group, members, expenses, me]);
}
