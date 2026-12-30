import { ChevronDown, ChevronRight, Link2, Plus, ReceiptText } from 'lucide-react';
import { billStatus, isBill, type BillStatus } from '../lib/quickBill';
import { DeleteSplit } from '../components/DeleteSplit';
import { JoinWithLink } from '../components/OpenInApp';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PullToRefresh, SwipeRow } from '../components/gestures';
import { Avatar, BalanceWords, Button, EmptyState, Header, Screen, Segmented, SkeletonList, balanceTone, cx } from '../components/ui';
import { summarize } from '../data/derive';
import { myMemberId, useStore } from '../data/store';
import { processRecurring } from '../data/api';
import { formatMoney } from '../lib/money';
import { ShieldCheck, X } from 'lucide-react';
import type { Group } from '../lib/types';

interface Row {
  group: Group;
  me: string | null;
  myBalance: number;
  lines: { memberId: string; name: string; amount: number }[];
  loaded: boolean;
}

export default function GroupsHome() {
  const store = useStore();
  const nav = useNavigate();
  const [view, setView] = useState<'groups' | 'people'>('groups');
  const [showArchived, setShowArchived] = useState(false);

  const rows: Row[] = useMemo(
    () =>
      store.groups.map((g) => {
        const members = store.members[g.id] ?? [];
        const me = myMemberId(members, store.uid);
        const s = summarize(g, members, store.expenses[g.id] ?? [], me);
        return {
          group: g,
          me,
          myBalance: s.myBalance,
          lines: s.myLines.map((l) => ({ ...l, name: members.find((m) => m.id === l.memberId)?.name ?? '?' })),
          loaded: Boolean(store.loadedGroups[g.id]),
        };
      }),
    [store.groups, store.members, store.expenses, store.uid, store.loadedGroups],
  );

  const groupRows = rows.filter((r) => !isBill(r.group));
  const active = groupRows.filter((r) => !r.group.archived);
  const archived = groupRows.filter((r) => r.group.archived);
  const [showPast, setShowPast] = useState(false);
  const bills = useMemo(
    () =>
      rows
        .filter((r) => isBill(r.group))
        .map((r) => ({ row: r, st: billStatus(store.members[r.group.id] ?? [], store.expenses[r.group.id] ?? []) }))
        .filter((b): b is { row: Row; st: BillStatus } => Boolean(b.st))
        .sort((a, b) => b.st.bill.createdAt - a.st.bill.createdAt),
    [rows, store.members, store.expenses],
  );
  const recentBills = bills.filter((b) => !b.st.done);
  const pastBills = bills.filter((b) => b.st.done);

  const totals = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of [...active, ...bills.map((b) => b.row)]) m.set(r.group.currency, (m.get(r.group.currency) ?? 0) + r.myBalance);
    return [...m];
  }, [active, bills]);

  const loading = !store.uid || !store.groupsLoaded;
  const [joining, setJoining] = useState(false);

  return (
    <Screen>
      <Header
        tint
        title="PayUp"
        actions={
          <>
            <Button variant="secondary" className="!min-h-10 !px-3" onClick={() => setJoining(true)} aria-label="Join a group with a link">
              <Link2 size={18} aria-hidden /> Join
            </Button>
            <Button className="!min-h-10 !px-4" onClick={() => nav('/new-group')}>
              <Plus size={18} aria-hidden /> New group
            </Button>
          </>
        }
      />
      <JoinWithLink open={joining} onClose={() => setJoining(false)} />
      <PullToRefresh
        onRefresh={async () => {
          for (const r of active) await processRecurring(r.group, store.expenses[r.group.id] ?? [], store.members[r.group.id] ?? [], r.me);
        }}
      >
        {store.authError && !store.uid && (
          <div className="card mx-4 mb-3 p-4 text-[15px]">
            {store.authError === 'offline' ? "You're offline. PayUp needs a connection the very first time it opens. Connect and it'll carry on." : store.authError}
          </div>
        )}
        {loading ? (
          <div className="px-4">
            <div className="-mx-4 mb-4 rounded-b-[32px] bg-sage px-4 pt-1 pb-4">
              <div className="skeleton h-28" />
            </div>
            <SkeletonList rows={3} />
          </div>
        ) : groupRows.length === 0 && bills.length === 0 ? (
          <>
            <div className="mb-3 h-6 rounded-b-[32px] bg-sage" aria-hidden />
            <SplitBillCard />
            <EmptyState
              emoji="👋"
              title="No groups yet"
              body="For a trip, your home or anything you share often, make a group. Got an invite link? Tap Join at the top and paste it."
              action={
                <Button variant="secondary" onClick={() => nav('/new-group')}>
                  <Plus size={18} aria-hidden /> Create a group
                </Button>
              }
            />
          </>
        ) : (
          <>
            <div className="mb-3 rounded-b-[32px] bg-sage pt-1 pb-4">
              <OverallCard totals={totals} />
            </div>
            <SignInNudge />
            <SplitBillCard />
            <div className="flex justify-center px-4 pt-4">
              <Segmented
                label="View"
                value={view}
                onChange={setView}
                options={[
                  { value: 'groups', label: 'Groups' },
                  { value: 'people', label: 'People' },
                ]}
              />
            </div>
            {view === 'groups' ? (
              <div className="space-y-3 px-4 pt-4">
                {recentBills.length > 0 && (
                  <>
                    <h2 className="px-1 pt-1 text-[17px] font-bold">Recent bills</h2>
                    {recentBills.map((b) => (
                      <BillCard key={b.row.group.id} row={b.row} st={b.st} />
                    ))}
                    {active.length > 0 && <h2 className="px-1 pt-3 text-[17px] font-bold">Groups</h2>}
                  </>
                )}
                {active.length === 0 && (
                  <p className="px-1 text-[14px] text-ink2">
                    No groups yet. <Link to="/new-group" className="font-semibold text-primary-text underline">Create a group</Link> for a trip or your home.
                  </p>
                )}
                {active.map((r) => (
                  <GroupCard key={r.group.id} row={r} />
                ))}
                {pastBills.length > 0 && (
                  <>
                    <button type="button" className="flex min-h-11 items-center gap-1 px-1 font-semibold text-ink2" onClick={() => setShowPast((s) => !s)} aria-expanded={showPast}>
                      {showPast ? <ChevronDown size={18} /> : <ChevronRight size={18} />} Past bills ({pastBills.length})
                    </button>
                    {showPast && pastBills.map((b) => <BillCard key={b.row.group.id} row={b.row} st={b.st} />)}
                  </>
                )}
                {archived.length > 0 && (
                  <>
                    <button type="button" className="flex min-h-11 items-center gap-1 px-1 font-semibold text-ink2" onClick={() => setShowArchived((s) => !s)} aria-expanded={showArchived}>
                      {showArchived ? <ChevronDown size={18} /> : <ChevronRight size={18} />} Archived groups ({archived.length})
                    </button>
                    {showArchived && archived.map((r) => <GroupCard key={r.group.id} row={r} />)}
                  </>
                )}
              </div>
            ) : (
              <PeopleView rows={rows} />
            )}
          </>
        )}
      </PullToRefresh>
    </Screen>
  );
}

function SplitBillCard() {
  return (
    <Link to="/split" className="mx-4 mb-3 flex items-center gap-4 rounded-[22px] bg-accent p-4 text-accent-ink shadow-sm active:scale-[0.99]">
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/40" aria-hidden>
        <ReceiptText size={26} />
      </span>
      <span className="flex-1">
        <span className="block font-display text-[20px] font-bold">Split a bill</span>
        <span className="block text-[14px]">Scan a receipt and send one link. Everyone ticks what they had. No group needed.</span>
      </span>
      <ChevronRight size={22} aria-hidden />
    </Link>
  );
}

function BillCard({ row, st }: { row: Row; st: BillStatus }) {
  const { group: g, me, myBalance } = row;
  const iPaid = st.payer === me;
  const mine = st.people.find((p) => p.id === me);
  const uid = useStore().uid;
  const [deleting, setDeleting] = useState(false);
  // a bill is deleted for everyone, so only whoever made or paid it can
  const canDelete = iPaid || g.createdBy === uid;
  const line = st.done
    ? 'Done: everyone has paid'
    : iPaid
      ? `${st.toConfirm ? `${st.toConfirm} payment${st.toConfirm === 1 ? '' : 's'} to confirm · ` : ''}${st.paidUp} of ${st.sharing} paid · ${st.itemsClaimed} of ${st.itemsTotal} items claimed`
      : mine && !mine.ticked
        ? 'Tick what you had'
        : mine && mine.owes === 0
          ? mine.pending ? 'Paid, not confirmed yet' : 'Paid and confirmed'
          : '';
  return (
    <>
    <SwipeRow className="rounded-[22px]" disabled={!canDelete} onDelete={() => setDeleting(true)}>
    <Link to={`/b/${g.id}`} className="card flex items-center gap-4 p-4 active:scale-[0.99]">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] bg-sel text-[28px]" aria-hidden>
        🧾
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-semibold">{st.bill.description}</span>
        <span className="block text-[13px] text-ink2">
          {formatMoney(st.bill.amount, st.bill.currency)} · {iPaid ? 'you paid' : 'bill'}
        </span>
        {myBalance !== 0 && (
          <span className={cx('block text-[15px] font-bold', balanceTone(myBalance))}>
            {myBalance > 0 ? "you're owed " : 'you owe '}
            <span className="tabular">{formatMoney(Math.abs(myBalance), g.currency)}</span>
          </span>
        )}
        {line && <span className="block text-[13px] text-ink2">{line}</span>}
      </span>
      <ChevronRight size={20} className="shrink-0 text-ink2" aria-hidden />
    </Link>
    </SwipeRow>
    <DeleteSplit group={g} open={deleting} onClose={() => setDeleting(false)} />
    </>
  );
}

function OverallCard({ totals }: { totals: [string, number][] }) {
  const nonZero = totals.filter(([, v]) => v !== 0);
  return (
    <div className="card mx-4 p-5">
      <p className="text-[13px] font-bold tracking-wide text-ink2 uppercase">Overall balance</p>
      {nonZero.length === 0 ? (
        <p className="money mt-1 text-[26px] font-bold text-muted">All settled up</p>
      ) : (
        <div className="mt-2 flex flex-wrap gap-x-8 gap-y-3">
          {nonZero.map(([cur, v]) => (
            <BalanceWords key={cur} amount={v} currency={cur} size="lg" />
          ))}
        </div>
      )}
    </div>
  );
}

function GroupCard({ row }: { row: Row }) {
  const { group: g, myBalance, lines, loaded } = row;
  const [deleting, setDeleting] = useState(false);
  return (
    <>
    <SwipeRow className="rounded-[22px]" onDelete={() => setDeleting(true)}>
    <Link to={`/g/${g.id}`} className="card flex items-center gap-4 p-4 active:scale-[0.99]">
      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[18px] text-[30px]" style={{ background: g.coverColor + '22', boxShadow: `inset 0 0 0 2px ${g.coverColor}` }} aria-hidden>
        {g.emoji || '💸'}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[17px] font-semibold">
          {g.name}
          {g.archived && <span className="ml-2 rounded-full bg-surface2 px-2 py-0.5 text-[12px] font-semibold text-ink2">Archived</span>}
        </span>
        {!loaded ? (
          <span className="skeleton mt-2 block h-4 w-32" />
        ) : (
          <>
            <span className={cx('block text-[13px] font-semibold', balanceTone(myBalance))}>
              {myBalance > 0 ? "you're owed" : myBalance < 0 ? 'you owe' : 'settled up'}
            </span>
            {myBalance !== 0 && <span className={cx('money block text-[26px] leading-tight font-bold', balanceTone(myBalance))}>{formatMoney(myBalance, g.currency, { sign: true })}</span>}
            {lines.slice(0, 2).map((l) => (
              <span key={l.memberId} className="block truncate text-[13px] text-ink2">
                {l.amount > 0 ? `${l.name} owes you ${formatMoney(l.amount, g.currency)}` : `you owe ${l.name} ${formatMoney(-l.amount, g.currency)}`}
              </span>
            ))}
          </>
        )}
      </span>
      <ChevronRight size={20} className="shrink-0 text-ink2" aria-hidden />
    </Link>
    </SwipeRow>
    <DeleteSplit group={g} open={deleting} onClose={() => setDeleting(false)} />
    </>
  );
}

function PeopleView({ rows }: { rows: Row[] }) {
  const store = useStore();
  const [open, setOpen] = useState<string | null>(null);
  const people = useMemo(() => {
    const map = new Map<string, { name: string; colorIndex: number; byGroup: { group: Group; amount: number }[] }>();
    for (const r of rows) {
      if (!r.me) continue;
      const members = store.members[r.group.id] ?? [];
      for (const m of members) {
        if (m.id === r.me) continue;
        const key = m.name.trim().toLowerCase();
        const entry = map.get(key) ?? { name: m.name.trim(), colorIndex: m.colorIndex, byGroup: [] };
        const amount = r.lines.find((l) => l.memberId === m.id)?.amount ?? 0;
        entry.byGroup.push({ group: r.group, amount });
        map.set(key, entry);
      }
    }
    return [...map.entries()]
      .map(([key, v]) => {
        const totals = new Map<string, number>();
        for (const b of v.byGroup) totals.set(b.group.currency, (totals.get(b.group.currency) ?? 0) + b.amount);
        return { key, ...v, totals: [...totals].filter(([, a]) => a !== 0) };
      })
      .sort((a, b) => (b.totals.length ? 1 : 0) - (a.totals.length ? 1 : 0) || a.name.localeCompare(b.name));
  }, [rows, store.members]);

  if (people.length === 0) return <EmptyState emoji="🧑‍🤝‍🧑" title="No people yet" body="People from your groups show up here, matched by name." />;
  return (
    <ul className="card mx-4 mt-4 divide-y divide-line overflow-hidden">
      {people.map((p) => (
        <li key={p.key}>
          <button type="button" className="flex min-h-16 w-full items-center gap-3 px-4 py-3 text-left" onClick={() => setOpen(open === p.key ? null : p.key)} aria-expanded={open === p.key}>
            <Avatar name={p.name} member={{ name: p.name, emoji: '', colorIndex: p.colorIndex }} size={40} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-semibold">{p.name}</span>
              <span className="block text-[13px] text-ink2">
                {p.byGroup.length} group{p.byGroup.length === 1 ? '' : 's'}
              </span>
            </span>
            <span className="text-right">
              {p.totals.length === 0 ? (
                <span className="text-[13px] font-semibold text-muted">settled up</span>
              ) : (
                p.totals.map(([cur, a]) => (
                  <span key={cur} className={cx('block', balanceTone(a))}>
                    <span className="block text-[12px] font-semibold">{a > 0 ? 'owes you' : 'you owe'}</span>
                    <span className="tabular block font-bold">{formatMoney(a, cur, { sign: true })}</span>
                  </span>
                ))
              )}
            </span>
            {open === p.key ? <ChevronDown size={18} aria-hidden /> : <ChevronRight size={18} aria-hidden />}
          </button>
          {open === p.key && (
            <ul className="bg-surface2 px-4 py-2">
              {p.byGroup.map((b) => (
                <li key={b.group.id}>
                  <Link to={`/g/${b.group.id}`} className="flex min-h-11 items-center gap-2 text-[14px]">
                    <span aria-hidden>{b.group.emoji}</span>
                    <span className="flex-1 truncate">{b.group.name}</span>
                    <span className={cx('tabular font-semibold', balanceTone(b.amount))}>
                      {b.amount > 0 ? `owes you ${formatMoney(b.amount, b.group.currency)}` : b.amount < 0 ? `you owe ${formatMoney(-b.amount, b.group.currency)}` : 'settled up'}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}

function SignInNudge() {
  const { account } = useStore();
  const [hidden, setHidden] = useState(() => localStorage.getItem('payup.hideSignInNudge') === '1');
  if (!account?.isAnonymous || hidden) return null;
  return (
    <div className="mx-4 mb-3 flex items-start gap-3 rounded-[20px] bg-sel p-4 text-ink">
      <ShieldCheck size={22} className="mt-0.5 shrink-0" aria-hidden />
      <Link to="/settings#account" className="flex-1 text-[15px] font-semibold">
        Sign in with Google or email to keep your groups safe and use them on any device.
        <span className="mt-1 block underline">Sign in</span>
      </Link>
      <button
        type="button"
        aria-label="Hide this"
        className="-mt-2 -mr-2 inline-flex min-h-11 min-w-11 items-center justify-center rounded-full"
        onClick={() => {
          localStorage.setItem('payup.hideSignInNudge', '1');
          setHidden(true);
        }}
      >
        <X size={18} aria-hidden />
      </button>
    </div>
  );
}
