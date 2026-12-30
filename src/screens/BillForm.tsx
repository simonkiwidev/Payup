import { Calendar, Check, ChevronRight, Pencil, Plus, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Dropdown } from '../components/Dropdown';
import { CurrencyPicker } from '../components/pickers';
import { NameDialog } from '../components/NamePrompt';
import { SplitLines } from '../components/SplitLines';
import { ReceiptScanner, type ScanResult } from '../components/ReceiptScanner';
import { useToast } from '../components/toast';
import { Avatar, Button, Header, Modal, Screen, SkeletonList, Toggle, cx, inputCls } from '../components/ui';
import { addMember, newExpenseId, saveExpense, updateGroup } from '../data/api';
import { clearBillDraft } from './SplitStart';
import { useGroupData, useStore } from '../data/store';
import { suggestCategory } from '../lib/categories';
import { allCurrencies } from '../lib/currencies';
import { todayISO } from '../lib/dates';
import { getRate } from '../lib/fx';
import { randomId } from '../lib/id';
import { claimsFor, computeItemised, ITEM_MODES, itemList, normaliseItemised, percentTotal, setPercent, splitItem, toggleClaim } from '../lib/itemised';
import { convertMinor, currencySymbol, formatMoney, formatRate, parseMoney, toDecimalString } from '../lib/money';
import { compressImage } from '../lib/receipt';
import { reliableItems, splitQuantities } from '../lib/receiptParse';
import type { BillItem, Expense, ItemMode, Itemised, Member } from '../lib/types';
import NotFound from './NotFound';

interface Row {
  id: string;
  name: string;
  amount: string;
  mode: ItemMode;
  /** memberId → '1' (equal), share count, or a money string (exact) */
  claims: Record<string, string>;
}

const modeOptions = ITEM_MODES.map((m) => ({ value: m.id, label: m.label, hint: m.hint, info: m.info }));

export default function BillForm() {
  const { groupId, expenseId } = useParams();
  const { group, members, allExpenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  const existing = expenseId ? (allExpenses.find((e) => e.id === expenseId) ?? null) : null;
  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  if (!loaded) return <Screen><Header back /><SkeletonList /></Screen>;
  if (expenseId && !existing?.itemised) return <NotFound title="Bill not found" />;
  return <Form key={expenseId ?? 'new'} groupId={group.id} existing={existing} members={members} me={me} />;
}

function Form({ groupId, existing, members, me }: { groupId: string; existing: Expense | null; members: Member[]; me: string | null }) {
  const nav = useNavigate();
  const toast = useToast();
  const { group } = useGroupData(groupId);
  const g = group!;
  const store = useStore();
  /** a standalone "Split a bill": the payer is me, the bill's currency is the group's, and people join by link */
  const quick = g.kind === 'bill';
  const [newName, setNewName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [toGroup, setToGroup] = useState(false);
  const otherGroups = store.groups.filter((x) => x.kind !== 'bill' && !x.archived);
  const active = members.filter((m) => m.active || existing?.itemised?.people.includes(m.id));
  const it = existing?.itemised;

  const [description, setDescription] = useState(existing?.description ?? '');
  const [currency, setCurrency] = useState(existing?.currency ?? g.currency);
  const [rateStr, setRateStr] = useState(existing && existing.currency !== g.currency ? String(existing.fxRate) : '');
  const [rateLoading, setRateLoading] = useState(false);
  const gc = quick ? currency : g.currency;
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [payer, setPayer] = useState(existing?.payers[0]?.memberId ?? me ?? active[0]?.id ?? '');
  const [people, setPeople] = useState<string[]>(it?.people ?? active.map((m) => m.id));
  const activeIds = active.map((m) => m.id).join(',');
  useEffect(() => {
    if (quick) setPeople((p) => [...new Set([...p, ...activeIds.split(',').filter(Boolean)])]);
  }, [quick, activeIds]);
  const [unclaimed, setUnclaimed] = useState<Itemised['unclaimed']>(it?.unclaimed ?? 'payer');
  const [ask, setAsk] = useState(!existing);
  const [rows, setRows] = useState<Row[]>(() =>
    it
      ? itemList(it).map((i) => ({
          id: i.id,
          name: i.name,
          amount: toDecimalString(i.amount, existing!.currency),
          mode: i.mode,
          claims: Object.fromEntries(Object.entries(i.claims ?? {}).map(([m, v]) => [m, i.mode === 'exact' ? toDecimalString(v, existing!.currency) : String(v)])),
        }))
      : [],
  );
  const [receiptTotal, setReceiptTotal] = useState<number | null>(null);
  const [receipt, setReceipt] = useState<string | null | undefined>(undefined);
  const [pickCur, setPickCur] = useState(false);
  const [scanNote, setScanNote] = useState<string | null>(null);

  // exchange rate (same behaviour as a normal expense)
  const initialCurrency = useRef(existing?.currency);
  useEffect(() => {
    if (currency === gc) return;
    if (existing && currency === initialCurrency.current) return;
    let alive = true;
    setRateLoading(true);
    getRate(currency, gc).then((r) => {
      if (!alive) return;
      setRateLoading(false);
      setRateStr(r ? formatRate(r.rate) : '');
    });
    return () => {
      alive = false;
    };
  }, [currency, gc, existing]);

  const modePicker = (r: (typeof rows)[number], idx: number) => (
    <Dropdown compact label={`How item ${idx + 1} is split: ${ITEM_MODES.find((m) => m.id === r.mode)!.label}. Change`} value={r.mode} options={modeOptions} onChange={(v) => update(r.id, { mode: v as ItemMode, claims: claimsFor(v as ItemMode, Object.keys(r.claims)), amount: v === 'bill' ? r.amount : r.amount.replace(/^-/, '') })} />
  );
  const nameOf = (id: string) => (id === me ? 'You' : (members.find((m) => m.id === id)?.name ?? '?'));
  const update = (id: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const addRow = (r?: Partial<Row>) => setRows((rs) => [...rs, { id: randomId(8), name: '', amount: '', mode: 'equal', claims: {}, ...r }]);

  // turn the rows into the stored shape (amounts in minor units)
  const itemised: Itemised = useMemo(() => {
    const items: Record<string, BillItem> = {};
    rows.forEach((r, order) => {
      const amount = parseMoney(r.amount.replace(/^-/, ''), currency) ?? 0;
      const claims: Record<string, number> = {};
      for (const [m, v] of Object.entries(r.claims)) {
        if (!people.includes(m)) continue;
        const n = r.mode === 'exact' ? (parseMoney(v || '0', currency) ?? 0) : Number((v || '0').replace(',', '.'));
        if (n > 0) claims[m] = n;
      }
      items[r.id] = { id: r.id, name: r.name.trim() || 'Item', amount: r.amount.trim().startsWith('-') && r.mode === 'bill' ? -amount : amount, mode: r.mode, order, claims };
    });
    return { items, unclaimed, people, request: it?.request ?? null, done: it?.done ?? {} };
  }, [rows, currency, unclaimed, people, it]);

  const splitRow = (r: Row, n: number) => {
    const lines = splitItem(itemised, r.id, n).map((l) => ({
      ...r,
      id: l.id,
      amount: toDecimalString(l.amount, currency),
      claims: r.mode === 'exact' ? Object.fromEntries(Object.entries(l.claims).map(([m, v]) => [m, toDecimalString(v, currency)])) : { ...r.claims },
    }));
    // reading the receipt again replaces all of them
    if (scanned.current.includes(r.id)) scanned.current.push(...lines.slice(1).map((l) => l.id));
    setRows((rs) => rs.flatMap((x) => (x.id === r.id ? lines : [x])));
  };

  const total = itemList(itemised).reduce((a, i) => a + i.amount, 0);
  const result = useMemo(() => computeItemised(itemised, [{ memberId: payer, amount: Math.max(1, total) }]), [itemised, payer, total]);
  const rate = currency === gc ? 1 : Number(rateStr.replace(',', '.'));
  const rateOk = currency === gc || (Number.isFinite(rate) && rate > 0);

  const errors: string[] = [];
  if (!description.trim()) errors.push('Add a description');
  if (rows.length === 0) errors.push('Add at least one item');
  if (rows.some((r) => !(parseMoney(r.amount.replace(/^-/, ''), currency) ?? 0))) errors.push('Every item needs an amount');
  if (rows.some((r) => r.mode === 'percent' && percentTotal(r.claims) > 100.1)) errors.push('Percentages can\'t add up to more than 100');
  if (total <= 0) errors.push('The bill must come to more than zero');
  if (!payer) errors.push('Choose who paid');
  if (people.length === 0) errors.push('Pick who was on the bill');
  if (!rateOk) errors.push('Enter the exchange rate');

  // lines from the last scan, so reading the same receipt again replaces them
  const scanned = useRef<string[]>([]);
  const filled = useRef<{ ownCurrency: string; currency?: string; description?: string }>({ ownCurrency: currency });
  const onScan = async ({ guess, text, file, items }: ScanResult) => {
    const found = splitQuantities(items ?? reliableItems(text));
    // if the items were unreadable, the rest of that reading is junk too
    const ok = found.length > 0;
    // a second reading replaces what the first one filled in, but not what was typed
    const was = filled.current;
    const own = was.currency === currency ? was.ownCurrency : currency;
    const cur = ok && guess.currency && allCurrencies().includes(guess.currency) ? guess.currency : own;
    if (cur !== currency) setCurrency(cur);
    if (ok && guess.date) setDate(guess.date);
    const name = ok && guess.merchant && (!description.trim() || description === was.description) ? guess.merchant : description;
    if (name !== description) setDescription(name);
    filled.current = { ownCurrency: own, currency: cur === own ? undefined : cur, description: name === description ? was.description : name };
    const toAdd = found.map((f) => ({ id: randomId(8), name: f.name, amount: f.amount, mode: f.mode as ItemMode, claims: {} }));
    const old = new Set(scanned.current);
    scanned.current = toAdd.map((r) => r.id);
    setRows((rs) => [...rs.filter((r) => !old.has(r.id) && (r.name.trim() || r.amount.trim())), ...toAdd]);
    const tot = guess.total ? parseMoney(guess.total, cur) : null;
    setReceiptTotal(found.length ? tot : null);
    setScanNote(found.length ? `Read ${found.length} line${found.length === 1 ? '' : 's'} from the receipt. Check names and amounts, then tick who had what (or leave it for them).` : "Couldn't read the items on this one. Take the photo straight on, with the receipt flat and filling the screen, or type them in below.");
    if (file) {
      try {
        setReceipt(await compressImage(file));
      } catch {
        /* no attachment */
      }
    }
  };

  const save = () => {
    if (errors.length) return;
    const now = Date.now();
    const fxRate = currency === gc ? 1 : rate;
    const groupAmount = convertMinor(total, currency, gc, fxRate);
    const keepRequest = existing?.itemised?.request ?? null;
    const to = people.filter((p) => p !== me);
    const request = !quick && ask && to.length ? { id: randomId(10), to, by: me, at: now } : keepRequest;
    const base: Expense = {
      id: existing?.id ?? newExpenseId(g.id),
      kind: 'expense',
      description: description.trim(),
      category: existing?.category ?? suggestCategory(description) ?? 'food',
      date,
      notes: existing?.notes ?? '',
      amount: total,
      currency,
      fxRate,
      groupAmount,
      payers: [{ memberId: payer, amount: groupAmount, origAmount: total }],
      splitType: 'itemised',
      splits: [],
      itemised: { ...itemised, request },
      hasReceipt: receipt === undefined ? Boolean(existing?.hasReceipt) : Boolean(receipt),
      recurring: null,
      createdBy: existing?.createdBy ?? me ?? 'unknown',
      createdAt: existing?.createdAt ?? now,
      updatedBy: existing ? me : null,
      updatedAt: existing ? now : null,
      deleted: false,
    };
    const exp = normaliseItemised(base);
    if (quick) {
      if (g.name !== description.trim() || g.currency !== currency) updateGroup(g.id, { name: description.trim(), currency, settleCurrency: currency }, me);
      clearBillDraft(g.id);
      saveExpense({ group: { ...g, name: description.trim(), currency }, members, expense: exp, before: existing, actor: me, receipt });
      if (existing) toast('Bill updated');
      nav(existing ? `/b/${g.id}` : `/b/${g.id}?share=1`, { replace: true });
      return;
    }
    saveExpense({ group: g, members, expense: exp, before: existing, actor: me, receipt });
    toast(existing ? 'Bill updated' : request && request !== keepRequest ? `Saved. Asked ${to.map(nameOf).join(', ')} to tick what they had` : 'Saved');
    nav(`/g/${g.id}/e/${exp.id}`, { replace: true });
  };

  const sym = currencySymbol(currency).trim();
  const diff = receiptTotal !== null ? total - receiptTotal : 0;

  return (
    <Screen className="anim-sheet">
      <Header
        back
        title={existing ? (quick ? 'Edit bill' : 'Edit itemised bill') : quick ? 'Split a bill' : 'Itemised bill'}
        actions={
          <Button onClick={save} disabled={errors.length > 0} className="!min-h-10 !px-4">
            <Check size={18} aria-hidden /> Save
          </Button>
        }
      />
      <div className="space-y-4 px-4 pb-10">
        {quick ? (
          <p className="text-[14px] text-ink2">Scan or type the receipt, then send everyone one link. They tick what they had and see how to pay you. Nobody needs the app or an account.</p>
        ) : (
          <p className="text-[14px] text-ink2">Add each line from the receipt. Tick who had what if you know, or leave items for people to tick themselves. You can save it unfinished.</p>
        )}
        {quick && !existing && otherGroups.length > 0 && (
          <button type="button" onClick={() => setToGroup(true)} className="flex min-h-11 w-full items-center gap-2 rounded-2xl border border-line px-3 text-left text-[14px] font-semibold">
            <Users size={18} aria-hidden /> <span className="flex-1">Everyone's in one of your groups? Add it there instead</span> <ChevronRight size={18} aria-hidden />
          </button>
        )}

        <div className="card space-y-3 p-4">
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-ink2">Description</span>
            <input className={inputCls} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="e.g. Dinner at Jumbo" maxLength={80} aria-label="Description" />
          </label>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => setPickCur(true)} className="min-h-11 rounded-full bg-surface2 px-4 font-semibold" aria-label={`Currency ${currency}. Change`}>
              {currency}
            </button>
            <label className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface2 px-4">
              <Calendar size={18} aria-hidden />
              <span className="sr-only">Date</span>
              <input type="date" value={date} max="2100-12-31" onChange={(e) => e.target.value && setDate(e.target.value)} className="bg-transparent font-semibold outline-none" />
            </label>
          </div>
          {currency !== gc && (
            <label className="flex flex-wrap items-center gap-2 text-[15px]">
              1 {currency} =
              <input className={cx(inputCls, '!w-32 !py-2')} inputMode="decimal" aria-label="Exchange rate" value={rateLoading ? '' : rateStr} placeholder={rateLoading ? 'Loading…' : 'rate'} onChange={(e) => setRateStr(e.target.value)} />
              {gc}
            </label>
          )}
          {quick ? (
            <div>
              <p className="mb-2 text-[13px] font-semibold text-ink2">Who's splitting (optional)</p>
              <div className="flex flex-wrap gap-2">
                {active.map((m) =>
                  m.id === me ? (
                    <button key={m.id} type="button" onClick={() => setRenaming(true)} aria-label={`${m.name} (you, paid). Change your name`} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface2 py-1 pr-3 pl-1 text-[14px] font-semibold">
                      <Avatar member={m} size={30} />
                      {m.name} (you, paid) <Pencil size={14} aria-hidden />
                    </button>
                  ) : (
                    <span key={m.id} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface2 py-1 pr-3 pl-1 text-[14px] font-semibold">
                      <Avatar member={m} size={30} />
                      {m.name}
                    </span>
                  ),
                )}
              </div>
              <form
                className="mt-2 flex gap-2"
                onSubmit={(ev) => {
                  ev.preventDefault();
                  if (!newName.trim()) return;
                  addMember(g.id, newName, members.length, me);
                  setNewName('');
                }}
              >
                <input className={inputCls} value={newName} onChange={(ev) => setNewName(ev.target.value)} placeholder="Add a name" aria-label="Add a name" maxLength={40} />
                <Button type="submit" variant="secondary" disabled={!newName.trim()}>
                  <UserPlus size={18} aria-hidden /> Add
                </Button>
              </form>
              <p className="mt-1 text-[13px] text-ink2">People you add can tap their name when they open the link. Anyone else can type theirs.</p>
            </div>
          ) : (
          <>
          <label className="block">
            <span className="mb-1 block text-[13px] font-semibold text-ink2">Paid by</span>
            <select className={inputCls} value={payer} onChange={(e) => setPayer(e.target.value)} aria-label="Paid by">
              {active.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id === me ? `${m.name} (you)` : m.name}
                </option>
              ))}
            </select>
          </label>
          <div>
            <p className="mb-2 text-[13px] font-semibold text-ink2">Who was on the bill</p>
            <div className="flex flex-wrap gap-2">
              {active.map((m) => {
                const on = people.includes(m.id);
                return (
                  <button key={m.id} type="button" aria-pressed={on} onClick={() => setPeople((p) => (on ? p.filter((x) => x !== m.id) : [...p, m.id]))} className={cx('inline-flex min-h-11 items-center gap-2 rounded-full py-1 pr-3 pl-1 text-[14px] font-semibold', on ? 'bg-sel text-ink ring-2 ring-primary' : 'bg-surface2 text-ink2 line-through decoration-2')}>
                    <Avatar member={m} size={30} />
                    {m.id === me ? `${m.name} (you)` : m.name}
                    {on ? <Check size={16} aria-hidden /> : <X size={16} aria-hidden />}
                  </button>
                );
              })}
            </div>
          </div>
          </>
          )}
        </div>

        {!existing && <ReceiptScanner currencyHints={[currency, g.currency, g.settleCurrency ?? '']} onResult={(r) => void onScan(r)} onError={(m) => toast(m, undefined, 'error')} />}
        {renaming && <NameDialog old={members.find((m) => m.id === me)?.name ?? ''} onClose={() => setRenaming(false)} />}
        {scanNote && <p role="status" className="rounded-2xl border border-line p-3 text-[14px]">{scanNote}</p>}

        <h2 className="pt-2 text-[18px] font-bold">Items</h2>
        <ul className="space-y-3">
          {rows.map((r, idx) => {
            const per = result.perItem[r.id];
            return (
              <li key={r.id} className="card space-y-3 p-4">
                <input className={cx(inputCls, 'text-[17px] font-semibold')} aria-label={`Item ${idx + 1} name`} placeholder="Item" value={r.name} maxLength={60} onChange={(e) => update(r.id, { name: e.target.value })} />
                <div className="flex items-center gap-2">
                  <div className="flex min-w-0 flex-1 items-center rounded-2xl border border-line bg-surface px-3 focus-within:border-primary">
                    <span className="text-ink2" aria-hidden>{sym}</span>
                    <input className="min-w-0 flex-1 bg-transparent py-3 pl-1 text-right font-semibold outline-none tabular" inputMode="decimal" aria-label={`Item ${idx + 1} amount`} placeholder="0.00" value={r.amount} onChange={(e) => update(r.id, { amount: e.target.value.replace(/[^\d.,-]/g, '') })} />
                  </div>
                  <button type="button" onClick={() => setRows((rs) => rs.filter((x) => x.id !== r.id))} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full" aria-label={`Remove item ${idx + 1}`}>
                    <Trash2 size={18} aria-hidden />
                  </button>
                </div>
                {r.mode === 'bill' ? (
                  // everyone's on it automatically, including people who join later
                  <div className="flex flex-wrap items-center gap-2">
                    {people.map((pid) => (
                      <span key={pid} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-sel py-1 pr-3 pl-1 text-[14px] font-semibold text-ink ring-2 ring-primary">
                        <Avatar member={members.find((x) => x.id === pid)} size={28} />
                        {pid === me ? 'Mine' : nameOf(pid)}
                        {per?.shares[pid] ? <span className="font-normal tabular">{formatMoney(per.shares[pid], currency)}</span> : <Check size={14} aria-hidden />}
                      </span>
                    ))}
                    <div className="ml-auto">{modePicker(r, idx)}</div>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    {people.map((pid) => {
                      const on = pid in r.claims;
                      const m = members.find((x) => x.id === pid);
                      return (
                        <span key={pid} className={cx('inline-flex min-h-11 items-center gap-1 rounded-full pr-1 text-[14px] font-semibold', on ? 'bg-sel text-ink ring-2 ring-primary' : 'bg-surface2 text-ink2')}>
                          <button
                            type="button"
                            aria-pressed={on}
                            aria-label={`${pid === me ? 'Mine: you' : nameOf(pid)} had ${r.name || `item ${idx + 1}`}`}
                            onClick={() => {
                              update(r.id, { claims: toggleClaim(r.mode, r.claims, pid) });
                            }}
                            className="inline-flex min-h-11 items-center gap-2 py-1 pr-2 pl-1"
                          >
                            <Avatar member={m} size={28} />
                            {pid === me ? 'Mine' : nameOf(pid)}
                            {on && <Check size={14} aria-hidden />}
                          </button>
                          {on && r.mode !== 'equal' && (
                            <input
                              className="w-16 rounded-full bg-surface px-2 py-1 text-center text-ink tabular outline-none ring-1 ring-line"
                              inputMode="decimal"
                              aria-label={`${nameOf(pid)} ${r.mode === 'shares' ? 'shares' : r.mode === 'percent' ? 'percent' : 'amount'}`}
                              placeholder={r.mode === 'shares' ? '1' : r.mode === 'percent' ? '0' : '0.00'}
                              value={r.claims[pid]}
                              onChange={(e) => {
                                const v = e.target.value.replace(/[^\d.,]/g, '');
                                update(r.id, { claims: r.mode === 'percent' ? setPercent(r.claims, pid, v) : { ...r.claims, [pid]: v } });
                              }}
                            />
                          )}
                          {on && r.mode === 'percent' && <span className="pr-2" aria-hidden>%</span>}
                        </span>
                      );
                    })}
                    <div className="ml-auto">{modePicker(r, idx)}</div>
                  </div>
                )}
                {r.mode !== 'bill' && <SplitLines name={r.name.trim() || `item ${idx + 1}`} amount={itemised.items[r.id]?.amount ?? 0} currency={currency} onSplit={(n) => splitRow(r, n)} className="text-primary-text" />}
                {per && per.unclaimed !== 0 && r.mode !== 'bill' && <p className="text-[13px] font-semibold text-ink2">Not claimed yet: {formatMoney(per.unclaimed, currency)}</p>}
              </li>
            );
          })}
        </ul>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => addRow()}>
            <Plus size={18} aria-hidden /> Add item
          </Button>
          <Button variant="secondary" onClick={() => addRow({ name: 'Service charge', mode: 'bill' })}>
            <Plus size={18} aria-hidden /> Tax or service
          </Button>
        </div>

        <div className="card space-y-3 p-4">
          <p className="flex items-baseline justify-between text-[17px] font-bold">
            <span>Bill total</span>
            <span className="tabular">{formatMoney(total, currency)}</span>
          </p>
          {receiptTotal !== null && diff !== 0 && (
            <p role="alert" className="text-[14px] font-semibold text-owe">
              The receipt says {formatMoney(receiptTotal, currency)}, which is {formatMoney(Math.abs(diff), currency)} {diff > 0 ? 'less' : 'more'} than the items. Check for a missing or misread line.
            </p>
          )}
          <ul className="space-y-1 text-[15px]">
            {people
              .filter((p) => result.totals[p])
              .map((p) => (
                <li key={p} className="flex justify-between">
                  <span>{nameOf(p)}</span>
                  <span className="tabular font-semibold">{formatMoney(result.totals[p], currency)}</span>
                </li>
              ))}
          </ul>
          {result.unclaimed !== 0 && (
            <div className="rounded-2xl bg-surface2 p-3">
              <p className="mb-2 text-[14px] font-semibold">
                Not claimed yet: {formatMoney(result.unclaimed, currency)} (plus its share of tax and service). Until someone ticks it:
              </p>
              <div role="radiogroup" aria-label="Who pays for unclaimed items" className="flex flex-wrap gap-2">
                {(
                  [
                    ['payer', `${payer === me ? 'I' : nameOf(payer)} will pay`],
                    ['everyone', 'Split between everyone'],
                  ] as const
                ).map(([v, label]) => (
                  <button key={v} type="button" role="radio" aria-checked={unclaimed === v} onClick={() => setUnclaimed(v)} className={cx('inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-[14px] font-semibold', unclaimed === v ? 'bg-primary text-white' : 'bg-surface ring-1 ring-line')}>
                    {unclaimed === v && <Check size={16} aria-hidden />} {label}
                  </button>
                ))}
              </div>
            </div>
          )}
          {!existing && !quick && <Toggle checked={ask} onChange={setAsk} label="Ask everyone to tick what they had" description="They'll see a pop-up next time they open PayUp." />}
        </div>
        {errors.length > 0 && rows.length > 0 && <p className="text-[14px] text-ink2">To save: {errors.join(' · ')}</p>}
      </div>
      <Modal open={toGroup} onClose={() => setToGroup(false)} title="Add to a group">
        <ul className="space-y-2">
          {otherGroups.map((x) => (
            <li key={x.id}>
              <button type="button" onClick={() => nav(`/g/${x.id}/bill`, { replace: true })} className="flex min-h-14 w-full items-center gap-3 rounded-2xl bg-surface2 px-4 text-left font-semibold">
                <span aria-hidden className="text-[22px]">{x.emoji}</span> <span className="flex-1">{x.name}</span> <ChevronRight size={18} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      </Modal>
      <CurrencyPicker open={pickCur} value={currency} onClose={() => setPickCur(false)} onPick={(c) => setCurrency(c)} />
    </Screen>
  );
}
