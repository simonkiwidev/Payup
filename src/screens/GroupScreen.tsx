import { BarChart3, Download, HandCoins, Plus, Scale, Search, Settings, Share2, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams, Navigate } from 'react-router-dom';
import { ExpenseRow } from '../components/ExpenseRow';
import { PullToRefresh, SwipeRow } from '../components/gestures';
import { useToast } from '../components/toast';
import { BalanceWords, EmptyState, Header, IconButton, Screen, Segmented, SkeletonList, cx, inputCls } from '../components/ui';
import { processRecurring, setExpenseDeleted } from '../data/api';
import { useSummary } from '../data/derive';
import { useGroupData } from '../data/store';
import { involvement } from '../lib/balances';
import { getCategory } from '../lib/categories';
import { buildCsv } from '../lib/csv';
import { formatMonthKey, monthKey } from '../lib/dates';
import { formatMoney, toDecimalString } from '../lib/money';
import { prefs } from '../lib/prefs';
import { shareFile, shareText } from '../lib/share';
import { APP_TIP } from '../lib/browserEnv';
import { usePrefs } from '../lib/usePrefs';
import { useRate } from '../lib/useRate';
import { toSettle } from '../lib/settle';
import NotFound from './NotFound';

export default function GroupScreen() {
  const { groupId } = useParams();
  const { group } = useGroupData(groupId);
  // a "Split a bill" has its own simpler page
  if (group?.kind === 'bill') return <Navigate to={`/b/${group.id}`} replace />;
  return <GroupPage />;
}

function GroupPage() {
  const { groupId } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const memberFilter = params.get('member');
  const { group, members, expenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  const summary = useSummary(group, members, expenses, me);
  const { meFilter } = usePrefs();
  const [searchOpen, setSearchOpen] = useState(false);
  const settleCur = group?.settleCurrency || group?.currency || 'SGD';
  const fx = useRate(settleCur, group?.currency ?? settleCur);
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
    let list = [...expenses];
    if (meFilter === 'me' && me) list = list.filter((e) => involvement(e, me).involved);
    if (memberFilter) list = list.filter((e) => involvement(e, memberFilter).involved);
    const s = q.trim().toLowerCase();
    if (s && group) {
      list = list.filter((e) => {
        const hay = [e.description, e.notes, getCategory(e.category).label, toDecimalString(e.amount, e.currency), toDecimalString(e.groupAmount, group.currency), formatMoney(e.amount, e.currency), e.currency]
          .join(' ')
          .toLowerCase();
        return hay.includes(s);
      });
    }
    list.sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    const groups: { key: string; items: typeof list }[] = [];
    for (const e of list) {
      const k = monthKey(e.date);
      const last = groups[groups.length - 1];
      if (last?.key === k) last.items.push(e);
      else groups.push({ key: k, items: [e] });
    }
    return groups;
  }, [expenses, meFilter, me, memberFilter, q, group]);

  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back="/" /><SkeletonList /></Screen>;

  const nameOf = (id: string) => members.find((m) => m.id === id)?.name ?? '?';
  const filterMember = memberFilter ? members.find((m) => m.id === memberFilter) : null;

  const shareLink = async () => {
    const link = `${location.origin}/join/${group.id}?code=${group.inviteCode}`;
    const r = await shareText(`${group.emoji} ${group.name} on PayUp: tap the link, pick your name, and see what you owe or are owed. ${APP_TIP}`, `${group.name} on PayUp`, link);
    if (r === 'copied') toast('Link copied – paste it in WhatsApp or any chat');
    else if (r === 'failed') toast("Couldn't share the link", undefined, 'error');
  };
  const notJoined = members.filter((m) => m.active && !m.claimedBy);

  const exportCsv = async () => {
    const csv = buildCsv(group, members, expenses);
    const safe = group.name.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '') || 'group';
    const r = await shareFile(csv, `PayUp-${safe}.csv`, 'text/csv');
    toast(r === 'shared' ? 'Exported' : 'CSV downloaded');
  };

  return (
    <Screen>
      <Header
        tint
        back="/"
        title={
          <span className="flex items-center gap-2">
            <span aria-hidden>{group.emoji}</span>
            {group.name}
          </span>
        }
        actions={
          <IconButton label="Group settings" onClick={() => nav(`/g/${group.id}/settings`)}>
            <Settings size={22} />
          </IconButton>
        }
      />
      <PullToRefresh onRefresh={() => processRecurring(group, expenses, members, me)}>
        <div className="mb-4 rounded-b-[32px] bg-sage px-4 pt-1 pb-4">
          <section className="card p-5" aria-label="Your balance">
            {!loaded ? (
              <div className="skeleton h-16 w-48" />
            ) : !me ? (
              <>
                <p className="font-semibold">Which one are you?</p>
                <p className="text-[14px] text-ink2">Pick your name so PayUp can show your balance.</p>
                <Link to={`/g/${group.id}/settings#members`} className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary-text underline">
                  Choose in group settings
                </Link>
              </>
            ) : (
              <>
                <BalanceWords amount={summary.myBalance} currency={group.currency} size="hero" />
                {settleCur !== group.currency && fx.rateOk && summary.myBalance !== 0 && (
                  <p className="mt-1 text-[15px] font-semibold text-ink2">≈ {formatMoney(Math.abs(toSettle(summary.myBalance, group.currency, settleCur, fx.rate)), settleCur)} in {settleCur}</p>
                )}
                {summary.myLines.length > 0 && (
                  <p className="mt-2 text-[14px] text-ink2">
                    {summary.myLines
                      .map((l) => (l.amount > 0 ? `${nameOf(l.memberId)} owes you ${formatMoney(l.amount, group.currency)}` : `You owe ${nameOf(l.memberId)} ${formatMoney(-l.amount, group.currency)}`))
                      .join(' · ')}
                  </p>
                )}
              </>
            )}
            <div className="mt-4 flex gap-2">
              <Link to={`/g/${group.id}/settle`} className="inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-primary font-semibold text-white">
                <HandCoins size={18} aria-hidden /> Settle up
              </Link>
              <Link to={`/g/${group.id}/balances`} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-full bg-surface px-5 font-semibold ring-1 ring-line">
                <Scale size={18} aria-hidden /> Balances
              </Link>
            </div>
          </section>
          <div className="no-scrollbar -mx-4 mt-3 flex gap-2 overflow-x-auto px-4">
            <button type="button" onClick={shareLink} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-surface/70 px-4 text-[14px] font-semibold">
              <Share2 size={16} aria-hidden /> Share
            </button>
            <ActionChip to={`/g/${group.id}/totals`} icon={<BarChart3 size={16} />} label="Totals" />
            <button type="button" onClick={exportCsv} className="inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full bg-surface/70 px-4 text-[14px] font-semibold">
              <Download size={16} aria-hidden /> Export
            </button>
          </div>
        </div>

        {loaded && notJoined.length > 0 && (
          <div className="card mx-4 mb-3 flex items-center gap-3 p-4">
            <Share2 size={22} className="shrink-0 text-primary-text" aria-hidden />
            <p className="flex-1 text-[14px]">
              <b>{listNames(notJoined.map((m) => m.name))}</b> {notJoined.length === 1 ? "hasn't" : "haven't"} opened this group yet. Send the link so they can see it from their side.
            </p>
            <button type="button" onClick={shareLink} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-primary px-4 font-semibold text-white">
              Share link
            </button>
          </div>
        )}

        <div className="flex items-center gap-2 px-4 pt-1 pb-2">
          <Segmented
            full
            label="Show expenses for"
            value={meFilter}
            onChange={(v) => prefs.setMeFilter(v)}
            options={[
              { value: 'me', label: 'Me' },
              { value: 'all', label: 'All' },
            ]}
          />
          <IconButton label={searchOpen ? 'Close search' : 'Search'} onClick={() => { setSearchOpen((s) => !s); setQ(''); }} className="bg-surface ring-1 ring-line">
            {searchOpen ? <X size={20} /> : <Search size={20} />}
          </IconButton>
        </div>
        {searchOpen && (
          <div className="px-4 pb-2">
            <input autoFocus type="search" className={inputCls} placeholder="Search description, notes, amount, category" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search expenses" />
          </div>
        )}
        {filterMember && (
          <div className="px-4 pb-2">
            <button type="button" onClick={() => { params.delete('member'); setParams(params, { replace: true }); }} className="inline-flex min-h-9 items-center gap-1 rounded-full bg-sel px-3 text-[14px] font-semibold text-ink">
              Showing {filterMember.name}'s expenses <X size={16} aria-label="clear filter" />
            </button>
          </div>
        )}

        {!loaded ? (
          <SkeletonList rows={5} />
        ) : expenses.length === 0 ? (
          <EmptyState emoji="🧾" title="No expenses yet" body="Tap + to add the first one." />
        ) : filtered.length === 0 ? (
          <EmptyState emoji="🔍" title={q ? 'No matches' : 'Nothing here for you'} body={q ? 'Try another word or amount.' : meFilter === 'me' ? 'Switch to All to see everyone’s expenses.' : undefined} />
        ) : (
          filtered.map((sec) => (
            <section key={sec.key} aria-label={formatMonthKey(sec.key)}>
              <h2 className="px-5 pt-4 pb-1.5 font-sans text-[13px] font-bold tracking-wider text-ink2 uppercase">{formatMonthKey(sec.key)}</h2>
              <ul className="card mx-3 divide-y divide-line overflow-hidden">
                {sec.items.map((e) => (
                  <li key={e.id}>
                    <SwipeRow
                      onDelete={() => {
                        setExpenseDeleted(group, members, e, true, me);
                        toast('Deleted', { label: 'Undo', run: () => setExpenseDeleted(group, members, e, false, me) });
                      }}
                    >
                      <ExpenseRow e={e} group={group} members={members} me={me} showTotal={meFilter === 'all'} />
                    </SwipeRow>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </PullToRefresh>
      <Link
        to={`/g/${group.id}/add`}
        aria-label="Add expense"
        className="fixed right-5 z-30 flex h-14 items-center gap-2 rounded-full bg-accent pr-6 pl-5 text-[16px] font-bold text-accent-ink shadow-lg shadow-amber-900/25 active:scale-95"
        style={{ bottom: 'calc(env(safe-area-inset-bottom) + 24px)' }}
      >
        <Plus size={24} strokeWidth={2.5} aria-hidden />
        <span aria-hidden>Add expense</span>
      </Link>
    </Screen>
  );
}

function ActionChip({ to, icon, label, primary }: { to: string; icon: React.ReactNode; label: string; primary?: boolean }) {
  return (
    <Link to={to} className={cx('inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-4 text-[14px] font-semibold', primary ? 'bg-primary text-white' : 'bg-surface/70')}>
      <span aria-hidden>{icon}</span>
      {label}
    </Link>
  );
}

function listNames(names: string[]) {
  if (names.length <= 2) return names.join(' and ');
  return `${names.slice(0, 2).join(', ')} and ${names.length - 2} more`;
}
