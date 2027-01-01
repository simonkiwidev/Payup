import { Calendar, Camera, Check, ChevronDown, ChevronRight, ListChecks, Image as ImageIcon, Loader2, Repeat, StickyNote, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams } from 'react-router-dom';
import { CategoryPicker, CurrencyPicker } from '../components/pickers';
import { useToast } from '../components/toast';
import { CurrencyButton } from '../components/CurrencyButton';
import { ReceiptScanner, type ScanResult } from '../components/ReceiptScanner';
import { Avatar, Button, CategoryIcon, Header, Modal, Screen, SkeletonList, cx, inputCls } from '../components/ui';
import { loadReceipt, newExpenseId, saveExpense, setExpenseDeleted } from '../data/api';
import { useGroupData } from '../data/store';
import { getCategory, suggestCategory } from '../lib/categories';
import { advanceDate, formatLongDate, FREQ_LABEL, todayISO } from '../lib/dates';
import { allCurrencies } from '../lib/currencies';
import { getRate } from '../lib/fx';
import { convertMinor, currencySymbol, formatMoney, formatRate, parseMoney, toDecimalString } from '../lib/money';
import { prefs } from '../lib/prefs';
import { compressImage } from '../lib/receipt';
import { computeSplit, toGroupCurrency, type SplitInput } from '../lib/split';
import type { Expense, Member, RecurFreq, SplitType } from '../lib/types';
import NotFound from './NotFound';

const SPLIT_TABS: { id: SplitType; label: string; tab: string; short: string }[] = [
  { id: 'equal', label: 'Equally', tab: 'Equal', short: '=' },
  { id: 'exact', label: 'Exact amounts', tab: 'Exact', short: '1.23' },
  { id: 'percent', label: 'Percentages', tab: 'Percent', short: '%' },
  { id: 'shares', label: 'Shares', tab: 'Shares', short: '2:1' },
  { id: 'adjust', label: 'Adjustment', tab: 'Adjust', short: '+/−' },
];

type RateStatus = 'same' | 'loading' | 'ok' | 'stale' | 'manual' | 'unavailable';

export default function ExpenseForm() {
  const { groupId, expenseId } = useParams();
  const { group, members, allExpenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  const existing = expenseId ? (allExpenses.find((e) => e.id === expenseId) ?? null) : null;
  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  if (!loaded) return <Screen><Header back /><SkeletonList /></Screen>;
  if (expenseId && !existing) return <NotFound title="Expense not found" />;
  if (existing?.itemised) return <Navigate to={`/g/${group.id}/bill/${existing.id}`} replace />;
  return <Form key={expenseId ?? 'new'} groupId={group.id} existing={existing} members={members} me={me} />;
}

function Form({ groupId, existing, members, me }: { groupId: string; existing: Expense | null; members: Member[]; me: string | null }) {
  const nav = useNavigate();
  const toast = useToast();
  const { group } = useGroupData(groupId);
  const g = group!;
  const activeMembers = useMemo(() => members.filter((m) => m.active || existing?.splits.some((s) => s.memberId === m.id) || existing?.payers.some((p) => p.memberId === m.id)), [members, existing]);

  const [description, setDescription] = useState(existing?.description ?? '');
  const [currency, setCurrency] = useState(existing?.currency ?? g.currency);
  const [curChanged, setCurChanged] = useState<{ from: string } | null>(null);
  const lastCurrency = existing ? null : prefs.getLastCurrency(g.id);
  const [amountStr, setAmountStr] = useState(existing ? toDecimalString(existing.amount, existing.currency) : '');
  const [rateStr, setRateStr] = useState(existing && existing.currency !== g.currency ? String(existing.fxRate) : '');
  const [rateStatus, setRateStatus] = useState<RateStatus>(existing ? (existing.currency === g.currency ? 'same' : existing.rateToConfirm ? 'unavailable' : 'ok') : 'same');
  const [category, setCategory] = useState(existing?.category ?? 'general');
  const [categoryTouched, setCategoryTouched] = useState(Boolean(existing));
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [freq, setFreq] = useState<RecurFreq | ''>(existing?.recurring?.freq ?? '');
  const [receipt, setReceipt] = useState<string | null | undefined>(undefined); // undefined = unchanged
  const [existingReceipt, setExistingReceipt] = useState<string | null>(null);
  const [busyReceipt, setBusyReceipt] = useState(false);

  // participants ("With you and")
  const [participants, setParticipants] = useState<string[]>(() =>
    existing ? existing.splits.filter((s) => s.amount !== 0 || s.value !== 0).map((s) => s.memberId) : members.filter((m) => m.active).map((m) => m.id),
  );
  const [splitType, setSplitType] = useState<SplitType>(existing?.splitType ?? 'equal');
  const [splitVals, setSplitVals] = useState<Record<string, string>>(() => {
    const r: Record<string, string> = {};
    for (const m of members) r[m.id] = String(m.defaultShares ?? 1);
    if (existing && existing.splitType !== 'equal') {
      for (const s of existing.splits) {
        r[s.memberId] = existing.splitType === 'exact' || existing.splitType === 'adjust' ? toDecimalString(s.value, existing.currency) : String(s.value);
      }
    }
    return r;
  });

  // payers
  const defaultPayer = me ?? activeMembers[0]?.id ?? '';
  const [multiPay, setMultiPay] = useState((existing?.payers.length ?? 1) > 1);
  const [payer, setPayer] = useState(existing?.payers[0]?.memberId ?? defaultPayer);
  const [payerVals, setPayerVals] = useState<Record<string, string>>(() => {
    const r: Record<string, string> = {};
    if (existing && existing.payers.length > 1) for (const p of existing.payers) r[p.memberId] = toDecimalString(p.origAmount ?? p.amount, existing.currency);
    return r;
  });

  const [showPaid, setShowPaid] = useState(false);
  const [showSplit, setShowSplit] = useState(false);
  const [showCur, setShowCur] = useState(false);
  const [showCat, setShowCat] = useState(false);
  const [showMore, setShowMore] = useState(Boolean(existing?.notes || existing?.recurring || existing?.hasReceipt));

  useEffect(() => {
    if (existing?.hasReceipt) loadReceipt(g.id, existing.id).then(setExistingReceipt).catch(() => undefined);
  }, [existing, g.id]);

  // exchange rate
  const initialCurrency = useRef(existing?.currency);
  useEffect(() => {
    if (currency === g.currency) {
      setRateStatus('same');
      return;
    }
    if (existing && currency === initialCurrency.current) return; // keep the saved rate
    let alive = true;
    setRateStatus('loading');
    getRate(currency, g.currency).then((r) => {
      if (!alive) return;
      if (r) {
        setRateStr(formatRate(r.rate));
        setRateStatus(r.stale ? 'stale' : 'ok');
      } else {
        setRateStr('');
        setRateStatus('unavailable');
      }
    });
    return () => {
      alive = false;
    };
  }, [currency, g.currency, existing]);

  // derived values
  const amount = parseMoney(amountStr, currency) ?? 0;
  const rate = currency === g.currency ? 1 : Number(rateStr.replace(',', '.'));
  const rateOk = currency === g.currency || (Number.isFinite(rate) && rate > 0);
  const converted = rateOk ? convertMinor(amount, currency, g.currency, rate) : 0;

  const splitInputs: SplitInput[] = useMemo(() => {
    const ids = activeMembers.filter((m) => participants.includes(m.id)).map((m) => m.id);
    return ids.map((id) => {
      const raw = splitVals[id] ?? '';
      let value = 0;
      if (splitType === 'equal') value = 1;
      else if (splitType === 'exact' || splitType === 'adjust') value = parseMoney(raw || '0', currency) ?? NaN;
      else value = Number((raw || '0').replace(',', '.'));
      return { memberId: id, value };
    });
  }, [activeMembers, participants, splitVals, splitType, currency]);

  const split = useMemo(() => computeSplit(amount, splitType, splitInputs), [amount, splitType, splitInputs]);

  const payerList = useMemo(() => {
    if (!multiPay) return [{ memberId: payer, amount }];
    return activeMembers.map((m) => ({ memberId: m.id, amount: parseMoney(payerVals[m.id] ?? '', currency) ?? 0 })).filter((p) => p.amount !== 0);
  }, [multiPay, payer, amount, activeMembers, payerVals, currency]);
  const payRemaining = amount - payerList.reduce((a, p) => a + p.amount, 0);

  const errors: string[] = [];
  if (!description.trim()) errors.push('Add a description');
  if (amount <= 0) errors.push('Enter an amount');
  if (!rateOk) errors.push('Enter the exchange rate');
  if (amount > 0 && !split.ok) errors.push(splitError(split, splitType, currency));
  if (amount > 0 && payRemaining !== 0) errors.push(payRemaining > 0 ? `${formatMoney(payRemaining, currency)} of the payment left to assign` : `Payers are ${formatMoney(-payRemaining, currency)} over the total`);
  if (payerList.length === 0 || !payerList[0].memberId) errors.push('Choose who paid');

  const nameOf = (id: string) => (id === me ? 'you' : (members.find((m) => m.id === id)?.name ?? '?'));
  const paidLabel = multiPay ? `${payerList.length} people` : nameOf(payer);
  const splitLabel = splitType === 'equal' ? 'equally' : `by ${SPLIT_TABS.find((t) => t.id === splitType)!.label.toLowerCase()}`;

  const save = () => {
    if (errors.length) return;
    const g2 = toGroupCurrency({ amount, currency, groupCurrency: g.currency, fxRate: rate, payers: payerList, splits: split.amounts });
    const now = Date.now();
    const id = existing?.id ?? newExpenseId(g.id);
    const recurring =
      freq === ''
        ? null
        : existing?.recurring && existing.recurring.freq === freq && existing.date === date
          ? existing.recurring
          : { freq, nextDate: advanceDate(date, freq) };
    const hasReceipt = receipt === undefined ? Boolean(existing?.hasReceipt) : Boolean(receipt);
    const exp: Expense = {
      id,
      kind: 'expense',
      description: description.trim(),
      category,
      date,
      notes: notes.trim(),
      amount,
      currency,
      fxRate: rate,
      rateToConfirm: currency !== g.currency && rateStatus === 'unavailable',
      groupAmount: g2.groupAmount,
      payers: g2.payers,
      splitType,
      splits: g2.splits,
      hasReceipt,
      recurring,
      recurringSourceId: existing?.recurringSourceId ?? null,
      createdBy: existing?.createdBy ?? me ?? '',
      createdAt: existing?.createdAt ?? now,
      updatedBy: existing ? me : null,
      updatedAt: existing ? now : null,
      deleted: false,
    };
    saveExpense({ group: g, members, expense: exp, before: existing, actor: me, receipt });
    prefs.setLastCurrency(g.id, currency);
    if (existing) {
      toast('Saved');
      nav(-1);
    } else {
      toast('Added', { label: 'Undo', run: () => setExpenseDeleted(g, members, exp, true, me) });
      nav(`/g/${g.id}`, { replace: true });
    }
  };

  const onPhoto = async (f: File | undefined) => {
    if (!f) return;
    setBusyReceipt(true);
    try {
      setReceipt(await compressImage(f));
    } catch {
      toast("Couldn't read that image", undefined, 'error');
    } finally {
      setBusyReceipt(false);
    }
  };

  const shownReceipt = receipt === undefined ? existingReceipt : receipt;

  // receipt scanning: fill in what we could read, then let the person check it
  const [scanned, setScanned] = useState<{ found: string[]; totalMissing: boolean; text: string } | null>(null);
  const onScan = async ({ guess, text, file }: ScanResult) => {
    const found: string[] = [];
    const cur = guess.currency && allCurrencies().includes(guess.currency) ? guess.currency : currency;
    if (cur !== currency) {
      setCurrency(cur);
      setCurChanged({ from: currency });
      found.push(cur);
    }
    const minor = guess.total ? parseMoney(guess.total, cur) : null;
    if (minor) {
      setAmountStr(toDecimalString(minor, cur));
      found.push(`total ${formatMoney(minor, cur)}${guess.totalFrom === 'largest' ? ' (best guess)' : ''}`);
    }
    if (guess.date) {
      setDate(guess.date);
      found.push(formatLongDate(guess.date));
    }
    if (guess.merchant && !description.trim()) {
      setDescription(guess.merchant);
      if (!categoryTouched) setCategory(suggestCategory(guess.merchant) ?? 'general');
      found.push(`“${guess.merchant}”`);
    }
    setScanned({ found, totalMissing: !minor, text });
    if (file) {
      try {
        setReceipt(await compressImage(file));
        setShowMore(true);
      } catch {
        /* keep going without the attachment */
      }
    }
  };
  const currencyHints = [...new Set([currency, g.currency, g.settleCurrency ?? '', prefs.getLastCurrency(g.id) ?? ''].filter(Boolean))];

  return (
    <Screen className="anim-sheet">
      <Header
        back
        title={existing ? 'Edit expense' : 'Add expense'}
        actions={
          <Button onClick={save} disabled={errors.length > 0} className="!min-h-10 !px-4">
            <Check size={18} aria-hidden /> Save
          </Button>
        }
      />
      <div className="px-4">
        {/* With you and */}
        <div className="mb-4">
          <p className="mb-2 text-[13px] font-semibold text-ink2">With you and:</p>
          <div className="flex flex-wrap gap-2">
            {activeMembers.map((m) => {
              const on = participants.includes(m.id);
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setParticipants((s) => (on ? s.filter((x) => x !== m.id) : [...s, m.id]))}
                  className={cx('inline-flex min-h-11 items-center gap-2 rounded-full py-1 pr-3 pl-1 text-[14px] font-semibold', on ? 'bg-sel text-ink ring-2 ring-primary' : 'bg-surface2 text-ink2 line-through decoration-2')}
                >
                  <Avatar member={m} size={30} />
                  {m.id === me ? `${m.name} (you)` : m.name}
                  {on ? <Check size={16} aria-hidden /> : <X size={16} aria-hidden />}
                </button>
              );
            })}
          </div>
        </div>

        <div className="card space-y-4 p-4">
          {!existing && (
            <Link to={`/g/${g.id}/bill`} className="flex min-h-12 items-center gap-3 rounded-2xl bg-surface2 px-3 py-2">
              <ListChecks size={22} aria-hidden className="shrink-0 text-primary-text" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">Itemised bill</span>
                <span className="block text-[13px] text-ink2">Everyone ticks what they had, with tax and service shared fairly</span>
              </span>
              <ChevronRight size={18} aria-hidden className="text-ink2" />
            </Link>
          )}
          {!existing && <ReceiptScanner currencyHints={currencyHints} onResult={(r) => void onScan(r)} onError={(m) => toast(m, undefined, 'error')} />}
          {scanned && (
            <div role="status" className="rounded-2xl border border-line p-3 text-[14px]">
              {scanned.found.length > 0 ? (
                <p>
                  <b>Filled in from the receipt:</b> {scanned.found.join(' · ')}. Please check before saving.
                </p>
              ) : (
                <p>
                  <b>Couldn't pick out the details.</b> Type them in below.
                </p>
              )}
              {scanned.found.length > 0 && scanned.totalMissing && <p className="mt-1 font-semibold">Couldn't find the total: type it in.</p>}
              <details className="mt-2">
                <summary className="cursor-pointer font-semibold text-primary-text">Show the text it read</summary>
                <pre className="mt-2 max-h-48 overflow-auto rounded-xl bg-surface2 p-2 text-[12px] whitespace-pre-wrap">{scanned.text.trim() || '(no text found)'}</pre>
              </details>
            </div>
          )}
          <div className="flex items-center gap-3">
            <button type="button" onClick={() => setShowCat(true)} aria-label={`Category: ${getCategory(category).label}. Change`} className="rounded-[14px] ring-2 ring-transparent hover:ring-line">
              <CategoryIcon category={category} size={52} />
            </button>
            <input
              autoFocus={!existing}
              className="min-w-0 flex-1 border-b-2 border-line bg-transparent py-2 text-[22px] font-semibold outline-none focus:border-primary focus-visible:outline-none"
              placeholder="Enter a description"
              aria-label="Description"
              value={description}
              maxLength={80}
              onChange={(e) => {
                setDescription(e.target.value);
                if (!categoryTouched) setCategory(suggestCategory(e.target.value) ?? 'general');
              }}
            />
          </div>
          <div className="flex items-center gap-3">
            <CurrencyButton currency={currency} changed={curChanged} onClick={() => setShowCur(true)} className="flex h-[52px] min-w-[52px] shrink-0 items-center justify-center rounded-[14px] bg-surface2 px-2 text-[15px] font-bold whitespace-nowrap" />
            <div className="flex min-w-0 flex-1 items-baseline border-b-2 border-line focus-within:border-primary">
              <span className="text-[22px] font-semibold text-ink2" aria-hidden>
                {currencySymbol(currency).trim()}
              </span>
              <input
                inputMode="decimal"
                className="min-w-0 flex-1 bg-transparent px-1 py-2 money text-[36px] font-bold outline-none focus-visible:outline-none tabular"
                placeholder="0.00"
                aria-label="Amount"
                value={amountStr}
                onChange={(e) => setAmountStr(e.target.value.replace(/[^\d.,]/g, ''))}
              />
            </div>
          </div>
          {lastCurrency && lastCurrency !== g.currency && currency === g.currency && (
            <button type="button" onClick={() => setCurrency(lastCurrency)} className="inline-flex min-h-10 items-center rounded-full bg-surface2 px-3 text-[14px] font-semibold">
              Use {lastCurrency} (last used)
            </button>
          )}
          {currency !== g.currency && (
            <div className="rounded-2xl bg-surface2 p-3">
              <div className="flex flex-wrap items-center gap-2 text-[15px]">
                <span>1 {currency} =</span>
                <input inputMode="decimal" aria-label="Exchange rate" className="w-28 rounded-xl border border-line bg-surface px-2 py-1.5 font-semibold" value={rateStr} onChange={(e) => { setRateStr(e.target.value); if (rateStatus !== 'unavailable') setRateStatus('manual'); }} placeholder="rate" />
                <span>{g.currency}</span>
                {rateStatus === 'loading' && <Loader2 size={16} className="animate-spin" aria-label="Fetching rate" />}
              </div>
              <p className="mt-1 text-[13px] text-ink2">
                {rateStatus === 'unavailable'
                  ? "Couldn't fetch a rate (offline or unsupported). Type it in; it'll be marked “rate to confirm”."
                  : rateStatus === 'stale'
                    ? 'Using a saved rate (offline). You can edit it.'
                    : rateStatus === 'manual'
                      ? 'Rate edited by you.'
                      : 'Latest rate filled in automatically. You can edit it.'}
              </p>
              {amount > 0 && rateOk && (
                <p className="mt-1 text-[17px] font-bold">
                  = {formatMoney(converted, g.currency)}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Paid by X and split Y */}
        <p className="mt-5 text-center text-[16px] leading-loose">
          Paid by{' '}
          <button type="button" onClick={() => setShowPaid(true)} className="mx-0.5 inline-flex min-h-10 items-center gap-1 rounded-full bg-surface px-3 font-bold text-primary-text ring-1 ring-line">
            {paidLabel} <ChevronDown size={16} aria-hidden />
          </button>{' '}
          and split{' '}
          <button type="button" onClick={() => setShowSplit(true)} className="mx-0.5 inline-flex min-h-10 items-center gap-1 rounded-full bg-surface px-3 font-bold text-primary-text ring-1 ring-line">
            {splitLabel} <ChevronDown size={16} aria-hidden />
          </button>
        </p>
        {amount > 0 && split.ok && splitType === 'equal' && participants.length > 0 && (
          <p className="mt-1 text-center text-[14px] text-ink2">
            {formatMoney(split.amounts[0]?.amount ?? 0, currency)}/person
            {split.amounts.some((a) => a.amount !== split.amounts[0].amount) && ' (some get 1 cent more)'}
          </p>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          <label className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 ring-1 ring-line">
            <Calendar size={18} aria-hidden />
            <span className="sr-only">Date</span>
            <input type="date" value={date} max="2100-12-31" onChange={(e) => e.target.value && setDate(e.target.value)} className="bg-transparent text-[15px] font-semibold outline-none" />
          </label>
          <button type="button" onClick={() => setShowCat(true)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 font-semibold ring-1 ring-line">
            {getCategory(category).label}
          </button>
          {!showMore && (
            <button type="button" onClick={() => setShowMore(true)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 font-semibold ring-1 ring-line">
              <StickyNote size={18} aria-hidden /> Notes, receipt, repeat
            </button>
          )}
        </div>

        {showMore && (
          <div className="card mt-4 space-y-4 p-4">
            <label className="block">
              <span className="mb-1 flex items-center gap-2 text-[13px] font-semibold text-ink2">
                <StickyNote size={16} aria-hidden /> Notes
              </span>
              <textarea className={inputCls} rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} />
            </label>
            <div>
              <span className="mb-1 flex items-center gap-2 text-[13px] font-semibold text-ink2">
                <Camera size={16} aria-hidden /> Receipt
              </span>
              {shownReceipt ? (
                <div className="flex items-center gap-3">
                  <img src={shownReceipt} alt="Receipt" className="h-24 w-24 rounded-xl object-cover" />
                  <Button variant="secondary" onClick={() => setReceipt(null)}>
                    <Trash2 size={18} aria-hidden /> Remove
                  </Button>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-surface2 px-4 font-semibold">
                    <Camera size={18} aria-hidden /> Take photo
                    <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => onPhoto(e.target.files?.[0])} />
                  </label>
                  <label className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full bg-surface2 px-4 font-semibold">
                    <ImageIcon size={18} aria-hidden /> Choose photo
                    <input type="file" accept="image/*" className="sr-only" onChange={(e) => onPhoto(e.target.files?.[0])} />
                  </label>
                  {busyReceipt && <Loader2 className="animate-spin" aria-label="Compressing" />}
                </div>
              )}
            </div>
            <label className="block">
              <span className="mb-1 flex items-center gap-2 text-[13px] font-semibold text-ink2">
                <Repeat size={16} aria-hidden /> Repeat
              </span>
              <select className={inputCls} value={freq} onChange={(e) => setFreq(e.target.value as RecurFreq | '')}>
                <option value="">Doesn't repeat</option>
                {(Object.keys(FREQ_LABEL) as RecurFreq[]).map((f) => (
                  <option key={f} value={f}>
                    {FREQ_LABEL[f]}
                  </option>
                ))}
              </select>
              {freq && <span className="mt-1 block text-[13px] text-ink2">Next copy on {advanceDate(date, freq)}. Copies are added automatically when someone opens PayUp.</span>}
            </label>
          </div>
        )}

        {errors.length > 0 && (description || amountStr) && (
          <p className="mt-4 text-center text-[14px] font-semibold text-owe" role="status">
            ⚠ {errors[0]}
          </p>
        )}
        <Button block className="mt-5" onClick={save} disabled={errors.length > 0}>
          <Check size={18} aria-hidden /> Save
        </Button>
      </div>

      {/* Paid by */}
      <Modal open={showPaid} onClose={() => setShowPaid(false)} title="Who paid?" footer={<Button block onClick={() => setShowPaid(false)} disabled={multiPay && payRemaining !== 0}>Done</Button>}>
        <ul className="divide-y divide-line">
          {activeMembers.map((m) => (
            <li key={m.id} className="flex min-h-14 items-center gap-3">
              <Avatar member={m} />
              <span className="flex-1 font-semibold">{m.id === me ? `${m.name} (you)` : m.name}</span>
              {multiPay ? (
                <MoneyInput currency={currency} value={payerVals[m.id] ?? ''} onChange={(v) => setPayerVals((s) => ({ ...s, [m.id]: v }))} label={`${m.name} paid`} />
              ) : (
                <button
                  type="button"
                  aria-pressed={payer === m.id}
                  onClick={() => {
                    setPayer(m.id);
                    setShowPaid(false);
                  }}
                  className={cx('min-h-11 rounded-full px-4 font-semibold', payer === m.id ? 'bg-primary text-white' : 'bg-surface2')}
                >
                  {payer === m.id ? (
                    <span className="inline-flex items-center gap-1">
                      <Check size={16} aria-hidden /> Paid
                    </span>
                  ) : (
                    'Choose'
                  )}
                </button>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <Button
            variant="secondary"
            block
            onClick={() => {
              if (!multiPay) {
                setPayerVals(amount ? { [payer]: toDecimalString(amount, currency) } : {});
              }
              setMultiPay(!multiPay);
            }}
          >
            {multiPay ? 'Just one person paid' : 'Multiple people paid'}
          </Button>
          {multiPay && <Remainder amount={payRemaining} currency={currency} />}
        </div>
      </Modal>

      {/* Split */}
      <Modal open={showSplit} onClose={() => setShowSplit(false)} title="Split options" full footer={<Button block onClick={() => setShowSplit(false)} disabled={amount > 0 && !split.ok}>Done</Button>}>
        <div role="tablist" aria-label="Split type" className="mb-4 grid grid-cols-5 gap-1 rounded-2xl bg-surface2 p-1">
          {SPLIT_TABS.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              aria-selected={splitType === t.id}
              onClick={() => {
                setSplitType(t.id);
                if (t.id === 'exact' || t.id === 'adjust') setSplitVals((s) => Object.fromEntries(Object.keys(s).map((k) => [k, ''])));
                if (t.id === 'percent') setSplitVals((s) => Object.fromEntries(Object.keys(s).map((k) => [k, ''])));
                if (t.id === 'shares') setSplitVals(Object.fromEntries(members.map((m) => [m.id, String(m.defaultShares ?? 1)])));
              }}
              className={cx('flex min-h-14 flex-col items-center justify-center rounded-xl text-[11px] font-semibold', splitType === t.id ? 'bg-surface text-ink shadow ring-1 ring-line' : 'text-ink2')}
            >
              <span className="text-[16px] font-bold" aria-hidden>
                {t.short}
              </span>
              {t.tab}
            </button>
          ))}
        </div>
        <p className="mb-2 text-[14px] text-ink2">{splitHelp(splitType)}</p>
        <ul className="divide-y divide-line">
          {activeMembers.map((m) => {
            const on = participants.includes(m.id);
            const share = split.amounts.find((a) => a.memberId === m.id)?.amount ?? 0;
            return (
              <li key={m.id} className="flex min-h-14 items-center gap-3 py-1">
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  aria-label={`Include ${m.name}`}
                  onClick={() => setParticipants((s) => (on ? s.filter((x) => x !== m.id) : [...s, m.id]))}
                  className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2', on ? 'border-primary bg-primary text-white' : 'border-line')}
                >
                  {on && <Check size={18} aria-hidden />}
                </button>
                <Avatar member={m} size={32} />
                <span className="min-w-0 flex-1">
                  <span className={cx('block truncate font-semibold', !on && 'text-ink2 line-through')}>{m.id === me ? `${m.name} (you)` : m.name}</span>
                  {on && amount > 0 && split.ok && <span className="block text-[13px] text-ink2 tabular">owes {formatMoney(share, currency)}</span>}
                </span>
                {on && splitType !== 'equal' && (
                  splitType === 'exact' || splitType === 'adjust' ? (
                    <MoneyInput currency={currency} signed={splitType === 'adjust'} value={splitVals[m.id] ?? ''} onChange={(v) => setSplitVals((s) => ({ ...s, [m.id]: v }))} label={`${m.name} ${splitType === 'adjust' ? 'adjustment' : 'amount'}`} />
                  ) : (
                    <span className="flex items-center gap-1">
                      <input inputMode="decimal" aria-label={`${m.name} ${splitType === 'percent' ? 'percent' : 'shares'}`} className="w-20 rounded-xl border border-line bg-surface px-2 py-2 text-right font-semibold" value={splitVals[m.id] ?? ''} placeholder="0" onChange={(e) => setSplitVals((s) => ({ ...s, [m.id]: e.target.value }))} />
                      <span className="w-12 text-[13px] text-ink2">{splitType === 'percent' ? '%' : 'share(s)'}</span>
                    </span>
                  )
                )}
              </li>
            );
          })}
        </ul>
        {amount > 0 && (splitType === 'exact' || splitType === 'percent') && <Remainder amount={split.remaining} currency={currency} percent={splitType === 'percent'} />}
        {amount > 0 && !split.ok && splitType !== 'exact' && splitType !== 'percent' && <p className="mt-3 font-semibold text-owe">⚠ {split.error}</p>}
      </Modal>

      <CurrencyPicker open={showCur} value={currency} onClose={() => setShowCur(false)} onPick={setCurrency} />
      <CategoryPicker open={showCat} value={category} onClose={() => setShowCat(false)} onPick={(c) => { setCategory(c); setCategoryTouched(true); }} />
    </Screen>
  );
}

function splitHelp(t: SplitType) {
  switch (t) {
    case 'equal': return 'Tick who shares this expense. It’s split evenly; any leftover cent goes to the first people listed.';
    case 'exact': return 'Enter exactly how much each person owes.';
    case 'percent': return 'Enter a percentage for each person. They must add up to 100%.';
    case 'shares': return 'Give each person a number of shares, e.g. 2 for a couple.';
    case 'adjust': return 'Split equally, then add or take away an amount for anyone who had more or less.';
  }
}

function splitError(r: ReturnType<typeof computeSplit>, t: SplitType, currency: string) {
  if (t === 'exact' && r.remaining) return r.remaining > 0 ? `${formatMoney(r.remaining, currency)} left to assign` : `${formatMoney(-r.remaining, currency)} over the total`;
  if (t === 'percent' && r.remaining) return r.remaining > 0 ? `${Number(r.remaining.toFixed(4))}% left to assign` : `${Number((-r.remaining).toFixed(4))}% over 100%`;
  return r.error ?? 'Check the split';
}

function Remainder({ amount, currency, percent }: { amount: number; currency: string; percent?: boolean }) {
  const done = Math.abs(amount) < 1e-6;
  const txt = percent ? `${Number(Math.abs(amount).toFixed(4))}%` : formatMoney(Math.abs(amount), currency);
  return (
    <p role="status" className={cx('mt-3 rounded-2xl p-3 text-center font-bold', done ? 'bg-sel text-ink' : 'bg-owe-bg text-owe')}>
      {done ? '✓ All assigned' : amount > 0 ? `${txt} left to assign` : `${txt} over the total`}
    </p>
  );
}

function MoneyInput({ currency, value, onChange, label, signed }: { currency: string; value: string; onChange: (v: string) => void; label: string; signed?: boolean }) {
  return (
    <span className="flex items-center gap-1 rounded-xl border border-line bg-surface px-2">
      <span className="text-[13px] text-ink2" aria-hidden>
        {currencySymbol(currency).trim()}
      </span>
      <input inputMode={signed ? 'text' : 'decimal'} aria-label={label} className="w-24 bg-transparent py-2 text-right font-semibold outline-none" value={value} placeholder={signed ? '+/−0' : '0.00'} onChange={(e) => onChange(e.target.value.replace(signed ? /[^\d.,\-−+]/g : /[^\d.,]/g, '').replace('+', ''))} />
    </span>
  );
}

