import { Check, ClipboardPaste, Copy, Link2, Smartphone, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { isIOS, parseInvite } from '../lib/browserEnv';
import { Button, Modal, inputCls } from './ui';

function useCopy() {
  const [copied, setCopied] = useState(false);
  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
      return true;
    } catch {
      return false;
    }
  };
  return { copied, copy };
}

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ol className="space-y-2">
      {items.map((t, i) => (
        <li key={i} className="flex gap-3 text-[15px]">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-[14px] font-bold text-white" aria-hidden>
            {i + 1}
          </span>
          <span className="pt-0.5">{t}</span>
        </li>
      ))}
    </ol>
  );
}

function CopyLinkButton({ link }: { link: string }) {
  const { copied, copy } = useCopy();
  const [failed, setFailed] = useState(false);
  return (
    <>
      <Button block onClick={async () => setFailed(!(await copy(link)))}>
        {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />} {copied ? 'Link copied' : 'Copy link'}
      </Button>
      {failed && (
        <p className="mt-2 text-[13px] break-all text-ink2">
          Couldn't copy automatically. Press and hold to copy: <span className="select-all font-semibold text-ink">{link}</span>
        </p>
      )}
      <p className="sr-only" role="status">
        {copied ? 'Link copied' : ''}
      </p>
    </>
  );
}

/** Shown when an invite opens inside Messenger, Instagram, etc.: their browsers forget everything. */
export function InAppBrowserGate({ app, link, onContinue }: { app: string; link: string; onContinue: () => void }) {
  const ios = isIOS();
  const browser = ios ? 'Safari' : 'Chrome';
  return (
    <div className="px-4 pb-8">
      <h2 className="pt-2 text-[26px] leading-tight font-extrabold">This opened inside {app}</h2>
      <p className="mt-2 text-[16px] text-ink2">
        {app} has its own browser that doesn't remember PayUp, so you could end up set up twice. Open the link in the PayUp app or in {browser} instead.
      </p>

      <section className="card mt-5 space-y-4 p-4" aria-labelledby="have-app">
        <h3 id="have-app" className="flex items-center gap-2 text-[18px] font-bold">
          <Smartphone size={20} aria-hidden /> Have the PayUp app?
        </h3>
        <Steps items={['Tap Copy link below.', 'Open PayUp from your Home Screen.', <>Tap <b>Join</b> at the top, then <b>Paste</b>.</>]} />
        <CopyLinkButton link={link} />
      </section>

      <section className="card mt-4 space-y-4 p-4" aria-labelledby="no-app">
        <h3 id="no-app" className="text-[18px] font-bold">Don't have the app yet?</h3>
        <Steps
          items={
            ios
              ? [<>Tap the <b>•••</b> or share button in {app}.</>, <>Choose <b>Open in Safari</b> (or Open in browser).</>, 'In Safari, tap Share, then Add to Home Screen to get the app.']
              : [<>Tap the <b>⋮</b> menu in {app}.</>, <>Choose <b>Open in Chrome</b> (or Open in browser).</>, 'In Chrome, tap ⋮, then Add to Home screen or Install app.']
          }
        />
      </section>

      <button type="button" onClick={onContinue} className="mt-5 min-h-11 w-full text-center font-semibold text-primary-text underline">
        Continue here anyway
      </button>
    </div>
  );
}

/** Shown on an invite opened in Safari/Chrome: phones don't open links in installed web apps. */
export function OpenInAppHint({ link, onClose }: { link: string; onClose: () => void }) {
  const ios = isIOS();
  return (
    <aside className="card mx-4 mb-3 p-4" aria-labelledby="open-in-app">
      <div className="flex items-start gap-2">
        <h2 id="open-in-app" className="flex-1 text-[16px] font-bold">
          Have PayUp on your Home Screen?
        </h2>
        <button type="button" onClick={onClose} aria-label="Hide this tip" className="-mt-2 -mr-2 inline-flex h-11 w-11 items-center justify-center rounded-full">
          <X size={18} aria-hidden />
        </button>
      </div>
      <p className="mb-3 text-[14px] text-ink2">
        {ios ? 'iPhones open links in Safari, not in the app.' : 'Your phone opened this in the browser, not the app.'} To use the app instead, copy this link, open PayUp, tap <b>Join</b> and paste it. Otherwise just carry on here.
      </p>
      <CopyLinkButton link={link} />
    </aside>
  );
}

/** "Join" on the home screen: paste an invite link to open it inside the app. */
export function JoinWithLink({ open, onClose }: { open: boolean; onClose: () => void }) {
  const nav = useNavigate();
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const canPaste = typeof navigator !== 'undefined' && Boolean(navigator.clipboard?.readText);

  const go = (value: string) => {
    const inv = parseInvite(value);
    if (!inv) {
      setError("That doesn't look like a PayUp invite link. It should contain /join/.");
      return;
    }
    onClose();
    setText('');
    setError(null);
    nav(`/join/${inv.groupId}?code=${encodeURIComponent(inv.code)}`);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Join a group"
      footer={
        <Button block disabled={!text.trim()} onClick={() => go(text)}>
          <Link2 size={18} aria-hidden /> Join group
        </Button>
      }
    >
      <p className="mb-3 text-[15px] text-ink2">Paste the invite link someone sent you (from WhatsApp, Messenger, a text…).</p>
      {canPaste && (
        <Button
          variant="secondary"
          block
          className="mb-3"
          onClick={async () => {
            try {
              const clip = await navigator.clipboard.readText();
              setText(clip);
              if (parseInvite(clip)) go(clip);
              else setError("The copied text isn't a PayUp invite link. Copy the link again and retry.");
            } catch {
              setError('Paste it into the box below instead (press and hold, then Paste).');
            }
          }}
        >
          <ClipboardPaste size={18} aria-hidden /> Paste link
        </Button>
      )}
      <label className="block">
        <span className="mb-1 block text-[13px] font-semibold text-ink2">Invite link</span>
        <input
          className={inputCls}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setError(null);
          }}
          onKeyDown={(e) => e.key === 'Enter' && text.trim() && go(text)}
          placeholder="https://…/join/…"
          inputMode="url"
          autoCapitalize="off"
          autoCorrect="off"
        />
      </label>
      {error && (
        <p role="alert" className="mt-2 text-[14px] font-semibold">
          {error}
        </p>
      )}
    </Modal>
  );
}
