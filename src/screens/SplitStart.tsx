import { Loader2 } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Header, Screen } from '../components/ui';
import { createQuickBill } from '../data/api';
import { useStore } from '../data/store';
import { prefs } from '../lib/prefs';

const DRAFT = 'payup.draftBill';
export const clearBillDraft = (groupId: string) => {
  if (localStorage.getItem(DRAFT) === groupId) localStorage.removeItem(DRAFT);
};

/** "Split a bill": make (or reuse) an empty bill and open the bill form on it. */
export default function SplitStart() {
  const store = useStore();
  const nav = useNavigate();
  const started = useRef(false);
  useEffect(() => {
    if (started.current || !store.uid || !store.groupsLoaded) return;
    const draft = localStorage.getItem(DRAFT);
    const reusable = draft && store.groups.some((g) => g.id === draft && g.kind === 'bill');
    if (reusable && !store.loadedGroups[draft]) return; // wait to see if it's still empty
    started.current = true;
    const empty = reusable && !(store.expenses[draft] ?? []).some((e) => !e.deleted);
    const id = empty ? draft : createQuickBill(prefs.getName(), prefs.getDefaultCurrency());
    localStorage.setItem(DRAFT, id);
    nav(`/g/${id}/bill`, { replace: true });
  }, [store.uid, store.groupsLoaded, store.groups, store.loadedGroups, store.expenses, nav]);
  return (
    <Screen>
      <Header back="/" title="Split a bill" />
      <p className="flex items-center justify-center gap-2 py-10 text-ink2">
        <Loader2 className="animate-spin" aria-hidden /> Getting a bill ready
      </p>
    </Screen>
  );
}
