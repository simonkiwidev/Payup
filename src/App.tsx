import { useEffect, useMemo, useRef, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { OfflineBanner } from './components/OfflineBanner';
import { TabBar } from './components/TabBar';
import { ToastProvider } from './components/toast';
import { processRecurring } from './data/api';
import { myMemberId, StoreProvider, useStore } from './data/store';
import { firebaseConfigured } from './lib/firebase';
import { applyTheme } from './lib/prefs';
import { usePrefs } from './lib/usePrefs';
import ActivityScreen from './screens/ActivityScreen';
import BalancesScreen from './screens/BalancesScreen';
import ExpenseDetail from './screens/ExpenseDetail';
import ExpenseForm from './screens/ExpenseForm';
import GroupScreen from './screens/GroupScreen';
import GroupSettings from './screens/GroupSettings';
import GroupsHome from './screens/GroupsHome';
import JoinScreen from './screens/JoinScreen';
import BillForm from './screens/BillForm';
import ClaimScreen from './screens/ClaimScreen';
import { ClaimPrompt } from './components/ClaimPrompt';
import SplitStart from './screens/SplitStart';
import QuickBillScreen from './screens/QuickBillScreen';
import NewGroup from './screens/NewGroup';
import NotFound from './screens/NotFound';
import PaymentForm from './screens/PaymentForm';
import SettingsScreen from './screens/SettingsScreen';
import SettleUp from './screens/SettleUp';
import SetupNeeded from './screens/SetupNeeded';
import TotalsScreen from './screens/TotalsScreen';
import Welcome from './screens/Welcome';

export default function App() {
  if (!firebaseConfigured) return <SetupNeeded />;
  return (
    <StoreProvider>
      <ToastProvider>
        <Shell />
      </ToastProvider>
    </StoreProvider>
  );
}

function Shell() {
  const loc = useLocation();
  const { name, theme } = usePrefs();
  const store = useStore();
  const [, force] = useState(0);

  useEffect(() => {
    applyTheme(theme);
    if (theme !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const on = () => applyTheme('system');
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [theme]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [loc.pathname]);

  // recurring expenses: once per group per app open, after its data has loaded
  const ranRecurring = useRef(new Set<string>());
  useEffect(() => {
    for (const g of store.groups) {
      if (ranRecurring.current.has(g.id) || !store.loadedGroups[g.id] || g.archived) continue;
      ranRecurring.current.add(g.id);
      const members = store.members[g.id] ?? [];
      void processRecurring(g, store.expenses[g.id] ?? [], members, myMemberId(members, store.uid));
    }
  }, [store.groups, store.loadedGroups, store.expenses, store.members, store.uid]);

  const unread = useUnreadCount();

  // a group link goes straight to "Which one are you?"; the name comes from who they pick
  if (!name && !loc.pathname.startsWith('/join/')) return <Welcome onDone={() => force((n) => n + 1)} />;

  const tabRoot = loc.pathname === '/' || loc.pathname === '/activity' || loc.pathname === '/settings';

  return (
    <>
      <OfflineBanner />
      <main>
        <Routes>
          <Route path="/" element={<GroupsHome />} />
          <Route path="/activity" element={<ActivityScreen />} />
          <Route path="/settings" element={<SettingsScreen />} />
          <Route path="/new-group" element={<NewGroup />} />
          <Route path="/join/:groupId" element={<JoinScreen />} />
          <Route path="/split" element={<SplitStart />} />
          <Route path="/b/:groupId" element={<QuickBillScreen />} />
          <Route path="/g/:groupId" element={<GroupScreen />} />
          <Route path="/g/:groupId/settings" element={<GroupSettings />} />
          <Route path="/g/:groupId/add" element={<ExpenseForm />} />
          <Route path="/g/:groupId/e/:expenseId" element={<ExpenseDetail />} />
          <Route path="/g/:groupId/e/:expenseId/edit" element={<ExpenseForm />} />
          <Route path="/g/:groupId/bill" element={<BillForm />} />
          <Route path="/g/:groupId/bill/:expenseId" element={<BillForm />} />
          <Route path="/g/:groupId/e/:expenseId/claim" element={<ClaimScreen />} />
          <Route path="/g/:groupId/settle" element={<SettleUp />} />
          <Route path="/g/:groupId/pay" element={<PaymentForm />} />
          <Route path="/g/:groupId/pay/:expenseId" element={<PaymentForm />} />
          <Route path="/g/:groupId/balances" element={<BalancesScreen />} />
          <Route path="/g/:groupId/totals" element={<TotalsScreen />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </main>
      {tabRoot && <TabBar unread={loc.pathname === '/activity' ? 0 : unread} />}
      <ClaimPrompt />
    </>
  );
}

function useUnreadCount() {
  const store = useStore();
  const { activitySeen } = usePrefs();
  return useMemo(() => {
    let n = 0;
    for (const g of store.groups) for (const a of store.activity[g.id] ?? []) if (a.createdAt > activitySeen && a.uid !== store.uid) n++;
    return n;
  }, [store.groups, store.activity, store.uid, activitySeen]);
}

