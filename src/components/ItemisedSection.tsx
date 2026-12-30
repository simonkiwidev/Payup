import { Check, ListChecks, Pencil, Send } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { sendClaimRequest, splitIntoLines } from '../data/api';
import { computeItemised, itemList } from '../lib/itemised';
import { formatMoney } from '../lib/money';
import type { Expense, Group, Member } from '../lib/types';
import { SplitLines } from './SplitLines';
import { AssignSheet } from './AssignSheet';
import { useToast } from './toast';
import { Avatar, Button, Modal, SectionTitle, cx } from './ui';

/** Items on an itemised bill, who ticked what, and asking people (again) to tick theirs. */
export function ItemisedSection({ group, members, e, me }: { group: Group; members: Member[]; e: Expense; me: string | null }) {
  const toast = useToast();
  const it = e.itemised!;
  const cur = e.currency;
  const res = computeItemised(it, e.payers.map((p) => ({ memberId: p.memberId, amount: p.origAmount ?? p.amount })));
  const nameOf = (id: string) => (id === me ? 'you' : (members.find((m) => m.id === id)?.name ?? '?'));
  const req = it.request;
  const waitingFor = req ? req.to.filter((m) => it.done?.[m] !== req.id) : [];
  const ticked = (m: string) => itemList(it).some((i) => (i.claims?.[m] ?? 0) > 0);
  const [asking, setAsking] = useState(false);
  const [assigning, setAssigning] = useState<string | null>(null);
  const others = it.people.filter((p) => p !== me);
  const [to, setTo] = useState<string[]>([]);

  const openAsk = () => {
    setTo(others.filter((p) => !ticked(p) || waitingFor.includes(p)));
    setAsking(true);
  };

  return (
    <>
      <SectionTitle>
        <span className="inline-flex items-center gap-2">
          <ListChecks size={16} aria-hidden /> Items
        </span>
      </SectionTitle>
      <div className="card mx-4 p-4">
        <ul className="divide-y divide-line">
          {itemList(it).map((item) => {
            const per = res.perItem[item.id];
            const who = Object.keys(per?.shares ?? {}).filter((m) => per.shares[m] && item.mode !== 'bill');
            return (
              <li key={item.id} className="relative flex items-start gap-3 py-2">
                {me && item.mode !== 'bill' && <button type="button" onClick={() => setAssigning(item.id)} className="absolute inset-0" aria-label={`Who had ${item.name}?`} />}
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{item.name}</span>
                  <span className="block text-[13px] text-ink2">
                    {item.mode === 'bill' ? '% of bill' : who.length ? who.map(nameOf).join(', ') : <b className="text-ink">Not claimed yet</b>}
                    {item.mode !== 'bill' && who.length > 0 && per.unclaimed > 0 && ` · ${formatMoney(per.unclaimed, cur)} not claimed`}
                  </span>
                  {me && item.mode !== 'bill' && (
                    <span className="relative inline-block">
                      <SplitLines name={item.name} amount={item.amount} currency={cur} onSplit={(n) => splitIntoLines(group, members, e, item.id, n, me)} className="text-primary-text" />
                    </span>
                  )}
                </span>
                <span className="tabular">{formatMoney(item.amount, cur)}</span>
                {me && item.mode !== 'bill' && <Pencil size={16} className="mt-1 shrink-0 text-ink2" aria-hidden />}
              </li>
            );
          })}
        </ul>
        {res.unclaimed > 0 && (
          <p className="mt-2 rounded-xl bg-surface2 p-2 text-[14px]">
            {formatMoney(res.unclaimed, cur)} not claimed yet: {it.unclaimed === 'everyone' ? 'split between everyone' : `${nameOf(e.payers[0]?.memberId)} ${e.payers[0]?.memberId === me ? 'are' : 'is'} covering it`} for now.
          </p>
        )}
        {req && waitingFor.length > 0 && <p className="mt-2 text-[14px] text-ink2">Waiting for {waitingFor.map(nameOf).join(', ')} to tick what they had.</p>}
        <div className="mt-3 flex flex-wrap gap-2">
          {me && (
            <Link to={`/g/${group.id}/e/${e.id}/claim`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary px-4 font-semibold text-white">
              <Check size={18} aria-hidden /> Tick what you had
            </Link>
          )}
          {others.length > 0 && (
            <Button variant="secondary" onClick={openAsk}>
              <Send size={16} aria-hidden /> {req ? 'Ask again' : 'Ask people'}
            </Button>
          )}
        </div>
      </div>

      {assigning && me && it.items[assigning] && <AssignSheet group={group} members={members} bill={e} item={it.items[assigning]} me={me} onClose={() => setAssigning(null)} />}

      <Modal
        open={asking}
        onClose={() => setAsking(false)}
        title="Ask people to tick what they had"
        footer={
          <Button
            block
            disabled={to.length === 0}
            onClick={() => {
              sendClaimRequest(group, members, e, to, me);
              setAsking(false);
              toast(`Asked ${to.map(nameOf).join(', ')}`);
            }}
          >
            <Send size={18} aria-hidden /> Send to {to.length} {to.length === 1 ? 'person' : 'people'}
          </Button>
        }
      >
        <p className="mb-3 text-[14px] text-ink2">They'll get one pop-up for this bill next time they open PayUp. Sending again replaces any earlier one.</p>
        <div className="mb-3 flex gap-2">
          <Button variant="secondary" onClick={() => setTo(others)}>Everyone</Button>
          <Button variant="secondary" onClick={() => setTo(others.filter((p) => !ticked(p)))}>Only who hasn't ticked</Button>
        </div>
        <ul className="divide-y divide-line">
          {others.map((p) => {
            const on = to.includes(p);
            const m = members.find((x) => x.id === p);
            return (
              <li key={p}>
                <button type="button" role="checkbox" aria-checked={on} onClick={() => setTo((t) => (on ? t.filter((x) => x !== p) : [...t, p]))} className="flex min-h-14 w-full items-center gap-3 text-left">
                  <Avatar member={m} />
                  <span className="flex-1">
                    <span className="block font-semibold">{m?.name}</span>
                    <span className="block text-[13px] text-ink2">{ticked(p) ? 'Has ticked items' : 'Nothing ticked yet'}</span>
                  </span>
                  <span className={cx('flex h-7 w-7 items-center justify-center rounded-lg border-2', on ? 'border-primary bg-primary text-white' : 'border-line')} aria-hidden>
                    {on && <Check size={16} />}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </Modal>
    </>
  );
}
