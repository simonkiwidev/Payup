import { Check, ChevronRight, Loader2, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useOnline } from '../components/OfflineBanner';
import { Avatar, Button, EmptyState, Header, Screen, SkeletonList, cx, inputCls } from '../components/ui';
import { addMember, claimMember, joinGroup, refreshConnection, restoreMyCopy } from '../data/api';
import { useGroupData, useStore } from '../data/store';
import type { Member } from '../lib/types';
import { prefs } from '../lib/prefs';
import { formatMoney } from '../lib/money';
import { billStatus } from '../lib/quickBill';
import { InAppBrowserGate, OpenInAppHint } from '../components/OpenInApp';
import { inAppBrowser, isIOS, isStandalone } from '../lib/browserEnv';

/** The names already there. Ones someone added for a friend, and nobody has taken yet, stand out. */
function PickName({ people, onPick }: { people: Member[]; onPick: (id: string) => void }) {
  const waiting = people.filter((m) => !m.claimedBy);
  const taken = people.filter((m) => m.claimedBy);
  return (
    <>
      {waiting.length > 0 && (
        <div className="rounded-[22px] bg-accent p-3 text-accent-ink">
          <p className="px-1 pb-2 text-[17px] font-bold">
            A friend already added {waiting.length === 1 ? 'this name' : 'these names'}. {waiting.length === 1 ? 'Is it you?' : 'Is one of them you?'}
          </p>
          <ul className="space-y-2">
            {waiting.map((m) => (
              <li key={m.id}>
                <button type="button" onClick={() => onPick(m.id)} className="flex min-h-16 w-full items-center gap-3 rounded-2xl bg-surface px-3 py-2 text-left text-ink">
                  <Avatar member={m} size={44} />
                  <span className="min-w-0 flex-1 text-[20px] font-extrabold break-words">{m.name}</span>
                  <span className="inline-flex min-h-10 shrink-0 items-center gap-1 rounded-full bg-primary px-4 font-semibold text-white">
                    <Check size={16} aria-hidden /> That's me
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {taken.length > 0 && (
        <ul className={cx('card divide-y divide-line overflow-hidden', waiting.length > 0 && 'mt-3')}>
          {taken.map((m) => (
            <li key={m.id}>
              <button type="button" onClick={() => onPick(m.id)} className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left">
                <Avatar member={m} size={36} />
                <span className="flex-1">
                  <span className="block font-semibold">{m.name}</span>
                  <span className="block text-[13px] text-ink2">Already opened on another phone</span>
                </span>
                <ChevronRight size={20} className="text-ink2" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function JoinScreen() {
  const { groupId } = useParams();
  const [params] = useSearchParams();
  const code = params.get('code') ?? '';
  // a "Split a bill" link: it should just work, wherever it was opened (even inside Messenger)
  const billLinkMode = params.get('bill') === '1';
  const nav = useNavigate();
  const online = useOnline();
  const store = useStore();
  const { group, members, allExpenses, me, loaded } = useGroupData(groupId);
  const [error, setError] = useState<string | null>(null);
  const [newName, setNewName] = useState(prefs.getName());
  const [justPicked, setJustPicked] = useState(false);
  const tried = useRef(false);
  const hidden = store.hiddenIds.includes(groupId ?? '');
  const alreadyMember = store.groups.some((g) => g.id === groupId);

  // Phones open links in a browser, never in the installed web app. Steer people back to the app.
  const app = inAppBrowser();
  const standalone = isStandalone();
  const [gateOff, setGateOff] = useState(() => sessionStorage.getItem('payup.inAppOk') === '1');
  const gated = Boolean(app) && !standalone && !gateOff && !alreadyMember && !billLinkMode;
  const [hintOff, setHintOff] = useState(false);
  const mobile = isIOS() || /Android/i.test(navigator.userAgent);
  const showHint = !app && !standalone && mobile && !hintOff && !billLinkMode;
  const link = window.location.href;
  const hint = showHint ? <OpenInAppHint link={link} onClose={() => setHintOff(true)} /> : null;

  useEffect(() => {
    if (gated || !store.uid || !(store.groupsLoaded || store.fresh) || alreadyMember || tried.current || !groupId || !online) return;
    tried.current = true;
    (hidden ? restoreMyCopy(groupId) : joinGroup(groupId, code)).catch((e: { code?: string; message?: string }) => {
      console.error(e);
      setError(e?.code === 'permission-denied' || e?.code === 'not-found' ? 'This invite link is invalid or has expired. Ask for a new one.' : "Couldn't join right now. Check your connection and try again.");
      tried.current = false;
    });
  }, [gated, store.uid, store.groupsLoaded, store.fresh, alreadyMember, hidden, groupId, code, online]);

  // Phones sometimes leave a connection hanging. Rather than sit there, start a new one and
  // offer a reload.
  const waiting = !error && !gated && online && Boolean(code) && !(group && loaded);
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!waiting) return;
    const retry = () => {
      setSlow(true);
      refreshConnection().catch(() => {});
    };
    const first = setTimeout(retry, 7000);
    // then rarely: a slow phone signal needs time to finish, not constant restarts
    const later = setInterval(retry, 25000);
    return () => {
      clearTimeout(first);
      clearInterval(later);
    };
  }, [waiting]);

  if (!code) return <Screen><Header back="/" /><EmptyState emoji="🔗" title="Invite link incomplete" body="The link is missing its code. Ask your friend to share it again." /></Screen>;
  if (gated && app) {
    return (
      <Screen>
        <Header back="/" title="Open in PayUp" />
        <InAppBrowserGate
          app={app}
          link={link}
          onContinue={() => {
            sessionStorage.setItem('payup.inAppOk', '1');
            setGateOff(true);
          }}
        />
      </Screen>
    );
  }
  if (error) return <Screen><Header back="/" /><EmptyState emoji="🔒" title="Can't join" body={error} action={<Button onClick={() => { setError(null); }}>Try again</Button>} /></Screen>;
  if (!online && !alreadyMember) return <Screen><Header back="/" /><EmptyState emoji="📡" title="You're offline" body="Joining a group needs a connection. Connect and this page will carry on." /></Screen>;

  if (!group || !loaded) {
    return (
      <Screen>
        <Header back="/" title={billLinkMode ? 'Opening the bill…' : 'Joining group…'} />
        {hint}
        {billLinkMode && params.get('t') && <p className="px-5 pt-2 text-[17px] font-semibold">{params.get('by') ? `${params.get('by')} is splitting ` : ''}{params.get('t')}</p>}
        <div className="flex items-center justify-center gap-2 py-6 text-ink2">
          <Loader2 className="animate-spin" aria-hidden /> {billLinkMode ? 'Opening the bill' : 'Opening the invite'}
        </div>
        {slow ? (
          <div className="px-5 text-center">
            <p className="mb-3 text-ink2">This is taking longer than usual. Still trying…</p>
            <Button variant="secondary" onClick={() => window.location.reload()}>Reload</Button>
          </div>
        ) : (
          <SkeletonList rows={3} />
        )}
      </Screen>
    );
  }

  const isBillGroup = group.kind === 'bill';
  const home = isBillGroup ? `/b/${group.id}` : `/g/${group.id}`;
  if (me && isBillGroup) return <Navigate to={home} replace state={{ joined: justPicked }} />;
  if (me) {
    const m = members.find((x) => x.id === me)!;
    return (
      <Screen>
        <Header back="/" title={`${group.emoji} ${group.name}`} />
        <EmptyState emoji="✅" title={`You're in as ${m.name}`} action={<Link to={`/g/${group.id}`} className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 font-semibold text-white">Open group</Link>} body="You can change who you are in group settings." />
      </Screen>
    );
  }

  const pick = (memberId: string) => {
    if (!prefs.getName()) prefs.setName(members.find((m) => m.id === memberId)?.name ?? '');
    claimMember(group, members, memberId, true);
    // on a bill, wait until the name is linked to this phone (a moment) before opening it
    if (isBillGroup) setJustPicked(true);
    else nav(home, { replace: true });
  };
  const join = (name: string) => {
    if (!name.trim()) return;
    // typed a name that's already on the bill and nobody has taken: that's them
    const there = isBillGroup && members.find((m) => m.active && !m.claimedBy && m.name.trim().toLowerCase() === name.trim().toLowerCase());
    if (there) return pick(there.id);
    if (!prefs.getName()) prefs.setName(name);
    addMember(group.id, name, members.length, null, true);
    // on a bill, wait until the name is linked to this phone (a moment) before opening it
    if (isBillGroup) setJustPicked(true);
    else nav(home, { replace: true });
  };

  if (isBillGroup) {
    const st = billStatus(members, allExpenses);
    const payer = members.find((m) => (st ? m.id === st.payer : m.claimedBy === group.createdBy));
    const people = members.filter((m) => m.active && m.id !== payer?.id);
    const bill = st?.bill;
    return (
      <Screen className="anim-sheet">
        <Header back="/" title={`🧾 ${group.name}`} />
        {bill && <p className="money px-5 pt-1 text-[36px] font-bold">{formatMoney(bill.amount, bill.currency)}</p>}
        <p className="px-5 pt-2 text-[17px] text-ink2">{payer ? `${payer.name} paid` : 'Someone paid'} and is splitting it. Tick what you had and see what you owe. No app or account needed.</p>
        {people.length > 0 && (
          <div className="px-4 pt-5">
            <h2 className="mb-2 px-1 text-[22px] font-bold">Who are you?</h2>
            <PickName people={people} onPick={pick} />
          </div>
        )}
        <form
          className="card mx-4 mt-4 p-4"
          onSubmit={(e) => {
            e.preventDefault();
            join(newName);
          }}
        >
          <label htmlFor="bill-name" className="mb-2 block text-[18px] font-bold">
            {people.length ? 'Not one of these? Type your name' : "What's your name?"}
          </label>
          <div className="flex gap-2">
            <input id="bill-name" autoFocus={people.length === 0} autoComplete="given-name" className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Your name" maxLength={40} />
            <Button type="submit" disabled={!newName.trim()}>
              Continue
            </Button>
          </div>
        </form>
      </Screen>
    );
  }

  return (
    <Screen className="anim-sheet">
      <Header back="/" title={`${group.emoji} ${group.name}`} subtitle={`${members.filter((m) => m.active).length} members`} />
      {hint}
      <h2 className="px-5 pt-2 text-[26px] font-bold">Which one are you?</h2>
      <p className="px-5 pb-3 text-ink2">Tap your name to see the group from your side: what you owe, what you're owed and every expense. No account needed.</p>
      <div className="px-4">
        <PickName people={members.filter((m) => m.active)} onPick={pick} />
      </div>
      <form
        className="card mx-4 mt-4 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          join(newName);
        }}
      >
        <p className="mb-2 font-semibold">I'm new here</p>
        <div className="flex gap-2">
          <input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Your name" aria-label="Your name" maxLength={40} />
          <Button type="submit" disabled={!newName.trim()}>
            <UserPlus size={18} aria-hidden /> Join
          </Button>
        </div>
      </form>
    </Screen>
  );
}
