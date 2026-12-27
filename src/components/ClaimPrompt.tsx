import { ListChecks } from 'lucide-react';
import { useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { myMemberId, useStore } from '../data/store';
import { needsMyClaim } from '../lib/itemised';
import { formatMoney } from '../lib/money';
import { Button, Modal } from './ui';

/** One pop-up per itemised bill asking me to tick what I had. "Later" hides it until the app is opened again. */
export function ClaimPrompt() {
  const store = useStore();
  const nav = useNavigate();
  const loc = useLocation();
  const [later, setLater] = useState<string[]>([]);

  const waiting = store.groups.flatMap((g) => {
    const members = store.members[g.id] ?? [];
    const me = myMemberId(members, store.uid);
    return (store.expenses[g.id] ?? [])
      .filter((e) => needsMyClaim(e, me) && !later.includes(e.itemised!.request!.id))
      .map((e) => ({ g, e, by: members.find((m) => m.id === e.itemised!.request!.by)?.name ?? 'Someone' }));
  });
  const first = waiting[0];
  // don't interrupt someone who is already ticking, or filling in a form
  const busy = /\/(claim|add|bill|edit|pay)(\/|$)/.test(loc.pathname) || loc.pathname.startsWith('/join/');
  if (!first || busy) return null;
  const { g, e, by } = first;
  const close = () => setLater((l) => [...l, e.itemised!.request!.id]);

  return (
    <Modal open onClose={close} title="What did you have?">
      <div className="flex items-start gap-3">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-sel text-primary-text" aria-hidden>
          <ListChecks size={24} />
        </span>
        <p className="text-[16px]">
          <b>{by}</b> added <b>“{e.description}”</b> ({formatMoney(e.amount, e.currency)}) in {g.emoji} {g.name}. Tick the items you had so it's split fairly.
        </p>
      </div>
      {waiting.length > 1 && <p className="mt-3 text-[14px] text-ink2">{waiting.length - 1} more bill{waiting.length > 2 ? 's are' : ' is'} waiting for you too.</p>}
      <div className="mt-5 flex flex-col gap-2">
        <Button
          block
          onClick={() => {
            close();
            nav(`/g/${g.id}/e/${e.id}/claim`);
          }}
        >
          Tick my items
        </Button>
        <Button variant="secondary" block onClick={close}>
          Later
        </Button>
      </div>
    </Modal>
  );
}
