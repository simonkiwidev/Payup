import { ArrowRight, Repeat, Paperclip } from 'lucide-react';
import { Link } from 'react-router-dom';
import { involvement } from '../lib/balances';
import { formatDayMonth } from '../lib/dates';
import { formatMoney, formatRate } from '../lib/money';
import type { Expense, Group, Member } from '../lib/types';
import { CategoryIcon, cx } from './ui';

export function payerText(e: Expense, members: Member[], me: string | null, currency: string) {
  const name = (id: string) => (id === me ? 'you' : (members.find((m) => m.id === id)?.name ?? 'someone'));
  const payers = e.payers.filter((p) => p.amount !== 0);
  if (payers.length === 0) return 'no one paid';
  if (payers.length === 1) {
    const who = name(payers[0].memberId);
    return `${who === 'you' ? 'you' : who} paid ${formatMoney(e.groupAmount, currency)}`;
  }
  return `${payers.length} people paid ${formatMoney(e.groupAmount, currency)}`;
}

/** `showTotal` (the All view): the right-hand side shows the whole expense, with my part underneath. */
export function ExpenseRow({ e, group, members, me, showTotal = false }: { e: Expense; group: Group; members: Member[]; me: string | null; showTotal?: boolean }) {
  const { day, month } = formatDayMonth(e.date);
  const cur = group.currency;
  const inv = involvement(e, me);
  const name = (id: string | undefined) => (id === me ? 'You' : (members.find((m) => m.id === id)?.name ?? 'Someone'));
  const foreign = e.currency !== cur;

  if (e.kind === 'payment') {
    const from = e.payers[0]?.memberId;
    const to = e.splits[0]?.memberId;
    const mine = from === me || to === me;
    return (
      <Link to={`/g/${group.id}/e/${e.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3">
        <DateCol day={day} month={month} />
        <CategoryIcon category="payment" payment />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5 font-semibold">
            <span className="truncate">{name(from)}</span>
            <ArrowRight size={16} aria-label="paid" className="shrink-0" />
            <span className="truncate">{to === me ? 'you' : name(to)}</span>
          </span>
          <span className="block text-[13px] text-ink2">
            {name(from)} paid {to === me ? 'you' : name(to)} {formatMoney(foreign ? e.amount : e.groupAmount, foreign ? e.currency : cur)}
          </span>
          {foreign && (
            <span className="block truncate text-[12px] text-ink2">
              = {formatMoney(e.groupAmount, cur)} · rate {formatRate(e.fxRate)}
            </span>
          )}
        </span>
        <span className={cx('shrink-0 text-right', !mine && 'text-muted')}>
          <span className={cx('block text-[12px] font-semibold', mine && (from === me ? 'text-owed' : 'text-owe'))}>{!mine ? 'not involved' : from === me ? 'you paid' : 'you received'}</span>
          <span className={cx('tabular block font-bold', mine && (from === me ? 'text-owed' : 'text-owe'))}>{formatMoney(e.groupAmount, cur)}</span>
        </span>
      </Link>
    );
  }

  return (
    <Link to={`/g/${group.id}/e/${e.id}`} className="flex min-h-16 items-center gap-3 px-4 py-3">
      <DateCol day={day} month={month} />
      <CategoryIcon category={e.category} />
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1 font-bold">
          <span className="truncate">{e.description}</span>
          {e.recurring && <Repeat size={14} className="shrink-0 text-ink2" aria-label="repeats" />}
          {e.hasReceipt && <Paperclip size={14} className="shrink-0 text-ink2" aria-label="has receipt" />}
        </span>
        <span className="block truncate text-[13px] text-ink2">{showTotal ? payerText(e, members, me, cur).replace(/ paid .*$/, ' paid') : payerText(e, members, me, cur)}</span>
        {foreign && (
          <span className="block truncate text-[12px] text-ink2">
            {formatMoney(e.amount, e.currency)} · rate {formatRate(e.fxRate)}
            {e.rateToConfirm && <b className="text-owe"> · rate to confirm</b>}
          </span>
        )}
      </span>
      {showTotal ? (
        <span className="shrink-0 text-right">
          <span className="block text-[12px] font-semibold text-ink2">total</span>
          <span className="money block text-[18px] font-bold">{formatMoney(e.groupAmount, cur)}</span>
          <span className={cx('block text-[12px] font-semibold', !inv.involved || inv.net === 0 ? 'text-muted' : inv.net > 0 ? 'text-owed' : 'text-owe')}>
            {!inv.involved ? 'not involved' : inv.net === 0 ? 'no balance' : `${inv.net > 0 ? 'you lent' : 'you borrowed'} ${formatMoney(Math.abs(inv.net), cur)}`}
          </span>
        </span>
      ) : (
      <span className="shrink-0 text-right">
        {!inv.involved ? (
          <span className="block text-[12px] font-semibold text-muted">not involved</span>
        ) : inv.net === 0 ? (
          <span className="block text-[12px] font-semibold text-muted">no balance</span>
        ) : (
          <span className={inv.net > 0 ? 'text-owed' : 'text-owe'}>
            <span className="block text-[12px] font-semibold">{inv.net > 0 ? 'you lent' : 'you borrowed'}</span>
            <span className="money block text-[18px] font-bold">{formatMoney(Math.abs(inv.net), cur)}</span>
          </span>
        )}
      </span>
      )}
    </Link>
  );
}

function DateCol({ day, month }: { day: string; month: string }) {
  return (
    <span className="flex w-9 shrink-0 flex-col items-center text-ink2">
      <span className="text-[11px] font-semibold uppercase">{month}</span>
      <span className="money text-[20px] leading-none font-bold text-ink">{day}</span>
    </span>
  );
}
