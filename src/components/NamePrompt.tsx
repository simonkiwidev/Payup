import { useState } from 'react';
import { renameMe } from '../data/api';
import { useStore } from '../data/store';
import { prefs } from '../lib/prefs';
import { usePrefs } from '../lib/usePrefs';
import { Button, Modal, inputCls } from './ui';

const ASKED = 'payup.nameAsked';

/** Earlier versions used the start of the email address as a name. Ask for a real one, once. */
export function NamePrompt() {
  const { account, uid, groups, members } = useStore();
  const { name } = usePrefs();
  const [typed, setTyped] = useState('');
  const [asked, setAsked] = useState(() => localStorage.getItem(ASKED) === '1');
  const guess = account?.email?.split('@')[0].toLowerCase() ?? '';
  const same = (n: string) => n.trim().toLowerCase() === guess;
  const shown = Boolean(guess) && !asked && (same(name) || groups.some((g) => (members[g.id] ?? []).some((m) => m.claimedBy === uid && same(m.name))));
  const close = () => {
    localStorage.setItem(ASKED, '1');
    setAsked(true);
  };
  const save = () => {
    const n = typed.trim();
    if (!n) return;
    renameMe(groups, members, [name, guess], n);
    prefs.setName(n);
    close();
  };
  return (
    <Modal open={shown} onClose={close} title="What's your name?">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <p className="mb-3 text-[15px] text-ink2">Friends currently see you as “{guess}”. Your real name will show in all your groups and bills.</p>
        <input className={inputCls} aria-label="Your name" autoComplete="given-name" placeholder="Your name" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={40} />
        <Button type="submit" block className="mt-4" disabled={!typed.trim()}>
          Save
        </Button>
      </form>
    </Modal>
  );
}
