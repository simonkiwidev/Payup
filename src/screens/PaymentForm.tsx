import { ArrowDown, Check } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useToast } from '../components/toast';
import { Avatar, Button, Field, Header, Screen, SkeletonList, inputCls } from '../components/ui';
import { newExpenseId, saveExpense, setExpenseDeleted } from '../data/api';
import { useGroupData } from '../data/store';
import { todayISO } from '../lib/dates';
import { currencySymbol, formatMoney, parseMoney, toDecimalString } from '../lib/money';
import type { Expense } from '../lib/types';
import NotFound from './NotFound';

export default function PaymentForm() {
  const { groupId, expenseId } = useParams();
  const [params] = useSearchParams();
  const nav = useNavigate();
  const toast = useToast();
  const { group, members, allExpenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  const existing = expenseId ? allExpenses.find((e) => e.id === expenseId) : undefined;

  const [from, setFrom] = useState(existing?.payers[0]?.memberId ?? params.get('from') ?? me ?? '');
  const [to, setTo] = useState(existing?.splits[0]?.memberId ?? params.get('to') ?? '');
  const [amountStr, setAmountStr] = useState(existing ? toDecimalString(existing.groupAmount, group?.currency ?? 'SGD') : params.get('amount') && group ? toDecimalString(Number(params.get('amount')), group.currency) : '');
  const [date, setDate] = useState(existing?.date ?? todayISO());
  const [notes, setNotes] = useState(existing?.notes ?? '');

  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  if (!loaded) return <Screen><Header back /><SkeletonList /></Screen>;
  if (expenseId && !existing) return <NotFound title="Payment not found" />;

  const cur = group.currency;
  const amount = parseMoney(amountStr, cur) ?? 0;
  const suggested = params.get('amount') ? Number(params.get('amount')) : null;
  const ok = from && to && from !== to && amount > 0;
  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? '?';

  const save = () => {
    if (!ok) return;
    const now = Date.now();
    const e: Expense = {
      id: existing?.id ?? newExpenseId(group.id),
      kind: 'payment',
      description: 'Payment',
      category: 'payment',
      date,
      notes: notes.trim(),
      amount,
      currency: cur,
      fxRate: 1,
      groupAmount: amount,
      payers: [{ memberId: from, amount, origAmount: amount }],
      splitType: 'exact',
      splits: [{ memberId: to, value: amount, amount, origAmount: amount }],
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
      toast(`Recorded: ${nameOf(from)} paid ${nameOf(to)} ${formatMoney(amount, cur)}`, { label: 'Undo', run: () => setExpenseDeleted(group, members, e, true, me) });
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
        <div className="card p-4">
          <Field label="Amount" hint={suggested && amount !== suggested ? `Suggested ${formatMoney(suggested, cur)}. Partial payments are fine.` : 'Partial payments are fine.'}>
            <div className="flex items-baseline border-b-2 border-line focus-within:border-primary">
              <span className="text-[22px] font-semibold text-ink2">{currencySymbol(cur).trim()}</span>
              <input inputMode="decimal" className="min-w-0 flex-1 bg-transparent px-1 py-2 text-[34px] font-extrabold outline-none focus-visible:outline-none tabular" value={amountStr} placeholder="0.00" aria-label="Amount" onChange={(e) => setAmountStr(e.target.value.replace(/[^\d.,]/g, ''))} />
            </div>
          </Field>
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
    </Screen>
  );
}
