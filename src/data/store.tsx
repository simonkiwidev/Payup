import { onAuthStateChanged, signInAnonymously, type User } from 'firebase/auth';
import { collection, limit, onSnapshot, orderBy, query, where } from 'firebase/firestore';
import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { auth, db } from '../lib/firebase';
import type { Activity, Expense, Group, Member } from '../lib/types';
import { normaliseItemised } from '../lib/itemised';

export interface AccountInfo {
  isAnonymous: boolean;
  email: string | null;
  displayName: string | null;
  providers: string[];
  emailVerified: boolean;
}

export interface StoreState {
  uid: string | null;
  account: AccountInfo | null;
  authError: string | null;
  groupsLoaded: boolean;
  /** groups and bills I deleted for myself; opening the link again brings one back */
  hiddenIds: string[];
  /** signed in for the first time just now, so there are no groups to wait for */
  fresh: boolean;
  groups: Group[];
  members: Record<string, Member[]>;
  expenses: Record<string, Expense[]>;
  activity: Record<string, Activity[]>;
  loadedGroups: Record<string, boolean>;
}

const Ctx = createContext<StoreState | null>(null);

function sortMembers(ms: Member[]) {
  return ms.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.id.localeCompare(b.id));
}

/** After signing in from an anonymous start, the name and email can be on the Google part only. */
const accountOf = (u: User): AccountInfo => ({
  isAnonymous: u.isAnonymous,
  email: u.email ?? u.providerData.find((p) => p.email)?.email ?? null,
  displayName: u.displayName ?? u.providerData.find((p) => p.displayName)?.displayName ?? null,
  providers: u.providerData.map((p) => p.providerId),
  emailVerified: u.emailVerified,
});

export function StoreProvider({ children }: { children: ReactNode }) {
  const [uid, setUid] = useState<string | null>(null);
  const [account, setAccount] = useState<AccountInfo | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [groups, setGroups] = useState<Group[]>([]);
  const [groupsLoaded, setGroupsLoaded] = useState(false);
  const [hiddenIds, setHiddenIds] = useState<string[]>([]);
  const [fresh, setFresh] = useState(false);
  const [members, setMembers] = useState<Record<string, Member[]>>({});
  const [expenses, setExpenses] = useState<Record<string, Expense[]>>({});
  const [activity, setActivity] = useState<Record<string, Activity[]>>({});
  const [loadedGroups, setLoadedGroups] = useState<Record<string, boolean>>({});
  const subs = useRef(new Map<string, () => void>());

  // anonymous auth in the background
  useEffect(() => {
    // linking an anonymous user to Google/email keeps the uid but changes the profile
    const unsubUser = auth.onIdTokenChanged((u) => {
      if (u) setAccount(accountOf(u));
    });
    const unsubAuth = onAuthStateChanged(auth, (u) => {
      if (u) {
        setUid(u.uid);
        setAccount(accountOf(u));
        setAuthError(null);
      } else {
        setUid(null);
        setAccount(null);
        setGroups([]);
        setGroupsLoaded(false);
        signInAnonymously(auth).then(() => setFresh(true)).catch((e: { code?: string; message?: string }) => {
          setAuthError(e.code === 'auth/network-request-failed' ? 'offline' : (e.message ?? 'Sign-in failed'));
        });
      }
    });
    return () => {
      unsubUser();
      unsubAuth();
    };
  }, []);

  // retry sign-in when coming back online
  useEffect(() => {
    const on = () => {
      if (!auth.currentUser) signInAnonymously(auth).catch(() => undefined);
    };
    window.addEventListener('online', on);
    return () => window.removeEventListener('online', on);
  }, []);

  // groups I belong to
  useEffect(() => {
    if (!uid) return;
    const q = query(collection(db, 'groups'), where('memberUids', 'array-contains', uid));
    return onSnapshot(
      q,
      (snap) => {
        const gs = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Group, 'id'>) }));
        gs.sort((a, b) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
        const hidden = (g: Group) => Boolean(g.hiddenBy?.includes(uid));
        setGroups(gs.filter((g) => !hidden(g)));
        setHiddenIds(gs.filter(hidden).map((g) => g.id));
        setGroupsLoaded(true);
      },
      (err) => {
        console.error('groups listener', err);
        setGroupsLoaded(true);
      },
    );
  }, [uid]);

  // per-group listeners
  useEffect(() => {
    const ids = new Set(groups.map((g) => g.id));
    for (const [id, unsub] of subs.current) {
      if (!ids.has(id)) {
        unsub();
        subs.current.delete(id);
      }
    }
    for (const id of ids) {
      if (subs.current.has(id)) continue;
      const loaded = { m: false, e: false };
      const markLoaded = () => {
        if (loaded.m && loaded.e) setLoadedGroups((s) => (s[id] ? s : { ...s, [id]: true }));
      };
      // A listener that errors (e.g. permission-denied because a just-created or just-joined
      // group hasn't reached the server yet) is cancelled by Firestore, so re-subscribe with backoff.
      const resilient = (start: (onError: (e: unknown) => void) => () => void, label: string) => {
        let unsub: (() => void) | null = null;
        let timer: ReturnType<typeof setTimeout> | null = null;
        let tries = 0;
        let stopped = false;
        const run = () => {
          unsub = start((err) => {
            unsub?.();
            unsub = null;
            if (stopped) return;
            tries++;
            if (tries > 3) console.warn(label, id, err);
            timer = setTimeout(run, Math.min(30000, 500 * 2 ** Math.min(tries, 6)));
          });
        };
        run();
        return () => {
          stopped = true;
          if (timer) clearTimeout(timer);
          unsub?.();
        };
      };
      const u1 = resilient(
        (onError) =>
          onSnapshot(
            collection(db, 'groups', id, 'members'),
            (snap) => {
              setMembers((s) => ({ ...s, [id]: sortMembers(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Member, 'id'>) }))) }));
              loaded.m = true;
              markLoaded();
            },
            onError,
          ),
        'members listener',
      );
      const u2 = resilient(
        (onError) =>
          onSnapshot(
            collection(db, 'groups', id, 'expenses'),
            (snap) => {
              setExpenses((s) => ({ ...s, [id]: snap.docs.map((d) => normaliseItemised({ id: d.id, ...(d.data() as Omit<Expense, 'id'>) })) }));
              loaded.e = true;
              markLoaded();
            },
            onError,
          ),
        'expenses listener',
      );
      const u3 = resilient(
        (onError) =>
          onSnapshot(
            query(collection(db, 'groups', id, 'activity'), orderBy('createdAt', 'desc'), limit(150)),
            (snap) => setActivity((s) => ({ ...s, [id]: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Activity, 'id'>) })) })),
            onError,
          ),
        'activity listener',
      );
      subs.current.set(id, () => {
        u1();
        u2();
        u3();
      });
    }
  }, [groups]);

  useEffect(() => {
    const s = subs.current;
    return () => {
      for (const u of s.values()) u();
      s.clear();
    };
  }, []);

  const value = useMemo<StoreState>(
    () => ({ uid, account, authError, groups, groupsLoaded, hiddenIds, fresh, members, expenses, activity, loadedGroups }),
    [uid, account, authError, groups, groupsLoaded, hiddenIds, fresh, members, expenses, activity, loadedGroups],
  );
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore(): StoreState {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
}

/** The member this device has claimed in a group. */
export function myMemberId(members: Member[] | undefined, uid: string | null): string | null {
  if (!members || !uid) return null;
  return members.find((m) => m.claimedBy === uid)?.id ?? null;
}

export function useGroupData(groupId: string | undefined) {
  const s = useStore();
  const group = s.groups.find((g) => g.id === groupId) ?? null;
  const members = (groupId && s.members[groupId]) || [];
  const allExpenses = (groupId && s.expenses[groupId]) || [];
  const expenses = useMemo(() => allExpenses.filter((e) => !e.deleted), [allExpenses]);
  const me = myMemberId(members, s.uid);
  const loaded = Boolean(groupId && s.loadedGroups[groupId]);
  return { group, members, expenses, allExpenses, me, loaded, uid: s.uid, groupsLoaded: s.groupsLoaded };
}
