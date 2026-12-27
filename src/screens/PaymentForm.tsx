import { ArrowDown, Check, Copy, Loader2, Star, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CurrencyPicker } from '../components/pickers';
import { useToast } from '../components/toast';
import { Avatar, Button, Field, Header, Screen, SkeletonList, inputCls } from '../components/ui';
import { newExpenseId, saveExpense, setExpenseDeleted } from '../data/api';
import { useGroupData } from '../data/store';
import { todayISO } from '../lib/dates';
import { currencySymbol, formatMoney, parseMoney, toDecimalString } from '../lib/money';
import { detailsFor, paymentGroupAmount, toSettle } from '../lib/settle';
import type { Expense, Group, Member } from '../lib/types';
import { useRate } from '../lib/useRate';
import NotFound from './NotFound';

export default function PaymentForm() {
  const { groupId, expenseId } = useParams();
  const [params] = useSearchParams();
  const { group, members, allExpenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  const existing = expenseId ? allExpenses.find((e) => e.id === expenseId) : undefined;
  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  if (!loaded) return <Screen><Header back /><SkeletonList /></Screen>;
  if (expenseId && !existing) return <NotFound title="Payment not found" />;
  const cur = (existing?.currency ?? params.get('cur') ?? group.settleCurrency ?? group.currency).toUpperCase();
  const rateParam = existing ? existing.fxRate : Number(params.get('rate')) || null;
  return <Form key={cur} group={group} members={members} me={me} existing={existing} initialCurrency={cur} initialRate={cur === group.currency ? null : rateParam} />;
}

function Form({ group, members, me, existing, initialCurrency, initialRate }: { group: Group; members: Member[]; me: string | null; existing?: Expense; initialCurrency: string; initialRate: number | null }) {
  const [params, setParams] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const gc = group.currency;
  const currency = initialCurrency;
  const fx = useRate(currency, gc, initialRate);
  const suggested = !existing && params.get('amount') ? Number(params.get('amount')) : null; // group minor units

  const [from, setFrom] = useState(existing?.payers[0]?.memberId ?? params.get('from') ?? me ?? '');
  const [to, setTo] = useState(existing?.splits[0]?.memberId ?? params.get('to') ?? '');
  const [amountStr, setAmountStr] = useState(existing ? toDecimalString(existing.amount, currency) : '');
  const [amountTouched, setAmountTouched] = useState(Boolean(existing));
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [pickCur, setPickCur] = useState(false);

  // pre-fill the suggested amount, converted to the payment currency
  useEffect(() => {
    if (amountTouched || suggested == null || !fx.rateOk) return;
    setAmountStr(toDecimalString(toSettle(suggested, gc, currency, fx.rate), currency));
  }, [suggested, fx.rate, fx.rateOk, currency, gc, amountTouched]);

  const amount = parseMoney(amountStr, currency) ?? 0;
  const groupAmount = fx.rateOk ? paymentGroupAmount({ amount, currency, groupCurrency: gc, rate: fx.rate, suggestedGroupAmount: suggested }) : 0;
  const ok = from && to && from !== to && amount > 0 && fx.rateOk;
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? '?';
  const suggestedInCur = suggested != null && fx.rateOk ? toSettle(suggested, gc, currency, fx.rate) : null;
  const details = detailsFor(members.find((m) => m.id === to)?.paymentDetails, currency);

  const save = () => {
    if (!ok) return;
    const now = Date.now();
    const foreign = currency !== gc;
    const e: Expense = {
      id: existing?.id ?? newExpenseId(group.id),
      kind: 'payment',
      description: 'Payment',
      category: 'payment',
      date,
      notes: notes.trim(),
      amount,
      currency,
      fxRate: foreign ? fx.rate : 1,
      rateToConfirm: foreign && fx.status === 'unavailable',
      groupAmount,
      payers: [{ memberId: from, amount: groupAmount, origAmount: amount }],
      splitType: 'exact',
      splits: [{ memberId: to, value: groupAmount, amount: groupAmount, origAmount: amount }],
      hasReceipt: false,
      recurring: null,
      createdBy: existing?.createdBy ?? me ?? '',
      createdAt: existing?.createdAt ?? now,
      updatedBy: existing ? me : null,
      updatedAt: existing ? now : null,
      deleted: false,
    };
    saveExpense({ group, members, expense: e, before: existing ?? null, actor: me });
    if (existing) {
      toast('Payment saved');
      nav(-1);
    } else {
      toast(`Recorded: ${nameOf(from)} paid ${nameOf(to)} ${formatMoney(amount, currency)}`, { label: 'Undo', run: () => setExpenseDeleted(group, members, e, true, me) });
      nav(`/g/${group.id}`, { replace: true });
    }
  };

  const select = (value: string, onChange: (v: string) => void, label: string) => (
    <Field label={label}>
      <div className="flex items-center gap-3">
        {value && <Avatar member={members.find((m) => m.id === value)} size={44} />}
        <select className={inputCls + ' font-semibold'} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">Choose…</option>
          {members.filter((m) => m.active || m.id === value).map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
              {m.id === me ? ' (you)' : ''}
            </option>
          ))}
        </select>
      </div>
    </Field>
  );

  return (
    <Screen className="anim-sheet">
      <Header back title={existing ? 'Edit payment' : 'Record a payment'} />
      <div className="space-y-4 px-4">
        <div className="card space-y-3 p-4">
          {select(from, setFrom, 'Who paid')}
          <div className="flex justify-center text-ink2" aria-hidden>
            <ArrowDown size={28} strokeWidth={2.5} />
          </div>
          {select(to, setTo, 'Paid to')}
          {from && from === to && <p className="font-semibold text-owe">⚠ Pick two different people.</p>}
        </div>
        {details.length > 0 && (
          <div className="card p-4">
            <p className="mb-1 flex items-center gap-1 text-[13px] font-semibold text-ink2">
              <Wallet size={15} aria-hidden /> How to pay {nameOf(to)}
            </p>
            <ul className="space-y-1">
              {details.map((d) => (
                <li key={d.id} className="flex items-center gap-2">
                  <span className="min-w-0 flex-1">
                    <b>{d.method || 'Pay'}</b>
                            {d.preferred && (
                              <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-primary/15 px-2 align-middle text-[11px] font-bold text-primary-text">
                                <Star size={11} aria-hidden fill="currentColor" /> Preferred
                              </span>
                            )}
                    {d.currency && <span className="text-[13px] text-ink2"> ({d.currency})</span>}: <span className="break-all select-all">{d.value}</span>
                            {d.accountName && <span className="text-ink2"> ({d.accountName})</span>}
                  </span>
                  <button type="button" aria-label={`Copy ${d.method} details`} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full" onClick={() => navigator.clipboard?.writeText(d.value).then(() => toast('Copied'))}>
                    <Copy size={18} aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="card space-y-3 p-4">
          <Field label="Amount" hint={suggestedInCur != null && amount !== suggestedInCur ? `Suggested ${formatMoney(suggestedInCur, currency)}. Partial payments are fine.` : 'Partial payments are fine.'}>
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setPickCur(true)} className="flex h-[52px] min-w-[52px] items-center justify-center rounded-[14px] bg-surface2 px-2 text-[15px] font-bold" aria-label={`Payment currency ${currency}. Change`}>
                {currency}
              </button>
              <div className="flex min-w-0 flex-1 items-baseline border-b-2 border-line focus-within:border-primary">
                <span className="text-[22px] font-semibold text-ink2">{currencySymbol(currency).trim()}</span>
                <input
                  inputMode="decimal"
                  className="min-w-0 flex-1 bg-transparent px-1 py-2 money text-[36px] font-bold outline-none focus-visible:outline-none tabular"
                  value={amountStr}
                  placeholder="0.00"
                  aria-label="Amount"
                  onChange={(e) => {
                    setAmountTouched(true);
                    setAmountStr(e.target.value.replace(/[^\d.,]/g, ''));
                  }}
                />
              </div>
            </div>
          </Field>
          {currency !== gc && (
            <div className="rounded-2xl bg-surface2 p-3">
              <div className="flex flex-wrap items-center gap-2 text-[15px]">
                <span>1 {currency} =</span>
                <input inputMode="decimal" aria-label="Exchange rate" className="w-28 rounded-xl border border-line bg-surface px-2 py-1.5 font-semibold" value={fx.rateStr} onChange={(e) => fx.setRateStr(e.target.value)} placeholder="rate" />
                <span>{gc}</span>
                {fx.status === 'loading' && <Loader2 size={16} className="animate-spin" aria-label="Fetching rate" />}
              </div>
              {fx.status === 'unavailable' && <p className="mt-1 text-[13px] text-ink2">Couldn't fetch a rate. Type the rate you used.</p>}
              {amount > 0 && fx.rateOk && <p className="mt-1 text-[17px] font-bold">= {formatMoney(groupAmount, gc)} off the balance</p>}
            </div>
          )}
        </div>
        <div className="card space-y-3 p-4">
          <Field label="Date">
            <input type="date" className={inputCls} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />
          </Field>
          <Field label="Note">
            <input className={inputCls} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. PayNow" maxLength={200} />
          </Field>
        </div>
        <Button block onClick={save} disabled={!ok}>
          <Check size={18} aria-hidden /> {existing ? 'Save payment' : 'Record payment'}
        </Button>
      </div>
      <CurrencyPicker
        open={pickCur}
        value={currency}
        onClose={() => setPickCur(false)}
        onPick={(c) => {
          if (existing) return toast('To change the currency of a saved payment, delete it and record it again.', undefined, 'error');
          params.set('cur', c);
          params.delete('rate');
          setParams(params, { replace: true });
        }}
      />
    </Screen>
  );
}
