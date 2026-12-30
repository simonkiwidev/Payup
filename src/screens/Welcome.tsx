import { useEffect, useState } from 'react';
import { prefs } from '../lib/prefs';
import { Button, inputCls } from '../components/ui';
import { CurrencyPicker } from '../components/pickers';
import { currencyName } from '../lib/currencies';
import { EmailSheet, GoogleLogo } from '../components/AccountCard';
import { useToast } from '../components/toast';
import { prepareGoogleSignIn, signInWithGoogle } from '../data/account';
import { auth } from '../lib/firebase';
import { PaymentDetailsEditor } from '../components/PaymentDetailsEditor';
import { saveMyPaymentDetails } from '../data/api';
import type { PaymentDetail } from '../lib/types';

export default function Welcome({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [emailOpen, setEmailOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState<'name' | 'pay' | 'who'>('name');
  const [cur, setCur] = useState(prefs.getDefaultCurrency());
  const [pickCur, setPickCur] = useState(false);
  const [details, setDetails] = useState<PaymentDetail[]>([]);
  const toast = useToast();
  useEffect(prepareGoogleSignIn, []);
  const finish = (r: Awaited<ReturnType<typeof signInWithGoogle>>) => {
    if (!r.ok) return toast(r.error, undefined, 'error');
    const u = auth.currentUser;
    toast('Signed in');
    const known = prefs.getName() || name.trim() || u?.displayName?.split(' ')[0];
    // never guess a name from the email address: ask
    if (!known) return setStep('who');
    prefs.setName(known);
    onDone();
  };
  if (step === 'who') {
    return (
      <div className="pt-safe flex min-h-full flex-col bg-primary">
        <form
          className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            prefs.setName(name);
            onDone();
          }}
        >
          <div className="card p-5">
            <label htmlFor="who-name" className="block text-[26px] leading-tight font-bold">
              What's your name?
            </label>
            <p className="mt-2 mb-4 text-ink2">You're signed in. Friends will see this name in your groups and bills.</p>
            <input id="who-name" autoFocus autoComplete="given-name" className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
            <Button type="submit" block className="mt-4" disabled={!name.trim()}>
              Continue
            </Button>
          </div>
        </form>
      </div>
    );
  }
  if (step === 'pay') {
    const finishPay = (save: boolean) => {
      if (save) saveMyPaymentDetails(details, []);
      prefs.setName(name);
      onDone();
    };
    const filled = details.some((d) => d.value.trim());
    return (
      <div className="pt-safe flex min-h-full flex-col bg-primary">
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-8">
          <div className="card p-5">
            <p className="text-[13px] font-bold tracking-wide text-ink2 uppercase">Optional</p>
            <h1 className="mt-1 text-[26px] leading-tight font-bold">How do friends pay you back, {name.trim()}?</h1>
            <p className="mt-2 mb-4 text-ink2">Add PayNow, Wise, a bank account or anything else. It's shown when someone settles up with you, so they don't have to ask. You can change it any time in Settings.</p>
            <PaymentDetailsEditor value={details} onChange={setDetails} />
            <div className="mt-5 flex flex-col gap-2">
              <Button block onClick={() => finishPay(true)} disabled={!filled}>
                Save and continue
              </Button>
              <Button block variant="ghost" onClick={() => finishPay(false)}>
                Skip for now
              </Button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="pt-safe flex min-h-full flex-col bg-primary text-white">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-10">
        <img src="/logo.png" alt="" width={96} height={96} className="mb-8 h-24 w-24 rounded-[26px] shadow-lg" />
        <h1 className="text-[40px] leading-tight font-bold">Welcome to PayUp</h1>
        <p className="mt-2 text-[17px] text-white/80">Split costs with friends. No ads, no sign-up, every feature free.</p>
        <form
          className="mt-10"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            prefs.setDefaultCurrency(cur);
            setStep('pay');
          }}
        >
          <label htmlFor="welcome-name" className="mb-2 block text-[17px] font-semibold">
            What's your name?
          </label>
          <input id="welcome-name" autoFocus autoComplete="given-name" className={inputCls + ' text-ink'} placeholder="e.g. Simon" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <p className="mt-2 text-[14px] text-white/80">Friends will see this name in your groups.</p>
          <button type="button" onClick={() => setPickCur(true)} className="mt-4 flex min-h-12 w-full items-center justify-between rounded-2xl bg-white/15 px-4 text-left ring-1 ring-white/40" aria-label={`My currency: ${cur}. Change`}>
            <span>
              <span className="block text-[13px] text-white/80">My currency</span>
              <b>{cur}</b> · {currencyName(cur)}
            </span>
            <span className="font-semibold underline">Change</span>
          </button>
          <Button type="submit" block className="mt-6 bg-surface !text-primary-text" disabled={!name.trim()}>
            Continue
          </Button>
        </form>
        <div className="mt-10 border-t border-white/30 pt-6">
          <p className="mb-3 text-[15px] font-semibold">Already use PayUp on another device?</p>
          <div className="flex flex-col gap-2">
            <Button
              block
              className="bg-surface !text-ink"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                finish(await signInWithGoogle([]));
                setBusy(false);
              }}
            >
              <GoogleLogo /> Sign in with Google
            </Button>
            <Button block className="bg-white/15 text-white ring-1 ring-white/50" onClick={() => setEmailOpen(true)}>
              Sign in with email
            </Button>
          </div>
        </div>
        <EmailSheet open={emailOpen} onClose={() => setEmailOpen(false)} memberships={[]} onDone={(r) => finish(r)} initialMode="signin" />
        <CurrencyPicker open={pickCur} value={cur} onClose={() => setPickCur(false)} onPick={(c) => setCur(c)} />
      </div>
    </div>
  );
}
