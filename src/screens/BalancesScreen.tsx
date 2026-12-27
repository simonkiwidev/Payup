import { ChevronRight } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { Avatar, Header, Screen, SkeletonList, balanceTone } from '../components/ui';
import { useSummary } from '../data/derive';
import { useGroupData } from '../data/store';
import { formatMoney } from '../lib/money';
import { toSettle } from '../lib/settle';
import { useRate } from '../lib/useRate';
import NotFound from './NotFound';

export default function BalancesScreen() {
  const { groupId } = useParams();
  const { group, members, expenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  const s = useSummary(group, members, expenses, me);
  const settleCur = group?.settleCurrency || group?.currency || 'SGD';
  const fx = useRate(settleCur, group?.currency ?? settleCur);
  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  const cur = group.currency;
  // show the same currency as Settle up, so the two screens add up the same way
  const converting = settleCur !== cur && fx.rateOk;
  const shown = (v: number) => (converting ? toSettle(v, cur, settleCur, fx.rate) : v);
  const shownCur = converting ? settleCur : cur;
  const rows = members
    .map((m) => ({ m, bal: s.balances.get(m.id) ?? 0 }))
    .filter((r) => r.m.active || r.bal !== 0)
    .sort((a, b) => b.bal - a.bal);
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.bal)));

  return (
    <Screen>
      <Header back={`/g/${group.id}`} title="Balances" subtitle={`${group.emoji} ${group.name}`} />
      <p className="px-5 pb-3 text-[14px] text-ink2">
        Bars to the <b>right (+)</b> are owed money. Bars to the <b>left (−)</b> owe money. Tap someone to see their expenses.
        {converting && ` Shown in ${settleCur}, the settle-up currency (expenses are in ${cur}).`}
      </p>
      {!loaded ? (
        <SkeletonList />
      ) : (
        <ul className="card mx-4 divide-y divide-line">
          {rows.map(({ m, bal }) => {
            const pct = (Math.abs(bal) / max) * 50;
            return (
              <li key={m.id}>
                <Link to={`/g/${group.id}?member=${m.id}`} className="block px-4 py-3" aria-label={`${m.name}: ${bal > 0 ? 'is owed' : bal < 0 ? 'owes' : 'settled up'} ${bal ? formatMoney(Math.abs(shown(bal)), shownCur) : ''}`}>
                  <div className="flex items-center gap-3">
                    <Avatar member={m} />
                    <span className="min-w-0 flex-1 truncate font-semibold">
                      {m.name}
                      {m.id === me && ' (you)'}
                    </span>
                    <span className={`text-right ${balanceTone(bal)}`}>
                      <span className="block text-[12px] font-semibold">{bal > 0 ? (m.id === me ? "you're owed" : 'is owed') : bal < 0 ? (m.id === me ? 'you owe' : 'owes') : 'settled up'}</span>
                      {bal !== 0 && <span className="tabular block font-bold">{formatMoney(shown(bal), shownCur, { sign: true })}</span>}
                      {bal !== 0 && converting && <span className="tabular block text-[12px] text-ink2">= {formatMoney(bal, cur, { sign: true })}</span>}
                    </span>
                    <ChevronRight size={18} className="text-ink2" aria-hidden />
                  </div>
                  <div className="relative mt-2 h-3" aria-hidden>
                    <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-ink2/50" />
                    {bal !== 0 && (
                      <div
                        className={bal > 0 ? 'absolute inset-y-0 rounded-r-[4px] bg-owed-bar' : 'absolute inset-y-0 rounded-l-[4px] bg-owe-bar'}
                        style={bal > 0 ? { left: 'calc(50% + 2px)', width: `calc(${pct}% - 2px)` } : { right: 'calc(50% + 2px)', width: `calc(${pct}% - 2px)` }}
                      />
                    )}
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Screen>
  );
}
