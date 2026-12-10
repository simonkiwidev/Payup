import { useState } from 'react';
import { prefs } from '../lib/prefs';
import { Button, inputCls } from '../components/ui';
import { EmailSheet, GoogleLogo } from '../components/AccountCard';
import { useToast } from '../components/toast';
import { signInWithGoogle } from '../data/account';
import { auth } from '../lib/firebase';

export default function Welcome({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState('');
  const [emailOpen, setEmailOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const finish = (r: Awaited<ReturnType<typeof signInWithGoogle>>) => {
    if (!r.ok) return toast(r.error, undefined, 'error');
    const u = auth.currentUser;
    if (!prefs.getName()) prefs.setName(name.trim() || u?.displayName?.split(' ')[0] || u?.email?.split('@')[0] || 'Me');
    toast('Signed in');
    onDone();
  };
  return (
    <div className="pt-safe flex min-h-full flex-col bg-primary text-white">
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-6 py-10">
        <img src="/logo.png" alt="" width={96} height={96} className="mb-8 h-24 w-24 rounded-[26px] shadow-lg" />
        <h1 className="text-[40px] leading-tight font-extrabold">Welcome to PayUp</h1>
        <p className="mt-2 text-[17px] text-blue-100">Split costs with friends. No ads, no sign-up, every feature free.</p>
        <form
          className="mt-10"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) return;
            prefs.setName(name);
            onDone();
          }}
        >
          <label htmlFor="welcome-name" className="mb-2 block text-[17px] font-semibold">
            What's your name?
          </label>
          <input id="welcome-name" autoFocus autoComplete="given-name" className={inputCls + ' text-ink'} placeholder="e.g. Simon" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
          <p className="mt-2 text-[14px] text-blue-100">Friends will see this name in your groups.</p>
          <Button type="submit" block className="mt-6 bg-white !text-primary" disabled={!name.trim()}>
            Get started
          </Button>
        </form>
        <div className="mt-10 border-t border-white/30 pt-6">
          <p className="mb-3 text-[15px] font-semibold">Already use PayUp on another device?</p>
          <div className="flex flex-col gap-2">
            <Button
              block
              className="bg-white !text-slate-900"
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
      </div>
    </div>
  );
}
