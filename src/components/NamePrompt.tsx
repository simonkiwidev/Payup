import { useEffect, useState } from 'react';
import { renameMe } from '../data/api';
import { useStore } from '../data/store';
import { prefs } from '../lib/prefs';
import { usePrefs } from '../lib/usePrefs';
import { Button, Modal, inputCls } from './ui';

const LATER = 'payup.nameLater';

/** Change my name, everywhere I appear as `old`. */
export function NameDialog({ old, onClose }: { old: string; onClose: () => void }) {
  const { account, groups, members } = useStore();
  const { name } = usePrefs();
  const [typed, setTyped] = useState(account?.displayName?.split(' ')[0] ?? '');
  const save = () => {
    const n = typed.trim();
    if (!n) return;
    renameMe(groups, members, [name, old, account?.email?.split('@')[0] ?? ''], n);
    prefs.setName(n);
    onClose();
  };
  return (
    <Modal open onClose={onClose} title="What's your name?">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <p className="mb-3 text-[15px] text-ink2">Friends currently see you as “{old}”. Your new name will show in all your groups and bills.</p>
        <input className={inputCls} aria-label="Your name" autoComplete="given-name" placeholder="Your name" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={40} />
        <Button type="submit" block className="mt-4" disabled={!typed.trim()}>
          Save
        </Button>
      </form>
    </Modal>
  );
}

/** Earlier versions used the start of the email address as a name. Ask for a real one each time the app opens until there is one. */
export function NamePrompt() {
  const { account, groups, members } = useStore();
  const { name } = usePrefs();
  const [later, setLater] = useState(() => sessionStorage.getItem(LATER) === '1');
  const guess = account?.email?.split('@')[0] ?? '';
  const unnamed = Boolean(guess) && name.trim().toLowerCase() === guess.toLowerCase();
  // a real name is known: use it anywhere the old one was left behind, such as an unfinished bill
  useEffect(() => {
    if (guess && name && !unnamed) renameMe(groups, members, [guess], name);
  }, [guess, name, unnamed, groups, members]);
  if (!unnamed || later) return null;
  return (
    <NameDialog
      old={guess}
      onClose={() => {
        sessionStorage.setItem(LATER, '1');
        setLater(true);
      }}
    />
  );
}
