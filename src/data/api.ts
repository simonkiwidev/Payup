import {
  arrayRemove, arrayUnion, collection, deleteDoc, deleteField, disableNetwork, doc, enableNetwork, getDoc, getDocs, runTransaction, setDoc, updateDoc, writeBatch, type WriteBatch,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { randomId } from '../lib/id';
import { formatMoney } from '../lib/money';
import { dueOccurrences, parseISO, todayISO } from '../lib/dates';
import { splitItem } from '../lib/itemised';
import { prefs } from '../lib/prefs';
import type { Activity, BillItem, Expense, Group, GroupType, ItemMode, Member, PaymentDetail } from '../lib/types';

/**
 * Writes are fire-and-forget: Firestore applies them to the local cache immediately
 * (so the UI updates and works offline) and syncs when a connection is available.
 */
function bg(p: Promise<unknown>, what: string) {
  p.catch((e) => {
    console.error(what, e);
    window.dispatchEvent(new CustomEvent('payup-error', { detail: `Couldn't save (${what}). ${e?.code === 'permission-denied' ? 'Permission denied.' : ''}` }));
  });
}

const uid = () => auth.currentUser?.uid ?? '';

export const MEMBER_COLORS = 8;

function activityRef(groupId: string) {
  return doc(collection(db, 'groups', groupId, 'activity'));
}

function logActivity(b: WriteBatch | null, groupId: string, a: Omit<Activity, 'id' | 'createdAt' | 'uid'> & { createdAt?: number }) {
  const ref = activityRef(groupId);
  const data = { ...a, createdAt: a.createdAt ?? Date.now(), uid: uid() };
  if (b) b.set(ref, data);
  else bg(setDoc(ref, data), 'activity');
}

function rememberRecovery(groupId: string, inviteCode: string, memberId: string) {
  const map = prefs.getRecoveryMap();
  map[groupId] = { c: inviteCode, m: memberId };
  prefs.setRecoveryMap(map);
}

export function newMember(name: string, colorIndex: number, claimedBy: string | null = null): Omit<Member, 'id'> {
  return {
    name: name.trim(), emoji: '', colorIndex: colorIndex % MEMBER_COLORS, defaultShares: 1, claimedBy, active: true, createdAt: Date.now() + colorIndex,
    paymentDetails: claimedBy ? prefs.getPaymentDetails() : [],
  };
}

export function createGroup(input: { name: string; emoji: string; type: GroupType; currency: string; settleCurrency: string; coverColor: string; myName: string; others: string[] }): string {
  const gRef = doc(collection(db, 'groups'));
  const inviteCode = randomId(10);
  const group: Omit<Group, 'id'> = {
    name: input.name.trim(),
    emoji: input.emoji,
    coverColor: input.coverColor,
    type: input.type,
    currency: input.currency,
    settleCurrency: input.settleCurrency,
    simplifyDebts: true,
    createdAt: Date.now(),
    createdBy: uid(),
    archived: false,
    memberUids: [uid()],
    inviteCode,
  };
  const b = writeBatch(db);
  b.set(gRef, group);
  const meRef = doc(collection(db, 'groups', gRef.id, 'members'));
  b.set(meRef, newMember(input.myName, 0, uid()));
  input.others.filter((n) => n.trim()).forEach((n, i) => b.set(doc(collection(db, 'groups', gRef.id, 'members')), newMember(n, i + 1)));
  logActivity(b, gRef.id, { type: 'group_edited', memberId: meRef.id, summary: `${input.myName.trim()} created the group` });
  bg(b.commit(), 'create group');
  rememberRecovery(gRef.id, inviteCode, meRef.id);
  return gRef.id;
}

export function updateGroup(groupId: string, patch: Partial<Omit<Group, 'id' | 'memberUids' | 'inviteCode' | 'createdBy'>>, actor: string | null, summary?: string) {
  const b = writeBatch(db);
  b.update(doc(db, 'groups', groupId), patch);
  if (summary) logActivity(b, groupId, { type: 'group_edited', memberId: actor, summary });
  bg(b.commit(), 'update group');
}

export function addMember(groupId: string, name: string, colorIndex: number, actor: string | null, claim = false): string {
  const ref = doc(collection(db, 'groups', groupId, 'members'));
  const b = writeBatch(db);
  b.set(ref, newMember(name, colorIndex, claim ? uid() : null));
  logActivity(b, groupId, { type: 'member_joined', memberId: actor ?? ref.id, summary: claim ? `${name.trim()} joined the group` : `${name.trim()} was added to the group` });
  bg(b.commit(), 'add member');
  return ref.id;
}

export function updateMember(groupId: string, memberId: string, patch: Partial<Omit<Member, 'id'>>) {
  bg(updateDoc(doc(db, 'groups', groupId, 'members', memberId), patch), 'update member');
}

/** I changed my name: use it wherever I still appear under one of my old ones. */
export function renameMe(groups: Group[], members: Record<string, Member[]>, oldNames: string[], name: string) {
  const old = new Set(oldNames.map((n) => n.trim().toLowerCase()).filter(Boolean));
  for (const g of groups) for (const m of members[g.id] ?? []) if (m.claimedBy === uid() && m.name !== name.trim() && old.has(m.name.toLowerCase())) updateMember(g.id, m.id, { name: name.trim() });
}

/** Mark `memberId` as "me" on this device (and un-claim any other member I had claimed). */
export function claimMember(group: Group, members: Member[], memberId: string, announce = false) {
  const b = writeBatch(db);
  for (const m of members) {
    if (m.claimedBy === uid() && m.id !== memberId) b.update(doc(db, 'groups', group.id, 'members', m.id), { claimedBy: null });
  }
  const target = members.find((x) => x.id === memberId);
  const mine = prefs.getPaymentDetails();
  b.update(doc(db, 'groups', group.id, 'members', memberId), { claimedBy: uid(), ...(mine.length && !target?.paymentDetails?.length ? { paymentDetails: mine } : {}) });
  if (announce) {
    const m = members.find((x) => x.id === memberId);
    if (m) logActivity(b, group.id, { type: 'member_joined', memberId, summary: `${m.name} joined the group` });
  }
  bg(b.commit(), 'claim member');
  rememberRecovery(group.id, group.inviteCode, memberId);
}

/** Join a group with its invite code. Needs a connection. */
export async function joinGroup(groupId: string, code: string): Promise<void> {
  const u = uid();
  if (!u) throw new Error('Not signed in yet');
  const b = writeBatch(db);
  b.set(doc(db, 'joins', `${groupId}_${u}`), { groupId, uid: u, code, at: Date.now() });
  b.update(doc(db, 'groups', groupId), { memberUids: arrayUnion(u) });
  await withTimeout(b.commit(), 15000);
}

/** Drop a connection that may be stuck and open a new one. Nothing waiting to be saved is lost. */
export async function refreshConnection() {
  try {
    await disableNetwork(db);
  } finally {
    await enableNetwork(db);
  }
}

export async function isGroupMember(groupId: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'groups', groupId));
    return snap.exists() && (snap.data().memberUids as string[]).includes(uid());
  } catch {
    return false;
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}

export function newExpenseId(groupId: string) {
  return doc(collection(db, 'groups', groupId, 'expenses')).id;
}

function nameOf(members: Member[], id: string | null | undefined) {
  return members.find((m) => m.id === id)?.name ?? 'Someone';
}

export function describeExpense(e: Pick<Expense, 'kind' | 'description' | 'payers' | 'splits'>, members: Member[]) {
  if (e.kind === 'payment') return `${nameOf(members, e.payers[0]?.memberId)} paid ${nameOf(members, e.splits[0]?.memberId)}`;
  return e.description;
}

/** Fields compared for the edit history */
function snapshotForHistory(e: Expense, members: Member[], groupCurrency: string) {
  return {
    description: e.description,
    amount: formatMoney(e.amount, e.currency),
    groupAmount: formatMoney(e.groupAmount, groupCurrency),
    date: e.date,
    category: e.category,
    paidBy: e.payers.map((p) => `${nameOf(members, p.memberId)} ${formatMoney(p.amount, groupCurrency)}`).join(', '),
    split: e.splits.filter((s) => s.amount).map((s) => `${nameOf(members, s.memberId)} ${formatMoney(s.amount, groupCurrency)}`).join(', '),
    notes: e.notes,
  } as Record<string, string>;
}

const HISTORY_LABELS: Record<string, string> = {
  description: 'Description', amount: 'Amount', groupAmount: 'Amount in group currency', date: 'Date', category: 'Category', paidBy: 'Paid by', split: 'Split', notes: 'Notes',
};

export function saveExpense(params: { group: Group; members: Member[]; expense: Expense; before: Expense | null; actor: string | null; receipt?: string | null }) {
  const { group, members, expense, before, actor } = params;
  const ref = doc(db, 'groups', group.id, 'expenses', expense.id);
  const { id: _id, ...data } = expense;
  void _id;
  const b = writeBatch(db);
  b.set(ref, data);
  if (params.receipt !== undefined) {
    const rRef = doc(db, 'groups', group.id, 'receipts', expense.id);
    if (params.receipt) b.set(rRef, { data: params.receipt, createdAt: Date.now() });
    else if (before?.hasReceipt) b.delete(rRef);
  }
  const who = nameOf(members, actor);
  const amt = formatMoney(expense.groupAmount, group.currency);
  if (!before) {
    if (expense.kind === 'payment') {
      const orig = expense.currency !== group.currency ? `${formatMoney(expense.amount, expense.currency)} (${amt})` : amt;
      logActivity(b, group.id, { type: 'payment', memberId: actor, expenseId: expense.id, summary: `${describeExpense(expense, members)} ${orig}` });
    } else {
      logActivity(b, group.id, { type: 'expense_added', memberId: actor, expenseId: expense.id, summary: `${who} added “${expense.description}” (${amt})` });
    }
  } else {
    const a = snapshotForHistory(before, members, group.currency);
    const z = snapshotForHistory(expense, members, group.currency);
    const changes = Object.keys(z).filter((k) => a[k] !== z[k]).map((k) => `${HISTORY_LABELS[k]}: ${a[k] || '—'} → ${z[k] || '—'}`);
    logActivity(b, group.id, {
      type: 'expense_edited', memberId: actor, expenseId: expense.id,
      summary: `${who} edited “${describeExpense(expense, members)}”`, changes, before: a, after: z,
    });
  }
  bg(b.commit(), 'save expense');
}

export function setExpenseDeleted(group: Group, members: Member[], e: Expense, deleted: boolean, actor: string | null) {
  const b = writeBatch(db);
  b.update(doc(db, 'groups', group.id, 'expenses', e.id), { deleted, updatedAt: Date.now(), updatedBy: actor });
  const who = nameOf(members, actor);
  logActivity(b, group.id, {
    type: deleted ? 'expense_deleted' : 'expense_restored', memberId: actor, expenseId: e.id,
    summary: `${who} ${deleted ? 'deleted' : 'restored'} “${describeExpense(e, members)}” (${formatMoney(e.groupAmount, group.currency)})`,
  });
  bg(b.commit(), deleted ? 'delete expense' : 'restore expense');
}

export function addComment(group: Group, members: Member[], e: Expense, memberId: string | null, text: string) {
  const b = writeBatch(db);
  b.set(doc(collection(db, 'groups', group.id, 'expenses', e.id, 'comments')), { memberId, text: text.trim(), createdAt: Date.now() });
  logActivity(b, group.id, { type: 'comment', memberId, expenseId: e.id, summary: `${nameOf(members, memberId)} commented on “${describeExpense(e, members)}”: ${text.trim().slice(0, 80)}` });
  bg(b.commit(), 'comment');
}

export async function loadReceipt(groupId: string, expenseId: string): Promise<string | null> {
  const snap = await getDoc(doc(db, 'groups', groupId, 'receipts', expenseId));
  return snap.exists() ? (snap.data().data as string) : null;
}

function forgetRecovery(groupId: string) {
  const map = prefs.getRecoveryMap();
  delete map[groupId];
  prefs.setRecoveryMap(map);
}

/** Has everyone else with this group on their phone already deleted it? */
export function onlyMine(group: Group): boolean {
  return group.memberUids.every((u) => u === uid() || group.hiddenBy?.includes(u));
}

/** Delete my own copy. Everyone else keeps theirs; the last one out deletes the data too. */
export async function deleteMyCopy(group: Group) {
  if (onlyMine(group) && navigator.onLine) return deleteGroup(group.id);
  bg(updateDoc(doc(db, 'groups', group.id), { hiddenBy: arrayUnion(uid()) }), 'delete');
  forgetRecovery(group.id);
}

/** I opened the link of something I'd deleted: bring it back. */
export function restoreMyCopy(groupId: string) {
  return withTimeout(updateDoc(doc(db, 'groups', groupId), { hiddenBy: arrayRemove(uid()) }), 15000);
}

/** Delete a group and everything in it, for everyone. Needs a connection. */
export async function deleteGroup(groupId: string) {
  const subs = ['expenses', 'members', 'activity', 'receipts'];
  const refs = [];
  const expSnap = await getDocs(collection(db, 'groups', groupId, 'expenses'));
  for (const e of expSnap.docs) {
    const cs = await getDocs(collection(db, 'groups', groupId, 'expenses', e.id, 'comments'));
    refs.push(...cs.docs.map((d) => d.ref));
  }
  for (const s of subs) {
    const snap = s === 'expenses' ? expSnap : await getDocs(collection(db, 'groups', groupId, s));
    refs.push(...snap.docs.map((d) => d.ref));
  }
  for (let i = 0; i < refs.length; i += 400) {
    const b = writeBatch(db);
    refs.slice(i, i + 400).forEach((r) => b.delete(r));
    await b.commit();
  }
  await deleteDoc(doc(db, 'groups', groupId));
  forgetRecovery(groupId);
}

/**
 * Create due copies of recurring expenses. A transaction plus deterministic copy ids
 * guarantees two phones opening the app at once don't create duplicates.
 */
export async function processRecurring(group: Group, expenses: Expense[], members: Member[], actor: string | null): Promise<number> {
  if (!navigator.onLine) return 0;
  const today = todayISO();
  let created = 0;
  for (const tpl of expenses) {
    if (tpl.deleted || !tpl.recurring || tpl.recurring.nextDate > today) continue;
    const ref = doc(db, 'groups', group.id, 'expenses', tpl.id);
    try {
      created += await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists()) return 0;
        const cur = { id: snap.id, ...(snap.data() as Omit<Expense, 'id'>) };
        if (cur.deleted || !cur.recurring || cur.recurring.nextDate > today) return 0;
        const anchor = parseISO(cur.date).getDate();
        const { dates, next } = dueOccurrences(cur.recurring.nextDate, cur.recurring.freq, today, anchor);
        const copyRefs = dates.map((d) => doc(db, 'groups', group.id, 'expenses', `${cur.id}_r${d}`));
        const existing = await Promise.all(copyRefs.map((r) => tx.get(r)));
        let n = 0;
        dates.forEach((d, i) => {
          if (existing[i].exists()) return;
          const { id: _omit, ...base } = cur;
          void _omit;
          tx.set(copyRefs[i], {
            ...base, date: d, recurring: null, recurringSourceId: cur.id, hasReceipt: false,
            createdAt: Date.now(), createdBy: actor ?? cur.createdBy, updatedAt: null, updatedBy: null, deleted: false,
          });
          tx.set(activityRef(group.id), {
            type: 'expense_added', memberId: actor, expenseId: copyRefs[i].id, uid: uid(), createdAt: Date.now(),
            summary: `Repeating expense “${cur.description}” added for ${d} (${formatMoney(cur.groupAmount, group.currency)})`,
          });
          n++;
        });
        tx.update(ref, { 'recurring.nextDate': next });
        return n;
      });
    } catch (e) {
      console.warn('recurring', e);
    }
  }
  void members;
  return created;
}

/** Re-claim a member on this device after joining (used by recovery codes). */
export async function restoreMembership(groupId: string, inviteCode: string, memberId: string) {
  const member = await isGroupMember(groupId);
  if (!member) await joinGroup(groupId, inviteCode);
  else await restoreMyCopy(groupId);
  await withTimeout(updateDoc(doc(db, 'groups', groupId, 'members', memberId), { claimedBy: uid() }), 15000);
  rememberRecovery(groupId, inviteCode, memberId);
}

/** Save my payment details on this device and on every member I am in all my groups. */
export function saveMyPaymentDetails(details: PaymentDetail[], mine: { groupId: string; memberId: string }[]) {
  const clean = details.filter((d) => d.value.trim()).map((d) => ({ ...d, method: d.method.trim() || 'Other', value: d.value.trim(), currency: d.currency || '', accountName: d.accountName?.trim() ?? '', preferred: Boolean(d.preferred) }));
  prefs.setPaymentDetails(clean);
  if (mine.length === 0) return;
  const b = writeBatch(db);
  for (const m of mine) b.update(doc(db, 'groups', m.groupId, 'members', m.memberId), { paymentDetails: clean });
  bg(b.commit(), 'payment details');
}

/** Save the items I ticked on an itemised bill (only my ticks change, so people can tick at the same time). */
export function saveMyClaims(group: Group, members: Member[], e: Expense, me: string, claims: Record<string, number | null>, markDone: boolean, log = true) {
  const patch: Record<string, unknown> = { updatedAt: Date.now(), updatedBy: me };
  for (const [itemId, v] of Object.entries(claims)) patch[`itemised.items.${itemId}.claims.${me}`] = v && v > 0 ? v : deleteField();
  if (markDone && e.itemised?.request) patch[`itemised.done.${me}`] = e.itemised.request.id;
  // on a "Split a bill", whoever ticks something joins the bill (for "split unclaimed between everyone")
  if (group.kind === 'bill' && !e.itemised?.people.includes(me)) patch['itemised.people'] = arrayUnion(me);
  const b = writeBatch(db);
  b.update(doc(db, 'groups', group.id, 'expenses', e.id), patch);
  if (log) logActivity(b, group.id, { type: 'expense_edited', memberId: me, expenseId: e.id, summary: `${nameOf(members, me)} ticked what they had on “${e.description}”` });
  bg(b.commit(), 'save claims');
}

/** Ask people to tick their items. A new request replaces the last one, so each person gets one prompt per bill. */
export function sendClaimRequest(group: Group, members: Member[], e: Expense, to: string[], actor: string | null) {
  const b = writeBatch(db);
  b.update(doc(db, 'groups', group.id, 'expenses', e.id), { 'itemised.request': { id: randomId(10), to, by: actor, at: Date.now() } });
  const names = to.map((id) => nameOf(members, id)).join(', ');
  logActivity(b, group.id, { type: 'expense_edited', memberId: actor, expenseId: e.id, summary: `${nameOf(members, actor)} asked ${names} to tick what they had on “${e.description}”` });
  bg(b.commit(), 'claim request');
}

/* ---------- Split a bill ---------- */

/** A standalone bill is a small group of its own, kept out of the groups list. */
export function createQuickBill(myName: string, currency: string): string {
  const gRef = doc(collection(db, 'groups'));
  const inviteCode = randomId(10);
  const group: Omit<Group, 'id'> = {
    name: 'Bill', emoji: '🧾', coverColor: '#4F7D59', type: 'other', kind: 'bill', currency, settleCurrency: currency, simplifyDebts: true,
    createdAt: Date.now(), createdBy: uid(), archived: false, memberUids: [uid()], inviteCode,
  };
  const b = writeBatch(db);
  b.set(gRef, group);
  const meRef = doc(collection(db, 'groups', gRef.id, 'members'));
  b.set(meRef, newMember(myName || 'Me', 0, uid()));
  logActivity(b, gRef.id, { type: 'group_edited', memberId: meRef.id, summary: `${(myName || 'Someone').trim()} started splitting a bill` });
  bg(b.commit(), 'start bill');
  rememberRecovery(gRef.id, inviteCode, meRef.id);
  return gRef.id;
}

/** "This looks wrong" on an item, for the payer to fix. */
export function flagItem(group: Group, members: Member[], e: Expense, itemId: string, me: string, on: boolean) {
  const b = writeBatch(db);
  b.update(doc(db, 'groups', group.id, 'expenses', e.id), { [`itemised.flags.${itemId}.${me}`]: on ? Date.now() : deleteField() });
  if (on) {
    const item = e.itemised?.items[itemId];
    logActivity(b, group.id, { type: 'expense_edited', memberId: me, expenseId: e.id, summary: `${nameOf(members, me)} says “${item?.name ?? 'an item'}” looks wrong on “${e.description}”` });
  }
  bg(b.commit(), 'flag item');
}

/** The payer reminds everyone that items are still unclaimed; they then stand out for everyone. */
export function nudgeBill(group: Group, members: Member[], e: Expense, me: string) {
  const b = writeBatch(db);
  b.update(doc(db, 'groups', group.id, 'expenses', e.id), { 'itemised.nudgedAt': Date.now() });
  logActivity(b, group.id, { type: 'expense_edited', memberId: me, expenseId: e.id, summary: `${nameOf(members, me)} sent a nudge about unclaimed items on “${e.description}”` });
  bg(b.commit(), 'nudge');
}

/** "I've paid": a payment from → to, counted straight away (it can be undone). */
export function recordBillPayment(group: Group, members: Member[], from: string, to: string, amount: number, actor: string | null): Expense {
  const now = Date.now();
  const e: Expense = {
    id: newExpenseId(group.id), kind: 'payment', description: 'Payment', category: 'payment', date: todayISO(), notes: '',
    amount, currency: group.currency, fxRate: 1, groupAmount: amount,
    payers: [{ memberId: from, amount, origAmount: amount }],
    splitType: 'exact', splits: [{ memberId: to, value: amount, amount, origAmount: amount }],
    hasReceipt: false, recurring: null, createdBy: actor ?? '', createdAt: now, updatedBy: null, updatedAt: null, deleted: false,
    // the person who gets the money confirms it; if they record it themselves, that's the confirmation
    confirmed: actor === to,
  };
  saveExpense({ group, members, expense: e, before: null, actor });
  return e;
}

/** The payer checked and got the money. */
export function confirmPayments(group: Group, members: Member[], payments: Expense[], me: string) {
  const b = writeBatch(db);
  for (const p of payments) {
    b.update(doc(db, 'groups', group.id, 'expenses', p.id), { confirmed: true, updatedAt: Date.now(), updatedBy: me });
    logActivity(b, group.id, { type: 'payment', memberId: me, expenseId: p.id, summary: `${nameOf(members, me)} confirmed ${nameOf(members, p.payers[0]?.memberId)}'s payment of ${formatMoney(p.groupAmount, group.currency)}` });
  }
  bg(b.commit(), 'confirm payment');
}

/** Anyone can turn one item into separate lines. The bill's total and everyone's share stay the same. */
export function splitIntoLines(group: Group, members: Member[], e: Expense, itemId: string, n: number, me: string): BillItem[] {
  const lines = splitItem(e.itemised!, itemId, n);
  const b = writeBatch(db);
  b.update(doc(db, 'groups', group.id, 'expenses', e.id), { ...Object.fromEntries(lines.map((l) => [`itemised.items.${l.id}`, l])), updatedAt: Date.now(), updatedBy: me });
  logActivity(b, group.id, { type: 'expense_edited', memberId: me, expenseId: e.id, summary: `${nameOf(members, me)} split “${lines[0].name}” into ${n} lines on “${e.description}”` });
  bg(b.commit(), 'split item');
  return lines;
}

/** Someone says who had an item. Only what changed is written, so other people's ticks survive. */
export function assignItem(group: Group, members: Member[], e: Expense, was: BillItem, mode: ItemMode, claims: Record<string, number>, me: string) {
  const path = `itemised.items.${was.id}`;
  const patch: Record<string, unknown> = { updatedAt: Date.now(), updatedBy: me };
  if (mode !== was.mode) {
    patch[`${path}.mode`] = mode;
    patch[`${path}.claims`] = claims;
  } else {
    for (const id of new Set([...Object.keys(was.claims ?? {}), ...Object.keys(claims)])) {
      if ((was.claims?.[id] ?? 0) !== (claims[id] ?? 0)) patch[`${path}.claims.${id}`] = claims[id] ? claims[id] : deleteField();
    }
  }
  const joining = Object.keys(claims).filter((id) => !e.itemised!.people.includes(id));
  if (joining.length) patch['itemised.people'] = arrayUnion(...joining);
  const b = writeBatch(db);
  b.update(doc(db, 'groups', group.id, 'expenses', e.id), patch);
  const who = Object.keys(claims).map((id) => nameOf(members, id)).join(', ');
  logActivity(b, group.id, { type: 'expense_edited', memberId: me, expenseId: e.id, summary: `${nameOf(members, me)} put “${was.name}” down for ${who || 'nobody'} on “${e.description}”` });
  bg(b.commit(), 'assign item');
}

/**
 * The amounts were typed in the wrong currency (e.g. NZ dollars entered while the group was in S$):
 * relabel the group and every expense to `currency` without converting any amount.
 * Only for groups where every expense is in the group currency.
 */
export async function relabelGroupCurrency(group: Group, expenses: Expense[], currency: string, actor: string | null, actorName: string) {
  const old = group.currency;
  const b = writeBatch(db);
  b.update(doc(db, 'groups', group.id), { currency, settleCurrency: !group.settleCurrency || group.settleCurrency === old ? currency : group.settleCurrency });
  for (const e of expenses) if (e.currency === old) b.update(doc(db, 'groups', group.id, 'expenses', e.id), { currency });
  logActivity(b, group.id, { type: 'group_edited', memberId: actor, summary: `${actorName} changed the group's amounts from ${old} to ${currency} (same numbers, new currency)` });
  await b.commit();
}
