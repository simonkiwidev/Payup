import { Check, Minus, Plus } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { SplitLines } from '../components/SplitLines';
import { useToast } from '../components/toast';
import { Avatar, Button, Header, Screen, SkeletonList, cx } from '../components/ui';
import { saveMyClaims, splitIntoLines } from '../data/api';
import { useGroupData } from '../data/store';
import { computeItemised, itemList, rememberClaimDone } from '../lib/itemised';
import { allocate, currencySymbol, formatMoney, parseMoney, toDecimalString } from '../lib/money';
import NotFound from './NotFound';

/** "What did you have?" – tick your items on an itemised bill. */
export default function ClaimScreen() {
  const { groupId, expenseId } = useParams();
  const { group, allExpenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  const e = allExpenses.find((x) => x.id === expenseId);
  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  if (!loaded) return <Screen><Header back /><SkeletonList /></Screen>;
  if (!e?.itemised) return <NotFound title="Bill not found" />;
  if (!me) return <NotFound title="Pick who you are in this group first" />;
  return <Claim key={e.id} groupId={group.id} expenseId={e.id} />;
}

function Claim({ groupId, expenseId }: { groupId: string; expenseId: string }) {
  const nav = useNavigate();
  const toast = useToast();
  const { group, members, allExpenses, me } = useGroupData(groupId);
  const g = group!;
  const e = allExpenses.find((x) => x.id === expenseId)!;
  const it = e.itemised!;
  const myId = me!;
  const cur = e.currency;
  const items = itemList(it);
  useEffect(() => {
    try {
      sessionStorage.setItem(`payup.sawTicks.${expenseId}`, '1');
    } catch {
      /* private mode */
    }
  }, [expenseId]);

  // my ticks, as edited here: item id → value string ('1' / shares / money)
  const [mine, setMine] = useState<Record<string, string>>(() =>
    Object.fromEntries(items.filter((i) => i.claims?.[myId]).map((i) => [i.id, i.mode === 'exact' ? toDecimalString(i.claims[myId], cur) : String(i.claims[myId])])),
  );

  const toValue = (id: string): number | null => {
    const item = it.items[id];
    const v = mine[id];
    if (!v) return null;
    const n = item.mode === 'exact' ? (parseMoney(v, cur) ?? 0) : Number(v.replace(',', '.'));
    return n > 0 ? n : null;
  };

  const preview = useMemo(() => {
    const copy = structuredClone(it);
    for (const item of Object.values(copy.items)) {
      const v = toValue(item.id);
      item.claims = { ...item.claims };
      if (v) item.claims[myId] = v;
      else delete item.claims[myId];
    }
    if (!copy.people.includes(myId)) copy.people = [...copy.people, myId];
    return computeItemised(copy, e.payers.map((p) => ({ memberId: p.memberId, amount: p.origAmount ?? p.amount })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [it, mine, myId, e.payers]);

  const nameOf = (id: string) => (id === myId ? 'You' : (members.find((m) => m.id === id)?.name ?? '?'));
  const by = it.request?.by ? nameOf(it.request.by) : nameOf(e.createdBy);

  const done = () => {
    const changes: Record<string, number | null> = {};
    for (const item of items) {
      if (item.mode === 'bill') continue;
      const v = toValue(item.id);
      if ((item.claims?.[myId] ?? null) !== v) changes[item.id] = v;
    }
    saveMyClaims(g, members, e, myId, changes, true);
    if (it.request) rememberClaimDone(it.request.id, myId);
    toast(`Saved. Your share: ${formatMoney(preview.totals[myId] ?? 0, cur)}`);
    nav(g.kind === 'bill' ? `/b/${g.id}` : `/g/${g.id}/e/${e.id}`, { replace: true });
  };

  return (
    <Screen className="anim-sheet">
      <Header back={g.kind === 'bill' ? `/b/${g.id}` : true} title="What did you have?" subtitle={`${e.description} · ${g.name}`} />
      <div className="space-y-3 px-4 pb-32">
        <p className="text-[15px] text-ink2">
          {by === 'You' ? 'Tick' : `${by} added this bill. Tick`} the items you had. If you shared something, tick it too and it'll be split with the others who ticked it.
        </p>
        <ul className="space-y-2">
          {items.map((item) => {
            const others = Object.entries(item.claims ?? {}).filter(([m, v]) => m !== myId && v > 0).map(([m]) => m);
            const on = Boolean(toValue(item.id)) || (item.mode !== 'equal' && mine[item.id] !== undefined);
            if (item.mode === 'bill') {
              return (
                <li key={item.id} className="flex items-center gap-3 rounded-2xl bg-surface2 px-4 py-3 text-[15px]">
                  <span className="flex-1">
                    <span className="block font-semibold">{item.name}</span>
                    <span className="block text-[13px] text-ink2">% of bill: added in proportion to what you had</span>
                  </span>
                  <span className="tabular">{formatMoney(item.amount, cur)}</span>
                </li>
              );
            }
            // after a nudge, items nobody has ticked stand out
            const left = Boolean(it.nudgedAt) && !on && others.length === 0;
            return (
              <li key={item.id} className={cx('card p-3', on && '!border-primary !bg-primary text-white', left && '!border-2 !border-accent')}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => setMine((s) => {
                    const c = { ...s };
                    if (on) delete c[item.id];
                    else if (item.mode === 'percent') c[item.id] = String(Math.max(0, Math.round((100 - others.reduce((a, m) => a + item.claims[m], 0)) * 100) / 100) || '');
                    else c[item.id] = item.mode === 'exact' ? '' : '1';
                    return c;
                  })}
                  className="flex min-h-12 w-full items-center gap-3 text-left"
                >
                  <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2', on ? 'border-white bg-white text-primary' : 'border-ink2')} aria-hidden>
                    {on && <Check size={22} strokeWidth={3.5} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    {left && <span className="mb-1 inline-block rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold tracking-wider text-accent-ink uppercase">Not claimed</span>}
                    <span className="block font-semibold">{item.name}</span>
                    <span className={cx('block text-[13px]', on ? 'text-white/85' : 'text-ink2')}>
                      {others.length ? `Also ticked by ${others.map(nameOf).join(', ')}` : 'Nobody else has ticked this'}
                    </span>
                  </span>
                  <span className="tabular font-semibold">{formatMoney(item.amount, cur)}</span>
                </button>
                <SplitLines
                  name={item.name}
                  amount={item.amount}
                  currency={cur}
                  className={cx('ml-11', !on && 'text-primary-text')}
                  onSplit={(n) => {
                    const lines = splitIntoLines(g, members, e, item.id, n, myId);
                    // ticked already: stay ticked on every line, so my share doesn't change by itself
                    const v = toValue(item.id);
                    if (v === null) return;
                    const parts = allocate(v, lines.map(() => 1));
                    setMine((s) => ({ ...s, ...Object.fromEntries(lines.map((l, k) => [l.id, item.mode === 'exact' ? toDecimalString(parts[k], cur) : s[item.id]])) }));
                  }}
                />
                {on && item.mode === 'shares' && (
                  <div className="mt-2 flex items-center gap-2 pl-11 text-[14px]">
                    My shares:
                    <button type="button" aria-label="Fewer shares" className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface2 text-ink" onClick={() => setMine((s) => ({ ...s, [item.id]: String(Math.max(1, Number(s[item.id] || 1) - 1)) }))}>
                      <Minus size={16} aria-hidden />
                    </button>
                    <span className="w-6 text-center font-bold tabular">{mine[item.id] || 1}</span>
                    <button type="button" aria-label="More shares" className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-surface2 text-ink" onClick={() => setMine((s) => ({ ...s, [item.id]: String(Number(s[item.id] || 1) + 1) }))}>
                      <Plus size={16} aria-hidden />
                    </button>
                  </div>
                )}
                {on && item.mode === 'percent' && (
                  <label className="mt-2 flex items-center gap-2 pl-11 text-[14px]">
                    My part:
                    <input className="w-20 rounded-xl bg-surface2 px-2 py-2 text-right font-semibold text-ink tabular outline-none" inputMode="decimal" aria-label={`My percent of ${item.name}`} placeholder="0" value={mine[item.id] ?? ''} onChange={(ev) => setMine((s) => ({ ...s, [item.id]: ev.target.value.replace(/[^\d.,]/g, '') }))} /> %
                  </label>
                )}
                {on && item.mode === 'exact' && (
                  <label className="mt-2 flex items-center gap-2 pl-11 text-[14px]">
                    My part: {currencySymbol(cur).trim()}
                    <input className="w-24 rounded-xl bg-surface2 text-ink px-2 py-2 text-right font-semibold tabular outline-none" inputMode="decimal" aria-label={`My part of ${item.name}`} placeholder="0.00" value={mine[item.id] ?? ''} onChange={(ev) => setMine((s) => ({ ...s, [item.id]: ev.target.value.replace(/[^\d.,]/g, '') }))} />
                  </label>
                )}
              </li>
            );
          })}
        </ul>
      </div>
      <div className="pb-safe fixed inset-x-0 bottom-0 z-30 mx-auto max-w-xl border-t border-line bg-surface px-4 pt-3">
        <div className="mb-2 flex items-center gap-3">
          <Avatar member={members.find((m) => m.id === myId)} size={32} />
          <p className="flex-1 text-[15px]">
            Your share <span className="text-ink2">(incl. tax and service)</span>
          </p>
          <p className="tabular text-[20px] font-extrabold">{formatMoney(preview.totals[myId] ?? 0, cur)}</p>
        </div>
        <Button block onClick={done} className="mb-3">
          <Check size={18} aria-hidden /> Done
        </Button>
      </div>
    </Screen>
  );
}
