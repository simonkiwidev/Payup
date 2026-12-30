import { allocate, sum } from './money';
import type { BillItem, Expense, Itemised } from './types';

export const ITEM_MODES: { id: BillItem['mode']; label: string; hint: string; info: string }[] = [
  { id: 'equal', label: 'Equally', hint: 'shared equally by everyone ticked', info: 'Splits this item evenly between everyone ticked. For example, a $30 pizza ticked by 3 people is $10 each.' },
  { id: 'percent', label: 'Percentage', hint: 'e.g. one person 20%, someone else 80%', info: 'You choose what percent of this item each person pays. For example, one person pays 20% and someone else pays 80%.' },
  { id: 'shares', label: 'Shares', hint: 'e.g. 2 shares for someone who had double', info: 'Splits this item into portions. For example, if one person has 2 shares and another has 1, the first pays two thirds and the second pays one third.' },
  { id: 'exact', label: 'Exact amounts', hint: 'type what each person had', info: 'You type how much of this item each person pays. For example, $12 for one person and $8 for another.' },
  { id: 'bill', label: '% of bill', hint: 'shared between everyone automatically, by how much each person had', info: "Splits this item (like tax, tip, or service charges) based on each person's share of the bill. For example, if someone owes 60% of the subtotal, they'll pay 60% of this charge." },
];

export function itemList(it: Itemised | undefined): BillItem[] {
  return Object.values(it?.items ?? {}).sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));
}

export interface ItemisedResult {
  /** each person's share of the whole bill, expense currency minor units */
  totals: Record<string, number>;
  /** each item: memberId → share (unclaimed money is listed separately) */
  perItem: Record<string, { shares: Record<string, number>; unclaimed: number }>;
  /** money on items nobody has ticked yet (before % of bill lines) */
  unclaimed: number;
  /** sum of the ordinary (not % of bill) items */
  itemsTotal: number;
}

/**
 * Work out who owes what on an itemised bill.
 * - Ordinary items are split between the people who ticked them (equally, by shares or exact amounts).
 * - Anything not ticked goes to the payer(s) or is split between everyone, as the bill says.
 * - "% of bill" lines (tax, service charge…) are split in proportion to what each person's items came to.
 * Totals always add up exactly to the sum of the items.
 */
export function computeItemised(it: Itemised, payers: { memberId: string; amount: number }[]): ItemisedResult {
  const totals: Record<string, number> = {};
  const add = (m: string, x: number) => {
    if (x) totals[m] = (totals[m] ?? 0) + x;
  };
  const perItem: ItemisedResult['perItem'] = {};
  const payerIds = payers.filter((p) => p.amount !== 0).map((p) => p.memberId);
  const payerWeights = payers.filter((p) => p.amount !== 0).map((p) => p.amount);
  const people = it.people.length ? it.people : payerIds;

  // who carries money nobody has claimed
  const spreadUnclaimed = (amount: number, into: Record<string, number>) => {
    if (!amount) return;
    const [ids, weights] = it.unclaimed === 'everyone' || payerIds.length === 0 ? [people, people.map(() => 1)] : [payerIds, payerWeights];
    if (ids.length === 0) return;
    allocate(amount, weights).forEach((x, i) => {
      into[ids[i]] = (into[ids[i]] ?? 0) + x;
      add(ids[i], x);
    });
  };

  const items = itemList(it);
  const base: Record<string, number> = {};
  let unclaimed = 0;
  let itemsTotal = 0;

  for (const item of items.filter((i) => i.mode !== 'bill')) {
    itemsTotal += item.amount;
    const shares: Record<string, number> = {};
    const claimers = Object.entries(item.claims ?? {}).filter(([, v]) => v > 0).sort(([a], [b]) => order(people, a) - order(people, b));
    let rest = item.amount;
    if (claimers.length) {
      let parts: number[];
      if (item.mode === 'exact') {
        const want = sum(claimers.map(([, v]) => Math.round(v)));
        parts = want > item.amount ? allocate(item.amount, claimers.map(([, v]) => v)) : claimers.map(([, v]) => Math.round(v));
      } else if (item.mode === 'percent') {
        // three lots of 33.33% count as all of it
        const pct = sum(claimers.map(([, v]) => v));
        parts = allocate(pct >= 99.9 ? item.amount : Math.round((item.amount * pct) / 100), claimers.map(([, v]) => Math.round(v * 1e4)));
      } else {
        parts = allocate(item.amount, claimers.map(([, v]) => (item.mode === 'shares' ? Math.round(v * 1e6) : 1)));
      }
      claimers.forEach(([m], i) => {
        shares[m] = parts[i];
        add(m, parts[i]);
      });
      rest = item.amount - sum(parts);
    }
    unclaimed += rest;
    const extra: Record<string, number> = {};
    spreadUnclaimed(rest, extra);
    for (const [m, x] of Object.entries({ ...shares })) base[m] = (base[m] ?? 0) + x;
    for (const [m, x] of Object.entries(extra)) base[m] = (base[m] ?? 0) + x;
    perItem[item.id] = { shares, unclaimed: rest };
  }

  // % of bill: in proportion to what each person's items came to
  const baseIds = Object.keys(base).filter((m) => base[m] > 0).sort((a, b) => order(people, a) - order(people, b));
  for (const item of items.filter((i) => i.mode === 'bill')) {
    const shares: Record<string, number> = {};
    if (baseIds.length) {
      allocate(item.amount, baseIds.map((m) => base[m])).forEach((x, i) => {
        shares[baseIds[i]] = x;
        add(baseIds[i], x);
      });
      perItem[item.id] = { shares, unclaimed: 0 };
    } else {
      spreadUnclaimed(item.amount, shares);
      perItem[item.id] = { shares: {}, unclaimed: item.amount };
    }
  }

  return { totals, perItem, unclaimed, itemsTotal };
}

function order(people: string[], m: string) {
  const i = people.indexOf(m);
  return i < 0 ? people.length + m.charCodeAt(0) : i;
}

export function billTotal(it: Itemised): number {
  return sum(itemList(it).map((i) => i.amount));
}

/**
 * Recompute an itemised expense's splits from its items, so ticks made by different
 * people at the same time always produce consistent balances.
 */
export function normaliseItemised(e: Expense): Expense {
  if (!e.itemised || e.kind !== 'expense') return e;
  const payers = e.payers.map((p) => ({ memberId: p.memberId, amount: p.origAmount ?? p.amount }));
  const { totals } = computeItemised(e.itemised, payers);
  const ids = Object.keys(totals).filter((m) => totals[m] !== 0);
  const orig = ids.map((m) => totals[m]);
  if (sum(orig) !== e.amount) return e; // inconsistent data: keep what was saved
  const group = allocate(e.groupAmount, orig);
  return { ...e, splitType: 'itemised', splits: ids.map((m, i) => ({ memberId: m, value: orig[i], amount: group[i], origAmount: orig[i] })) };
}

/** Is this person being asked to tick their items on this bill (and hasn't said Done)? */
export function needsMyClaim(e: Expense, me: string | null): boolean {
  const r = e.itemised?.request;
  if (!me || !r || e.deleted || !r.to.includes(me) || e.itemised?.done?.[me] === r.id) return false;
  try {
    return localStorage.getItem(`payup.claimDone.${r.id}`) !== me;
  } catch {
    return true;
  }
}

/** Remember on this device that I answered this request, even before the save reaches the server. */
export function rememberClaimDone(requestId: string, me: string) {
  try {
    localStorage.setItem(`payup.claimDone.${requestId}`, me);
  } catch {
    /* private mode */
  }
}

/* ---------- editing who had an item ---------- */

/** memberId → what's typed for them: '1' (equal), shares, percent or money */
export type TypedClaims = Record<string, string>;

const num = (v: string | undefined) => Number((v ?? '').replace(',', '.')) || 0;
const tidy = (n: number) => String(Math.round(n * 100) / 100);
const evenly = (ids: string[]): TypedClaims => Object.fromEntries(ids.map((id) => [id, tidy(100 / ids.length)]));

export const percentTotal = (c: TypedClaims) => sum(Object.values(c).map(num));

/** Starting values when an item switches to another way of splitting, keeping who's ticked. */
export function claimsFor(mode: BillItem['mode'], ids: string[]): TypedClaims {
  if (mode === 'bill') return {};
  if (mode === 'percent') return evenly(ids);
  return Object.fromEntries(ids.map((id) => [id, mode === 'exact' ? '' : '1']));
}

/** Tick or untick someone. In percent mode a new person gets what's left, or everyone goes back to even. */
export function toggleClaim(mode: BillItem['mode'], claims: TypedClaims, id: string): TypedClaims {
  const c = { ...claims };
  if (id in c) {
    delete c[id];
    const left = Object.keys(c);
    return mode === 'percent' && left.length === 1 ? { [left[0]]: '100' } : c;
  }
  if (mode !== 'percent') return { ...c, [id]: mode === 'exact' ? '' : '1' };
  const rest = 100 - percentTotal(c);
  if (rest > 0.5) return { ...c, [id]: tidy(rest) };
  const even = new Set(Object.values(c)).size === 1;
  return even ? evenly([...Object.keys(c), id]) : { ...c, [id]: '' };
}

/** Type someone's percent; with two people the other one gets the rest. */
export function setPercent(claims: TypedClaims, id: string, v: string): TypedClaims {
  const c = { ...claims, [id]: v };
  const ids = Object.keys(c);
  const n = num(v);
  if (ids.length === 2 && v.trim() && n <= 100) c[ids.find((x) => x !== id)!] = tidy(100 - n);
  return c;
}

/**
 * One item as `n` separate lines. Whoever was on it stays on every line, so nobody's share changes
 * until people untick the ones that weren't theirs. The first line keeps the item's id; the others
 * get ids made from it, so two people splitting the same item at once end up with the same lines.
 */
export function splitItem(it: Itemised, id: string, n: number): BillItem[] {
  const item = it.items[id];
  const ones = Array.from({ length: n }, () => 1);
  const amounts = allocate(item.amount, ones);
  const claims = Object.entries(item.claims ?? {}).map(([m, v]) => [m, item.mode === 'exact' ? allocate(v, ones) : ones.map(() => v)] as const);
  const next = itemList(it).find((i) => i.order > item.order);
  const step = ((next?.order ?? item.order + 1) - item.order) / n;
  let suffix = 1;
  const newId = () => {
    do suffix++;
    while (it.items[`${id}_${suffix}`]);
    return `${id}_${suffix}`;
  };
  return amounts.map((amount, k) => ({
    ...item,
    id: k ? newId() : id,
    amount,
    order: item.order + step * k,
    claims: Object.fromEntries(claims.map(([m, parts]) => [m, parts[k]] as const).filter(([, v]) => v > 0)),
  }));
}
