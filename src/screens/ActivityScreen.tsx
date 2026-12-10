import { ArrowRight, Edit3, MessageCircle, PlusCircle, RotateCcw, Settings2, Trash2, UserPlus } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { Link } from 'react-router-dom';
import { EmptyState, Header, Screen, SkeletonList, cx } from '../components/ui';
import { useStore } from '../data/store';
import { formatRelative } from '../lib/dates';
import { prefs } from '../lib/prefs';
import type { ActivityType } from '../lib/types';

const ICONS: Record<ActivityType, typeof PlusCircle> = {
  expense_added: PlusCircle,
  expense_edited: Edit3,
  expense_deleted: Trash2,
  expense_restored: RotateCcw,
  payment: ArrowRight,
  member_joined: UserPlus,
  comment: MessageCircle,
  group_edited: Settings2,
};

export default function ActivityScreen() {
  const store = useStore();
  const seenBefore = useRef(prefs.getActivitySeen());

  useEffect(() => {
    prefs.setActivitySeen(Date.now());
    return () => prefs.setActivitySeen(Date.now());
  }, []);

  const items = useMemo(() => {
    const all = store.groups.flatMap((g) => (store.activity[g.id] ?? []).map((a) => ({ a, g })));
    return all.sort((x, y) => y.a.createdAt - x.a.createdAt).slice(0, 300);
  }, [store.groups, store.activity]);

  const loading = !store.groupsLoaded || store.groups.some((g) => store.activity[g.id] === undefined);

  return (
    <Screen>
      <Header title="Activity" />
      {loading && items.length === 0 ? (
        <SkeletonList rows={6} />
      ) : items.length === 0 ? (
        <EmptyState emoji="📭" title="No activity yet" body="When anyone adds, edits or pays, it shows up here." />
      ) : (
        <ul className="card mx-4 divide-y divide-line overflow-hidden">
          {items.map(({ a, g }) => {
            const unread = a.createdAt > seenBefore.current && a.uid !== store.uid;
            const Icon = ICONS[a.type] ?? PlusCircle;
            const exists = a.expenseId && (store.expenses[g.id] ?? []).some((e) => e.id === a.expenseId);
            return (
              <li key={g.id + a.id}>
                <Link to={exists ? `/g/${g.id}/e/${a.expenseId}` : `/g/${g.id}`} className="flex min-h-16 items-start gap-3 px-4 py-3">
                  <span className="relative mt-0.5">
                    <span className="flex h-10 w-10 items-center justify-center rounded-[12px] bg-surface2 text-ink2" aria-hidden>
                      <Icon size={20} />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cx('block break-words', unread ? 'font-bold' : 'font-medium')}>
                      {a.summary} <span className="text-ink2">in {g.emoji} {g.name}</span>
                    </span>
                    <span className="block text-[13px] text-ink2">
                      {formatRelative(a.createdAt)}
                      {unread && <span className="font-bold text-primary-text"> · New</span>}
                    </span>
                  </span>
                  {unread && <span className="mt-2 h-3 w-3 shrink-0 rounded-full bg-primary" aria-label="unread" />}
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Screen>
  );
}
