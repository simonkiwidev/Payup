import { CheckCircle2, Loader2, LogOut, Mail } from 'lucide-react';
import { useEffect, useState } from 'react';
import { createEmailAccount, prepareGoogleSignIn, resetPassword, signInWithEmail, signInWithGoogle, signOut, type Membership } from '../data/account';
import { myMemberId, useStore } from '../data/store';
import { useOnline } from './OfflineBanner';
import { useToast } from './toast';
import { Button, Confirm, Field, Modal, Segmented, inputCls } from './ui';

export function GoogleLogo() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 8 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

export function useMemberships(): Membership[] {
  const store = useStore();
  return store.groups.flatMap((g) => {
    const m = myMemberId(store.members[g.id], store.uid);
    return m ? [{ groupId: g.id, inviteCode: g.inviteCode, memberId: m }] : [];
  });
}

export function AccountCard() {
  const { account } = useStore();
  const toast = useToast();
  const online = useOnline();
  const memberships = useMemberships();
  const [busy, setBusy] = useState(false);
  const [emailOpen, setEmailOpen] = useState(false);
  const [confirmOut, setConfirmOut] = useState(false);
  const anonymous = account?.isAnonymous;
  useEffect(() => {
    if (anonymous) prepareGoogleSignIn();
  }, [anonymous]);

  const done = (r: Awaited<ReturnType<typeof signInWithGoogle>>, verb: string) => {
    if (!r.ok) return toast(r.error, undefined, 'error');
    if (r.failed) toast(`${verb}. ${r.failed} group${r.failed === 1 ? '' : 's'} couldn't be moved – try your recovery code.`, undefined, 'error');
    else toast(r.moved ? `${verb}. Moved ${r.moved} group${r.moved === 1 ? '' : 's'} to your account.` : verb);
  };

  if (!account) return null;

  if (!account.isAnonymous) {
    const viaGoogle = account.providers.includes('google.com');
    return (
      <div className="card mx-4 space-y-3 p-4">
        <div className="flex items-center gap-3">
          <CheckCircle2 size={28} className="shrink-0 text-owed" aria-hidden />
          <div className="min-w-0 flex-1">
            <p className="font-semibold">Signed in{viaGoogle ? ' with Google' : ' with email'}</p>
            <p className="truncate text-[14px] text-ink2">{account.email}</p>
          </div>
        </div>
        <p className="text-[14px] text-ink2">Sign in with the same account on any phone or computer to see all your groups as the same person.</p>
        {!viaGoogle && !account.emailVerified && <p className="text-[13px] text-ink2">We sent a link to confirm your email. It's optional, but it lets you reset your password.</p>}
        <Button variant="secondary" onClick={() => setConfirmOut(true)}>
          <LogOut size={18} aria-hidden /> Sign out
        </Button>
        <Confirm
          open={confirmOut}
          onClose={() => setConfirmOut(false)}
          title="Sign out?"
          confirmLabel="Sign out"
          body="Your groups stay safe in your account. This device will forget them until you sign in again."
          onConfirm={async () => {
            setConfirmOut(false);
            await signOut();
            toast('Signed out');
          }}
        />
      </div>
    );
  }

  return (
    <div className="card mx-4 space-y-3 p-4">
      <p className="font-semibold">Use PayUp on all your devices</p>
      <p className="text-[14px] text-ink2">
        You're using PayUp without an account, so your groups are tied to this device. Sign in to keep them safe and open them on any phone or computer. Your groups and expenses stay exactly as they are.
      </p>
      <div className="flex flex-col gap-2">
        <Button
          variant="secondary"
          disabled={busy || !online}
          onClick={async () => {
            setBusy(true);
            done(await signInWithGoogle(memberships), 'Signed in with Google');
            setBusy(false);
          }}
        >
          {busy ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <GoogleLogo />} Continue with Google
        </Button>
        <Button variant="secondary" disabled={busy || !online} onClick={() => setEmailOpen(true)}>
          <Mail size={18} aria-hidden /> Continue with email
        </Button>
        {!online && <p className="text-[13px] text-ink2">Signing in needs a connection.</p>}
      </div>
      <EmailSheet open={emailOpen} onClose={() => setEmailOpen(false)} memberships={memberships} onDone={done} />
    </div>
  );
}

export function EmailSheet({ open, onClose, memberships, onDone, initialMode = 'create' }: { open: boolean; onClose: () => void; memberships: Membership[]; onDone: (r: Awaited<ReturnType<typeof signInWithGoogle>>, verb: string) => void; initialMode?: 'create' | 'signin' }) {
  const toast = useToast();
  const [mode, setMode] = useState<'create' | 'signin'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const valid = /\S+@\S+\.\S+/.test(email) && password.length >= 6;

  const submit = async () => {
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    const r = mode === 'create' ? await createEmailAccount(email, password) : await signInWithEmail(email, password, memberships);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onDone(r, mode === 'create' ? 'Account created' : 'Signed in');
    setPassword('');
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Continue with email"
      footer={
        <Button block onClick={submit} disabled={!valid || busy}>
          {busy && <Loader2 size={18} className="animate-spin" aria-hidden />} {mode === 'create' ? 'Create account' : 'Sign in'}
        </Button>
      }
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <Segmented
          label="Account"
          value={mode}
          onChange={(m) => {
            setMode(m);
            setError(null);
          }}
          options={[
            { value: 'create', label: 'New account' },
            { value: 'signin', label: 'I have an account' },
          ]}
        />
        <Field label="Email">
          <input className={inputCls} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Password" hint={mode === 'create' ? 'At least 6 characters.' : undefined}>
          <input className={inputCls} type="password" autoComplete={mode === 'create' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && (
          <p role="alert" className="font-semibold text-owe">
            ⚠ {error}
          </p>
        )}
        {mode === 'signin' && (
          <button
            type="button"
            className="min-h-11 font-semibold text-primary-text underline"
            onClick={async () => {
              if (!/\S+@\S+\.\S+/.test(email)) return setError('Type your email above first.');
              const r = await resetPassword(email);
              if (r.ok) toast('Password reset email sent');
              else setError(r.error ?? 'Could not send the email.');
            }}
          >
            Forgot password?
          </button>
        )}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
