import { useMemo } from 'react';
import { useParams } from 'react-router-dom';
import { Header, Screen, SectionTitle, SkeletonList } from '../components/ui';
import { useGroupData } from '../data/store';
import { getCategory } from '../lib/categories';
import { formatMonthKey, monthKey } from '../lib/dates';
import { formatMoney } from '../lib/money';
import NotFound from './NotFound';

export default function TotalsScreen() {
  const { groupId } = useParams();
  const { group, members, expenses, me, loaded, groupsLoaded } = useGroupData(groupId);

  const t = useMemo(() => {
    const spend = expenses.filter((e) => e.kind === 'expense');
    let total = 0, myShare = 0, myPaid = 0;
    const byCat = new Map<string, number>();
    const byMonth = new Map<string, number>();
    for (const e of spend) {
      total += e.groupAmount;
      if (me) {
        myShare += e.splits.filter((s) => s.memberId === me).reduce((a, s) => a + s.amount, 0);
        myPaid += e.payers.filter((p) => p.memberId === me).reduce((a, p) => a + p.amount, 0);
      }
      byCat.set(e.category, (byCat.get(e.category) ?? 0) + e.groupAmount);
      const k = monthKey(e.date);
      byMonth.set(k, (byMonth.get(k) ?? 0) + e.groupAmount);
    }
    return {
      total, myShare, myPaid, count: spend.length,
      cats: [...byCat].sort((a, b) => b[1] - a[1]),
      months: [...byMonth].sort((a, b) => a[0].localeCompare(b[0])),
    };
  }, [expenses, me]);

  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  const cur = group.currency;
  void members;

  return (
    <Screen>
      <Header back={`/g/${group.id}`} title="Totals" subtitle={`${group.emoji} ${group.name}`} />
      {!loaded ? (
        <SkeletonList />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 px-4">
            <Stat label="Total group spending" value={formatMoney(t.total, cur)} sub={`${t.count} expense${t.count === 1 ? '' : 's'}`} wide />
            <Stat label="Your total share" value={formatMoney(t.myShare, cur)} />
            <Stat label="You paid" value={formatMoney(t.myPaid, cur)} />
          </div>
          <SectionTitle>Spending by category</SectionTitle>
          <BarList rows={t.cats.map(([id, v]) => ({ key: id, label: getCategory(id).label, value: v }))} currency={cur} />
          <SectionTitle>Spending by month</SectionTitle>
          <BarList rows={t.months.map(([k, v]) => ({ key: k, label: formatMonthKey(k), value: v }))} currency={cur} />
          <p className="px-5 pt-3 text-[13px] text-ink2">Payments between members aren’t counted as spending. Amounts in {cur}.</p>
        </>
      )}
    </Screen>
  );
}

function Stat({ label, value, sub, wide }: { label: string; value: string; sub?: string; wide?: boolean }) {
  return (
    <div className={`card p-4 ${wide ? 'col-span-2' : ''}`}>
      <p className="text-[13px] font-semibold text-ink2">{label}</p>
      <p className={`tabular font-extrabold ${wide ? 'text-[36px] leading-tight' : 'text-[22px]'}`}>{value}</p>
      {sub && <p className="text-[13px] text-ink2">{sub}</p>}
    </div>
  );
}

/** Single-series horizontal bars: label and value always printed, so the bar is only a visual aid. */
function BarList({ rows, currency }: { rows: { key: string; label: string; value: number }[]; currency: string }) {
  if (rows.length === 0) return <p className="px-5 text-ink2">Nothing yet.</p>;
  const max = Math.max(1, ...rows.map((r) => r.value));
  const total = rows.reduce((a, r) => a + r.value, 0) || 1;
  return (
    <ul className="card mx-4 space-y-3 p-4">
      {rows.map((r) => (
        <li key={r.key} title={`${r.label}: ${formatMoney(r.value, currency)} (${Math.round((r.value / total) * 100)}%)`}>
          <div className="flex items-baseline justify-between gap-2 text-[14px]">
            <span className="truncate font-semibold">{r.label}</span>
            <span className="tabular shrink-0">
              <b>{formatMoney(r.value, currency)}</b> <span className="text-ink2">· {Math.round((r.value / total) * 100)}%</span>
            </span>
          </div>
          <div className="mt-1 h-2.5 w-full" aria-hidden>
            <div className="h-full rounded-r-[4px] bg-owed-bar" style={{ width: `${Math.max(1, (r.value / max) * 100)}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}
