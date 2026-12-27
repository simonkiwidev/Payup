import { ArrowRight, Bell, ChevronDown, Copy, HandCoins, Link2, Loader2, Star, Unlink, Wallet } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CurrencyPicker } from '../components/pickers';
import { useToast } from '../components/toast';
import { Avatar, Button, EmptyState, Header, Modal, Screen, SkeletonList, Toggle, cx } from '../components/ui';
import { updateGroup } from '../data/api';
import { useSummary } from '../data/derive';
import { useGroupData } from '../data/store';
import { cleanCombined, combinedSettle, households, primaryOf, type Combined } from '../lib/combine';
import { formatMoney } from '../lib/money';
import type { Member } from '../lib/types';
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
  const [combining, setCombining] = useState(false);
  const ids = useMemo(() => members.map((x) => x.id), [members]);
  const combined = useMemo(() => cleanCombined(group.combined, ids), [group.combined, ids]);
  const homes = useMemo(() => households(combined), [combined]);
  const settle = useMemo(
    () => (Object.keys(combined).length ? combinedSettle(expenses.filter((e) => !e.deleted), group.simplifyDebts, ids, combined) : { transfers: s.transfers, inside: [] }),
    [combined, expenses, group.simplifyDebts, ids, s.transfers],
  );
  const cur = group.currency;
  const settleCur = group.settleCurrency || cur;
  const fx = useRate(settleCur, cur);
  const converting = settleCur !== cur;
  const ready = !converting || fx.rateOk;
  const m = (id: string) => members.find((x) => x.id === id);
  const nm = (id: string) => m(id)?.name ?? '?';
  const who = (id: string) => (id === me ? 'You' : nm(id));
  /** "Alice & Bruce" for a combined account, else the person's name */
  const accountName = (id: string, you = true) => {
    const people = homes.get(id);
    const name = you ? who : nm;
    if (!people) return name(id);
    const names = people.map(name);
    return names.slice(0, -1).join(', ') + ' & ' + names[names.length - 1];
  };
  const myAccount = me ? primaryOf(combined, me) : null;
  const inSettle = (groupMinor: number) => (converting && fx.rateOk ? toSettle(groupMinor, cur, settleCur, fx.rate) : groupMinor);
  const shownCur = converting && fx.rateOk ? settleCur : cur;

  const remind = async (from: string, to: string, amount: number) => {
    const msg = reminderText({ debtor: accountName(from, false), creditor: accountName(to, false), creditorIsMe: to === myAccount, amount: inSettle(amount), currency: shownCur, groupName: group.name, details: m(to)?.paymentDetails ?? [] });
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

  const isMine = (t: { from: string; to: string }) => t.from === myAccount || t.to === myAccount || t.from === me || t.to === me;
  const sorted = [...settle.transfers].sort((a, b) => Number(isMine(b)) - Number(isMine(a)));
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
      <CombinedCard
        homes={homes}
        name={(id) => accountName(id)}
        primaryName={who}
        onAdd={() => setCombining(true)}
        onSeparate={(primary) => {
          const next: Combined = { ...combined };
          for (const [id, p] of Object.entries(next)) if (p === primary) delete next[id];
          updateGroup(group.id, { combined: next }, me, `${me ? nm(me) : 'Someone'} separated ${accountName(primary, false)} for settling up`);
        }}
      />
      {me && !(m(me)?.paymentDetails?.length) && sorted.some((t) => t.to === me) && (
        <Link to="/settings#pay-me" className="mx-4 mb-3 flex min-h-12 items-center gap-3 rounded-2xl bg-sel px-4 py-3 font-semibold text-ink">
          <Wallet size={20} aria-hidden /> Add how people can pay you (PayNow, bank…)
        </Link>
      )}
      {!loaded ? (
        <SkeletonList rows={3} />
      ) : sorted.length === 0 && settle.inside.length === 0 ? (
        <EmptyState emoji="🎉" title="All settled up 🎉" body="Nobody owes anybody anything." />
      ) : (
        <ul className="space-y-3 px-4">
          {sorted.map((t) => {
            const mine = isMine(t);
            const details = detailsFor(m(t.to)?.paymentDetails, shownCur);
            return (
              <li key={t.from + t.to} className={cx('card p-4', mine && 'ring-2 ring-primary')}>
                {mine && <p className="mb-2 text-[12px] font-bold tracking-wide text-primary-text uppercase">Involves you</p>}
                <div className="flex items-center gap-2">
                  <span className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                    <Avatar member={m(t.from)} size={44} />
                    <span className="w-full font-semibold break-words">{accountName(t.from)}</span>
                  </span>
                  <span className="flex flex-col items-center">
                    <span className="money text-[24px] font-bold">{formatMoney(inSettle(t.amount), shownCur)}</span>
                    {converting && fx.rateOk && <span className="tabular text-[12px] text-ink2">= {formatMoney(t.amount, cur)}</span>}
                    <ArrowRight size={36} strokeWidth={2.5} aria-label="pays" className="text-primary-text" />
                    <span className="text-[12px] text-ink2">pays</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                    <Avatar member={m(t.to)} size={44} />
                    <span className="w-full font-semibold break-words">{accountName(t.to)}</span>
                  </span>
                </div>
                <p className="sr-only">
                  {accountName(t.from, false)} pays {accountName(t.to, false)} {formatMoney(inSettle(t.amount), shownCur)}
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
      {loaded && settle.inside.length > 0 && (
        <section className="px-4 pt-6" aria-labelledby="inside-h">
          <h2 id="inside-h" className="text-[17px] font-bold">Inside combined accounts</h2>
          <p className="mb-3 text-[13px] text-ink2">Once everyone else is paid, this is what's left between the people sharing an account. Sort it out between yourselves, or record it here.</p>
          <ul className="space-y-2">
            {settle.inside.map((t) => (
              <li key={'in' + t.from + t.to} className="card flex items-center gap-3 p-3">
                <Avatar member={m(t.from)} size={36} />
                <span className="min-w-0 flex-1 text-[15px]">
                  <b>{who(t.from)}</b> {t.from === me ? 'pay' : 'pays'} <b>{who(t.to) === 'You' ? 'you' : who(t.to)}</b>{' '}
                  <span className="tabular font-bold">{formatMoney(inSettle(t.amount), shownCur)}</span>
                </span>
                <Link to={payLink(t.from, t.to, t.amount)} aria-label={`Record payment: ${nm(t.from)} pays ${nm(t.to)}`} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-surface2 px-3 text-[14px] font-semibold">
                  <HandCoins size={16} aria-hidden /> Record
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      <div className="px-4 pt-6 text-center">
        <Link to={`/g/${group.id}/pay` + (converting && fx.rateOk ? `?cur=${settleCur}&rate=${fx.rate}` : '')} className="font-semibold text-primary-text underline">
          Record a different payment
        </Link>
      </div>
      <CombineSheet
        open={combining}
        onClose={() => setCombining(false)}
        members={members.filter((x) => x.active !== false && !combined[x.id] && !homes.has(x.id))}
        me={me}
        onSave={(primary, others) => {
          const next: Combined = { ...combined };
          for (const id of others) next[id] = primary;
          const names = [primary, ...others].map(nm);
          updateGroup(group.id, { combined: next }, me, `${me ? nm(me) : 'Someone'} combined ${names.slice(0, -1).join(', ')} & ${names[names.length - 1]} for settling up (${nm(primary)}'s account)`);
          toast(`Combined. ${nm(primary)} pays and gets paid for ${others.length === 1 ? nm(others[0]) : 'them'}.`);
        }}
      />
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

function CombinedCard({ homes, name, primaryName, onAdd, onSeparate }: { homes: Map<string, string[]>; name: (id: string) => string; primaryName: (id: string) => string; onAdd: () => void; onSeparate: (primary: string) => void }) {
  return (
    <div className="card mx-4 mb-3 p-4">
      <div className="flex items-center gap-3">
        <span className="flex-1">
          <span className="block font-semibold">Combined accounts</span>
          <span className="block text-[13px] text-ink2">For couples or families who pay as one. Their amounts are added together and one person pays or gets paid.</span>
        </span>
        <button type="button" onClick={onAdd} className="inline-flex min-h-11 shrink-0 items-center gap-1 rounded-full bg-surface2 px-4 font-semibold">
          <Link2 size={18} aria-hidden /> Combine
        </button>
      </div>
      {homes.size > 0 && (
        <ul className="mt-3 space-y-2">
          {[...homes.keys()].map((primary) => (
            <li key={primary} className="flex items-center gap-2 rounded-2xl bg-sel p-3">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{name(primary)}</span>
                <span className="block text-[13px] text-ink2">Settles through {primaryName(primary) === 'You' ? 'you' : primaryName(primary)}</span>
              </span>
              <button type="button" onClick={() => onSeparate(primary)} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[14px] font-semibold text-primary-text" aria-label={`Separate ${name(primary)}`}>
                <Unlink size={16} aria-hidden /> Separate
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CombineSheet({ open, onClose, members, me, onSave }: { open: boolean; onClose: () => void; members: Member[]; me: string | null; onSave: (primary: string, others: string[]) => void }) {
  const [picked, setPicked] = useState<string[]>([]);
  const [primary, setPrimary] = useState<string | null>(null);
  const close = () => {
    setPicked([]);
    setPrimary(null);
    onClose();
  };
  const main = primary && picked.includes(primary) ? primary : (picked[0] ?? null);
  const label = (x: Member) => (x.id === me ? `${x.name} (you)` : x.name);
  return (
    <Modal
      open={open}
      onClose={close}
      title="Combine accounts"
      footer={
        <Button
          block
          disabled={picked.length < 2 || !main}
          onClick={() => {
            onSave(main!, picked.filter((id) => id !== main));
            close();
          }}
        >
          Combine {picked.length >= 2 ? picked.length + ' people' : ''}
        </Button>
      }
    >
      {members.length < 2 ? (
        <p className="text-ink2">Everyone is already in a combined account. Separate one first to change it.</p>
      ) : (
        <>
          <p className="mb-2 font-semibold">Who shares an account?</p>
          <div className="flex flex-wrap gap-2">
            {members.map((x) => {
              const on = picked.includes(x.id);
              return (
                <button
                  key={x.id}
                  type="button"
                  aria-pressed={on}
                  onClick={() => setPicked((p) => (on ? p.filter((id) => id !== x.id) : [...p, x.id]))}
                  className={cx('inline-flex min-h-11 items-center gap-2 rounded-full py-1 pr-3 pl-1 text-[14px] font-semibold', on ? 'bg-sel text-ink ring-2 ring-primary' : 'bg-surface2 text-ink2')}
                >
                  <Avatar member={x} size={32} /> {label(x)}
                </button>
              );
            })}
          </div>
          {picked.length >= 2 && (
            <fieldset className="mt-5">
              <legend className="mb-1 font-semibold">Whose account do they use?</legend>
              <p className="mb-2 text-[13px] text-ink2">This person pays everyone else and gets paid, and their payment details are shown.</p>
              <div role="radiogroup" className="space-y-1">
                {picked.map((id) => {
                  const x = members.find((y) => y.id === id)!;
                  return (
                    <label key={id} className="flex min-h-11 items-center gap-3 rounded-2xl px-2">
                      <input type="radio" name="combine-primary" className="h-5 w-5 accent-[var(--c-primary)]" checked={main === id} onChange={() => setPrimary(id)} />
                      <Avatar member={x} size={32} />
                      <span className="font-semibold">{label(x)}</span>
                    </label>
                  );
                })}
              </div>
            </fieldset>
          )}
          <p className="mt-5 text-[13px] text-ink2">Only Settle up changes. Expenses and everyone's own balances stay as they are, and you can separate them again at any time.</p>
        </>
      )}
    </Modal>
  );
}
