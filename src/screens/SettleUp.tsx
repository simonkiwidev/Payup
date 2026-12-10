import { ArrowRight, Bell, ChevronDown, Copy, HandCoins, Loader2, Star, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CurrencyPicker } from '../components/pickers';
import { useToast } from '../components/toast';
import { Avatar, EmptyState, Header, Screen, SkeletonList, Toggle, cx } from '../components/ui';
import { updateGroup } from '../data/api';
import { useSummary } from '../data/derive';
import { useGroupData } from '../data/store';
import { formatMoney } from '../lib/money';
import { detailsFor, reminderText, toSettle } from '../lib/settle';
import { shareText } from '../lib/share';
import { useRate } from '../lib/useRate';
import NotFound from './NotFound';

export default function SettleUp() {
  const { groupId } = useParams();
  const { group, groupsLoaded } = useGroupData(groupId);
  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  // re-mount when the settle currency changes so the rate is fetched afresh
  const settleCur = group.settleCurrency || group.currency;
  return <SettleUpInner key={settleCur} groupId={group.id} />;
}

function SettleUpInner({ groupId }: { groupId: string }) {
  const toast = useToast();
  const { group: g, members, expenses, me, loaded } = useGroupData(groupId);
  const group = g!;
  const s = useSummary(group, members, expenses, me);
  const [pickCur, setPickCur] = useState(false);
  const cur = group.currency;
  const settleCur = group.settleCurrency || cur;
  const fx = useRate(settleCur, cur);
  const converting = settleCur !== cur;
  const ready = !converting || fx.rateOk;
  const m = (id: string) => members.find((x) => x.id === id);
  const nm = (id: string) => m(id)?.name ?? '?';
  const inSettle = (groupMinor: number) => (converting && fx.rateOk ? toSettle(groupMinor, cur, settleCur, fx.rate) : groupMinor);
  const shownCur = converting && fx.rateOk ? settleCur : cur;

  const remind = async (from: string, to: string, amount: number) => {
    const msg = reminderText({ debtor: nm(from), creditor: nm(to), creditorIsMe: to === me, amount: inSettle(amount), currency: shownCur, groupName: group.name, details: m(to)?.paymentDetails ?? [] });
    const r = await shareText(msg, 'PayUp reminder');
    if (r === 'copied') toast('Reminder copied – paste it in WhatsApp or any chat');
    else if (r === 'failed') toast("Couldn't share the reminder", undefined, 'error');
  };
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast('Copied');
    } catch {
      toast("Couldn't copy", undefined, 'error');
    }
  };

  const sorted = [...s.transfers].sort((a, b) => Number(b.from === me || b.to === me) - Number(a.from === me || a.to === me));
  const payLink = (from: string, to: string, amount: number) =>
    `/g/${group.id}/pay?from=${from}&to=${to}&amount=${amount}` + (converting && fx.rateOk ? `&cur=${settleCur}&rate=${fx.rate}` : '');

  return (
    <Screen>
      <Header back={`/g/${group.id}`} title="Settle up" subtitle={`${group.emoji} ${group.name}`} />
      <div className="card mx-4 mb-3 space-y-3 p-4">
        <div className="flex items-center gap-3">
          <span className="flex-1">
            <span className="block font-semibold">Settle up in</span>
            <span className="block text-[13px] text-ink2">Expenses are in {cur}. Pay each other back in any currency.</span>
          </span>
          <button type="button" onClick={() => setPickCur(true)} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-primary px-4 font-bold text-white" aria-label={`Settle-up currency ${settleCur}. Change`}>
            {settleCur} <ChevronDown size={18} aria-hidden />
          </button>
        </div>
        {converting && (
          <div className="rounded-2xl bg-surface2 p-3">
            <div className="flex flex-wrap items-center gap-2 text-[15px]">
              <span>1 {settleCur} =</span>
              <input inputMode="decimal" aria-label="Settle-up exchange rate" className="w-28 rounded-xl border border-line bg-surface px-2 py-1.5 font-semibold" value={fx.rateStr} onChange={(e) => fx.setRateStr(e.target.value)} placeholder="rate" />
              <span>{cur}</span>
              {fx.status === 'loading' && <Loader2 size={16} className="animate-spin" aria-label="Fetching rate" />}
            </div>
            <p className="mt-1 text-[13px] text-ink2">
              {fx.status === 'unavailable'
                ? `Couldn't fetch a rate. Type the rate you agreed, or amounts stay in ${cur}.`
                : fx.status === 'stale'
                  ? 'Using a saved rate (offline). Edit it if you agreed another.'
                  : fx.status === 'manual'
                    ? 'Using your rate.'
                    : "Today's rate, filled in automatically. Edit it if you agreed another."}
            </p>
          </div>
        )}
        <Toggle
          checked={group.simplifyDebts}
          onChange={(v) => updateGroup(group.id, { simplifyDebts: v }, me, `Simplify debts turned ${v ? 'on' : 'off'}`)}
          label="Simplify debts"
          description={group.simplifyDebts ? 'Showing the fewest payments to settle everyone.' : 'Showing who owes whom from each expense.'}
        />
      </div>
      {me && !(m(me)?.paymentDetails?.length) && sorted.some((t) => t.to === me) && (
        <Link to="/settings#pay-me" className="mx-4 mb-3 flex min-h-12 items-center gap-3 rounded-2xl bg-owed-bg px-4 py-3 font-semibold text-owed">
          <Wallet size={20} aria-hidden /> Add how people can pay you (PayNow, bank…)
        </Link>
      )}
      {!loaded ? (
        <SkeletonList rows={3} />
      ) : sorted.length === 0 ? (
        <EmptyState emoji="🎉" title="All settled up 🎉" body="Nobody owes anybody anything." />
      ) : (
        <ul className="space-y-3 px-4">
          {sorted.map((t) => {
            const mine = t.from === me || t.to === me;
            const details = detailsFor(m(t.to)?.paymentDetails, shownCur);
            return (
              <li key={t.from + t.to} className={cx('card p-4', mine && 'ring-2 ring-primary')}>
                {mine && <p className="mb-2 text-[12px] font-bold tracking-wide text-primary-text uppercase">Involves you</p>}
                <div className="flex items-center gap-2">
                  <span className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                    <Avatar member={m(t.from)} size={44} />
                    <span className="w-full truncate font-semibold">{t.from === me ? 'You' : nm(t.from)}</span>
                  </span>
                  <span className="flex flex-col items-center">
                    <span className="tabular text-[22px] font-extrabold">{formatMoney(inSettle(t.amount), shownCur)}</span>
                    {converting && fx.rateOk && <span className="tabular text-[12px] text-ink2">= {formatMoney(t.amount, cur)}</span>}
                    <ArrowRight size={36} strokeWidth={2.5} aria-label="pays" className="text-primary-text" />
                    <span className="text-[12px] text-ink2">pays</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                    <Avatar member={m(t.to)} size={44} />
                    <span className="w-full truncate font-semibold">{t.to === me ? 'You' : nm(t.to)}</span>
                  </span>
                </div>
                <p className="sr-only">
                  {nm(t.from)} pays {nm(t.to)} {formatMoney(inSettle(t.amount), shownCur)}
                </p>
                {details.length > 0 && (
                  <div className="mt-3 rounded-2xl bg-surface2 p-3">
                    <p className="mb-1 flex items-center gap-1 text-[13px] font-semibold text-ink2">
                      <Wallet size={15} aria-hidden /> {t.to === me ? 'Your payment details' : `How to pay ${nm(t.to)}`}
                    </p>
                    <ul className="space-y-1">
                      {details.map((d, i) => (
                        <li key={d.id} className={cx('flex items-center gap-2', i > 0 && !d.preferred && 'text-ink2')}>
                          <span className="min-w-0 flex-1 text-[15px]">
                            <b>{d.method || 'Pay'}</b>
                            {d.preferred && (
                              <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-primary/15 px-2 align-middle text-[11px] font-bold text-primary-text">
                                <Star size={11} aria-hidden fill="currentColor" /> Preferred
                              </span>
                            )}
                            {d.currency && <span className="text-[13px]"> ({d.currency})</span>}: <span className="break-all select-all">{d.value}</span>
                            {d.accountName && <span className="text-ink2"> ({d.accountName})</span>}
                          </span>
                          <button type="button" onClick={() => copy(d.value)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full" aria-label={`Copy ${d.method} details`}>
                            <Copy size={18} aria-hidden />
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="mt-3 flex gap-2">
                  <Link
                    to={payLink(t.from, t.to, t.amount)}
                    aria-disabled={!ready}
                    className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary font-semibold text-white"
                  >
                    <HandCoins size={18} aria-hidden /> Record payment
                  </Link>
                  <button type="button" onClick={() => remind(t.from, t.to, t.amount)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface2 px-4 font-semibold">
                    <Bell size={18} aria-hidden /> Remind
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="px-4 pt-6 text-center">
        <Link to={`/g/${group.id}/pay` + (converting && fx.rateOk ? `?cur=${settleCur}&rate=${fx.rate}` : '')} className="font-semibold text-primary-text underline">
          Record a different payment
        </Link>
      </div>
      <CurrencyPicker
        open={pickCur}
        value={settleCur}
        onClose={() => setPickCur(false)}
        onPick={(c) => {
          if (c !== settleCur) updateGroup(group.id, { settleCurrency: c }, me, `${me ? nm(me) : 'Someone'} set the settle-up currency to ${c}`);
        }}
      />
    </Screen>
  );
}
