import { computeBalances } from './balances';
import { computeItemised, itemList } from './itemised';
import { formatMoney } from './money';
import type { Expense, Group, Member } from './types';

export const isBill = (g: Pick<Group, 'kind'> | null | undefined) => g?.kind === 'bill';

export interface BillPerson {
  id: string;
  /** their share of the bill */
  share: number;
  /** what they still owe the payer after payments (0 = paid up) */
  owes: number;
  /** money they say they paid that the payer hasn't confirmed yet */
  pending: number;
  ticked: boolean;
}

export interface BillStatus {
  bill: Expense;
  payer: string;
  people: BillPerson[];
  /** money on items nobody has ticked yet */
  unclaimed: number;
  itemsTotal: number;
  itemsClaimed: number;
  /** people with a share */
  sharing: number;
  /** paid, and the payer confirmed it */
  paidUp: number;
  /** people whose payment is waiting for the payer to confirm */
  toConfirm: number;
  /** every item claimed and everyone's payment confirmed */
  done: boolean;
  flagged: number;
}

/** Where a "Split a bill" stands. Amounts are in the bill's currency (which is the bill group's currency). */
export function billStatus(members: Member[], expenses: Expense[]): BillStatus | null {
  const live = expenses.filter((e) => !e.deleted);
  const bill = live.filter((e) => e.kind !== 'payment' && e.itemised).sort((a, b) => a.createdAt - b.createdAt)[0];
  if (!bill?.itemised) return null;
  const it = bill.itemised;
  const payer = bill.payers[0]?.memberId ?? '';
  const bal = computeBalances(live, members.map((m) => m.id));
  const res = computeItemised(it, bill.payers.map((p) => ({ memberId: p.memberId, amount: p.origAmount ?? p.amount })));
  const items = itemList(it).filter((i) => i.mode !== 'bill');
  const people = members
    .filter((m) => m.id !== payer && (m.active || (bal.get(m.id) ?? 0) !== 0))
    .map((m) => ({
      id: m.id,
      share: bill.splits.find((s) => s.memberId === m.id)?.amount ?? 0,
      owes: Math.max(0, -(bal.get(m.id) ?? 0)),
      pending: live.filter((e) => e.kind === 'payment' && e.confirmed === false && e.payers[0]?.memberId === m.id).reduce((a, e) => a + e.groupAmount, 0),
      ticked: items.some((i) => (i.claims?.[m.id] ?? 0) > 0),
    }));
  const sharing = people.filter((p) => p.share > 0);
  const itemsClaimed = items.filter((i) => (res.perItem[i.id]?.unclaimed ?? 0) === 0).length;
  return {
    bill,
    payer,
    people,
    unclaimed: res.unclaimed,
    itemsTotal: items.length,
    itemsClaimed,
    sharing: sharing.length,
    paidUp: sharing.filter((p) => p.owes === 0 && !p.pending).length,
    toConfirm: people.filter((p) => p.pending > 0).length,
    done: res.unclaimed === 0 && sharing.length > 0 && people.every((p) => p.owes === 0 && !p.pending),
    flagged: Object.values(it.flags ?? {}).filter((f) => Object.keys(f).length > 0).length,
  };
}

/** The link friends tap. `t` and `by` are only for the chat preview (the page reads the real bill). */
export function billLink(origin: string, g: Pick<Group, 'id' | 'inviteCode'>, bill: Pick<Expense, 'description' | 'amount' | 'currency'>, payerName: string) {
  const q = new URLSearchParams({ code: g.inviteCode, bill: '1', t: `${bill.description} · ${formatMoney(bill.amount, bill.currency)}`, by: payerName });
  return `${origin}/join/${g.id}?${q}`;
}

/** The message a nudge shares: one line per item, so it's easy to read in a chat. */
export function nudgeText(description: string, left: { name: string; amount: number }[], currency: string, link: string) {
  const lines = new Map<string, { name: string; amount: number; n: number }>();
  for (const i of left) {
    const k = `${i.name.toLowerCase()}|${i.amount}`;
    const l = lines.get(k);
    if (l) l.n++;
    else lines.set(k, { ...i, n: 1 });
  }
  const list = [...lines.values()].map((l) => `• ${l.name}${l.n > 1 ? ` ×${l.n}` : ''}: ${formatMoney(l.amount, currency)}${l.n > 1 ? ' each' : ''}`);
  return `🧾 *${description}*\n\n${left.length} item${left.length === 1 ? '' : 's'} not claimed yet:\n\n${list.join('\n')}\n\nHad one of these? Tap to tick it 👇\n${link}`;
}
