import { ChevronRight, Copy, KeyRound, Loader2, Moon, Smartphone, Sun } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { CurrencyPicker } from '../components/pickers';
import { useToast } from '../components/toast';
import { Button, Field, Header, Modal, Screen, SectionTitle, Segmented, inputCls } from '../components/ui';
import { renameMe, restoreMembership, saveMyPaymentDetails } from '../data/api';
import { PaymentDetailsEditor } from '../components/PaymentDetailsEditor';
import { AccountCard } from '../components/AccountCard';
import type { PaymentDetail } from '../lib/types';
import { myMemberId, useStore } from '../data/store';
import { currencyName } from '../lib/currencies';
import { prefs, type Theme } from '../lib/prefs';
import { decodeRecovery, encodeRecovery } from '../lib/recovery';
import { usePrefs } from '../lib/usePrefs';

export default function SettingsScreen() {
  const p = usePrefs();
  const store = useStore();
  const toast = useToast();
  const [name, setName] = useState(p.name);
  const [pickCur, setPickCur] = useState(false);
  const [showCode, setShowCode] = useState(false);
  const [restoreOpen, setRestoreOpen] = useState(false);
  const [code, setCode] = useState('');
  const [restoring, setRestoring] = useState(false);
  const [payDetails, setPayDetails] = useState<PaymentDetail[]>(() => prefs.getPaymentDetails());
  const savedDetails = JSON.stringify(prefs.getPaymentDetails());
  useEffect(() => {
    if (location.hash === '#pay-me' || location.hash === '#account') document.getElementById(location.hash.slice(1))?.scrollIntoView({ block: 'start' });
  }, []);
  const myMembers = store.groups.flatMap((g) => {
    const mid = myMemberId(store.members[g.id], store.uid);
    return mid ? [{ groupId: g.id, memberId: mid }] : [];
  });

  const recovery = useMemo(() => {
    const map = { ...prefs.getRecoveryMap() };
    for (const g of store.groups) {
      const me = myMemberId(store.members[g.id], store.uid);
      if (me) map[g.id] = { c: g.inviteCode, m: me };
      else if (store.loadedGroups[g.id]) delete map[g.id];
    }
    return encodeRecovery(p.name, Object.entries(map).map(([g, v]) => ({ g, c: v.c, m: v.m })));
  }, [store.groups, store.members, store.uid, store.loadedGroups, p.name]);

  const restore = async () => {
    const d = decodeRecovery(code);
    if (!d) {
      toast('That code doesn’t look right', undefined, 'error');
      return;
    }
    setRestoring(true);
    let ok = 0;
    for (const e of d.entries) {
      try {
        await restoreMembership(e.g, e.c, e.m);
        ok++;
      } catch (err) {
        console.error(err);
      }
    }
    if (d.name && !prefs.getName()) prefs.setName(d.name);
    setRestoring(false);
    setRestoreOpen(false);
    setCode('');
    toast(ok === d.entries.length ? `Restored ${ok} group${ok === 1 ? '' : 's'}` : `Restored ${ok} of ${d.entries.length} groups`, undefined, ok === d.entries.length ? 'ok' : 'error');
  };

  return (
    <Screen>
      <Header title="Settings" />
      <SectionTitle>
        <span id="account" className="scroll-mt-20">Account</span>
      </SectionTitle>
      <AccountCard />
      <SectionTitle>You</SectionTitle>
      <div className="card mx-4 space-y-4 p-4">
        <Field label="My name" hint="Friends see this in your groups and bills.">
          <div className="flex gap-2">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            <Button variant="secondary" disabled={!name.trim() || name.trim() === p.name} onClick={() => { renameMe(store.groups, store.members, [p.name, store.account?.email?.split('@')[0] ?? ''], name); prefs.setName(name); toast('Saved'); }}>
              Save
            </Button>
          </div>
        </Field>
        <Field label="My currency" hint="New groups and bills start in this currency. Inside a group, expenses start in the group's own currency (you can change it on each one).">
          <button type="button" className={inputCls + ' flex items-center justify-between text-left'} onClick={() => setPickCur(true)}>
            <span>
              <b>{p.defaultCurrency}</b> · {currencyName(p.defaultCurrency)}
            </span>
            <span className="font-semibold text-primary-text">Change</span>
          </button>
        </Field>
        <div>
          <span className="mb-2 block text-[13px] font-semibold text-ink2">Appearance</span>
          <Segmented<Theme>
            label="Appearance"
            value={p.theme}
            onChange={(t) => prefs.setTheme(t)}
            options={[
              { value: 'system', label: <span className="inline-flex items-center gap-1"><Smartphone size={15} aria-hidden /> System</span> },
              { value: 'light', label: <span className="inline-flex items-center gap-1"><Sun size={15} aria-hidden /> Light</span> },
              { value: 'dark', label: <span className="inline-flex items-center gap-1"><Moon size={15} aria-hidden /> Dark</span> },
            ]}
          />
        </div>
      </div>

      <SectionTitle>
        <span id="pay-me" className="scroll-mt-20">How people can pay you</span>
      </SectionTitle>
      <div className="card mx-4 space-y-3 p-4">
        <p className="text-[14px] text-ink2">
          Shown on Settle up and added to reminders, so friends know where to send money. Pick a currency for each one (e.g. PayNow for SGD, a bank account for NZD) and PayUp shows the right one. Only people in your groups can see them.
        </p>
        <PaymentDetailsEditor value={payDetails} onChange={setPayDetails} />
        <Button
          block
          disabled={JSON.stringify(payDetails.filter((d) => d.value.trim())) === savedDetails}
          onClick={() => {
            saveMyPaymentDetails(payDetails, myMembers);
            setPayDetails(prefs.getPaymentDetails());
            toast(myMembers.length ? `Saved to ${myMembers.length} group${myMembers.length === 1 ? '' : 's'}` : 'Saved');
          }}
        >
          Save payment details
        </Button>
      </div>

      <SectionTitle>Who you are in each group</SectionTitle>
      <ul className="card mx-4 divide-y divide-line">
        {store.groups.length === 0 && <li className="p-4 text-ink2">No groups yet.</li>}
        {store.groups.map((g) => {
          const ms = store.members[g.id] ?? [];
          const me = ms.find((m) => m.id === myMemberId(ms, store.uid));
          return (
            <li key={g.id}>
              <Link to={`/g/${g.id}/settings#members`} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <span aria-hidden className="text-[22px]">{g.emoji}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{g.name}</span>
                  <span className={`block text-[13px] ${me ? 'text-ink2' : 'font-semibold text-owe'}`}>{me ? `This is me: ${me.name}` : '⚠ Not chosen – tap to pick'}</span>
                </span>
                <ChevronRight size={18} className="text-ink2" aria-hidden />
              </Link>
            </li>
          );
        })}
      </ul>

      <SectionTitle>Recovery code (without an account)</SectionTitle>
      <div className="card mx-4 space-y-3 p-4">
        <p className="text-[14px] text-ink2">
          Signing in (above) is the easiest way to use PayUp on several devices. If you'd rather not make an account, save this code somewhere safe and enter it on a new phone to get the same groups back as the same people.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setShowCode(true)}>
            <KeyRound size={18} aria-hidden /> Show recovery code
          </Button>
          <Button variant="secondary" onClick={() => setRestoreOpen(true)}>
            <Smartphone size={18} aria-hidden /> Enter a code
          </Button>
        </div>
      </div>

      <SectionTitle>About PayUp</SectionTitle>
      <div className="card mx-4 p-4 text-[14px] text-ink2">
        <p className="text-[17px] font-bold text-ink">PayUp v{__APP_VERSION__}</p>
        <p className="text-[13px]">Updated {new Date(__BUILD_TIME__).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
        <p className="mt-1">Split group expenses. No ads, no paywalls, no limits, no sign-up. Every feature is free.</p>
        <p className="mt-2">Exchange rates from frankfurter.app (European Central Bank) with open.er-api.com as a fallback.</p>
        <p className="mt-2">Designed to be colour-blind friendly: meaning is always shown with signs, words and arrows as well as colour.</p>
      </div>

      <CurrencyPicker open={pickCur} value={p.defaultCurrency} onClose={() => setPickCur(false)} onPick={(c) => prefs.setDefaultCurrency(c)} />
      <Modal open={showCode} onClose={() => setShowCode(false)} title="Your recovery code">
        <p className="mb-3 text-[14px] text-ink2">Anyone with this code can act as you in these groups. Keep it private.</p>
        <p className="rounded-2xl bg-surface2 p-3 font-mono text-[13px] break-all select-all">{recovery}</p>
        <Button
          className="mt-3"
          block
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(recovery);
              toast('Recovery code copied');
            } catch {
              toast('Select the code and copy it', undefined, 'error');
            }
          }}
        >
          <Copy size={18} aria-hidden /> Copy code
        </Button>
      </Modal>
      <Modal open={restoreOpen} onClose={() => setRestoreOpen(false)} title="Enter recovery code" footer={<Button block onClick={restore} disabled={!code.trim() || restoring}>{restoring ? <Loader2 className="animate-spin" size={18} aria-hidden /> : null} Restore my groups</Button>}>
        <p className="mb-3 text-[14px] text-ink2">Paste the code from your old phone. You need to be online.</p>
        <textarea className={inputCls + ' font-mono text-[13px]'} rows={5} value={code} onChange={(e) => setCode(e.target.value)} placeholder="PAYUP1-…" aria-label="Recovery code" />
      </Modal>
    </Screen>
  );
}
