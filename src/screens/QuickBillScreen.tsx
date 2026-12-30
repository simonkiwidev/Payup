import { AlertTriangle, BellRing, Check, CheckCircle2, Clock, Copy, Trash2, HandCoins, ListChecks, Pencil, Share2, Undo2, UserPlus, Wallet } from 'lucide-react';
import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { DeleteSplit } from '../components/DeleteSplit';
import { AssignSheet } from '../components/AssignSheet';
import { useToast } from '../components/toast';
import { Avatar, Button, EmptyState, Header, IconButton, Modal, Screen, SectionTitle, SkeletonList, cx, inputCls } from '../components/ui';
import { PayDetailList } from '../components/PayDetailList';
import { addMember, confirmPayments, flagItem, nudgeBill, recordBillPayment, setExpenseDeleted, saveMyClaims } from '../data/api';
import { useGroupData } from '../data/store';
import { formatLongDate } from '../lib/dates';
import { computeItemised, itemList } from '../lib/itemised';
import { formatMoney } from '../lib/money';
import { billLink, billStatus, nudgeText } from '../lib/quickBill';
import { detailsFor } from '../lib/settle';
import { shareText } from '../lib/share';
import type { Expense } from '../lib/types';
import NotFound from './NotFound';

function sawTickList(billId: string) {
  try {
    return sessionStorage.getItem(`payup.sawTicks.${billId}`) === '1';
  } catch {
    return true;
  }
}

/** The page for a standalone "Split a bill", for the person who paid and for everyone they sent it to. */
export default function QuickBillScreen() {
  const { groupId } = useParams();
  const [params] = useSearchParams();
  const joined = Boolean((useLocation().state as { joined?: boolean } | null)?.joined);
  const nav = useNavigate();
  const [deleting, setDeleting] = useState(false);
  const [assigning, setAssigning] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState('');
  const toast = useToast();
  const { group, members, allExpenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back="/" /><SkeletonList /></Screen>;
  if (group.kind !== 'bill') return <Navigate to={`/g/${group.id}`} replace />;
  if (!loaded) return <Screen><Header back="/" title="Bill" /><SkeletonList /></Screen>;

  // not on this bill yet (or this name was opened on another phone): choose who you are
  if (!me) return <Navigate to={`/join/${group.id}?code=${group.inviteCode}&bill=1`} replace />;

  const st = billStatus(members, allExpenses);
  if (!st) {
    // (just after saving, the bill can take a moment to arrive, so don't bounce anywhere)
    const mine = members.find((m) => m.id === me)?.claimedBy === group.createdBy;
    return (
      <Screen>
        <Header back="/" title="Bill" />
        <EmptyState
          emoji="🧾"
          title={mine ? 'No items yet' : "This bill isn't ready yet"}
          body={mine ? 'Add the items from the receipt, then send the link.' : "The person who paid hasn't added the items. Check back in a moment."}
          action={mine ? <Link to={`/g/${group.id}/bill`} className="inline-flex min-h-11 items-center rounded-full bg-primary px-5 font-semibold text-white">Add items</Link> : undefined}
        />
      </Screen>
    );
  }

  const { bill, payer } = st;
  const it = bill.itemised!;
  const cur = bill.currency;
  const iPaid = me === payer;
  const nm = (id: string) => members.find((m) => m.id === id)?.name ?? '?';
  const who = (id: string) => (id === me ? 'You' : nm(id));
  const mine = st.people.find((p) => p.id === me);
  // someone who hasn't ticked yet goes straight to the list, the first time
  if (!iPaid && mine && (!mine.ticked || joined) && !sawTickList(bill.id)) return <Navigate to={`/g/${group.id}/e/${bill.id}/claim`} replace />;
  const res = computeItemised(it, bill.payers.map((p) => ({ memberId: p.memberId, amount: p.origAmount ?? p.amount })));
  const details = detailsFor(members.find((m) => m.id === payer)?.paymentDetails, cur);
  const link = billLink(location.origin, group, bill, nm(payer));
  const payments = (from: string) => allExpenses.filter((e) => e.kind === 'payment' && !e.deleted && e.payers[0]?.memberId === from && e.splits[0]?.memberId === payer).sort((a, b) => b.createdAt - a.createdAt);

  const share = async () => {
    const r = await shareText(`${nm(payer)} paid for ${bill.description} (${formatMoney(bill.amount, cur)}). Tap to tick what you had and see your share:`, `Split: ${bill.description}`, link);
    if (r === 'copied') toast('Link copied – paste it in your group chat');
    else if (r === 'failed') toast("Couldn't share the link", undefined, 'error');
  };
  const copy = async (text: string, what = 'Copied') => {
    try {
      await navigator.clipboard.writeText(text);
      toast(what);
    } catch {
      toast("Couldn't copy", undefined, 'error');
    }
  };
  const pay = (from: string, amount: number) => {
    const e = recordBillPayment(group, members, from, payer, amount, me);
    toast(from === me ? `Marked as paid. ${nm(payer)} will confirm it` : `Confirmed: ${nm(from)} paid you`, { label: 'Undo', run: () => setExpenseDeleted(group, members, e, true, me) });
  };
  const confirm = (from: string) => {
    confirmPayments(group, members, payments(from).filter((e) => e.confirmed === false), me);
    toast(`Confirmed: ${nm(from)} paid you`);
  };
  const undoPay = (from: string) => {
    const last = payments(from)[0];
    if (last) {
      setExpenseDeleted(group, members, last, true, me);
      toast('Payment removed');
    }
  };
  // tap an item to tick or untick it for myself
  const tick = (itemId: string) => {
    const item = it.items[itemId];
    let v: number | null = null;
    if (!(item.claims?.[me!] > 0)) {
      const others = Object.values(item.claims ?? {}).reduce((a, x) => a + x, 0);
      v = item.mode === 'percent' ? Math.round((100 - others) * 100) / 100 : item.mode === 'exact' ? 0 : 1;
      // how much is mine has to be typed
      if (v <= 0) return setAssigning(itemId);
    }
    // one line in the activity feed when someone starts ticking, not one per tap
    const first = !itemList(it).some((i) => i.claims?.[me!] > 0);
    saveMyClaims(group, members, bill, me!, { [itemId]: v }, false, first);
  };
  const flaggedBy = (itemId: string) => Object.keys(it.flags?.[itemId] ?? {});
  const left = itemList(it).filter((i) => i.mode !== 'bill' && (res.perItem[i.id]?.unclaimed ?? 0) > 0);
  const nudged = Boolean(it.nudgedAt) && left.length > 0;
  const leftWords = `${left.length} item${left.length === 1 ? '' : 's'}`;
  const nudge = async () => {
    nudgeBill(group, members, bill, me!);
    const r = await shareText(nudgeText(bill.description, left.map((i) => ({ name: i.name, amount: res.perItem[i.id].unclaimed })), cur, link));
    if (r === 'copied') toast('Nudge copied – paste it in your group chat');
    else if (r === 'failed') toast("Couldn't share the nudge", undefined, 'error');
  };

  return (
    <Screen>
      <Header
        back="/"
        title={bill.description}
        subtitle={`Paid by ${iPaid ? 'you' : nm(payer)} · ${formatLongDate(bill.date)}`}
        actions={
          <>
            {iPaid && (
              <Link to={`/g/${group.id}/bill/${bill.id}`} title="Edit items" className="inline-flex h-11 w-11 items-center justify-center rounded-full hover:bg-surface2" aria-label="Edit items">
                <Pencil size={20} aria-hidden />
              </Link>
            )}
            <IconButton label="Share link" onClick={share}>
              <Share2 size={20} />
            </IconButton>
          </>
        }
      />

      <div className="card mx-4 p-5">
        <p className="text-[13px] font-bold tracking-wide text-ink2 uppercase">Bill total</p>
        <p className="money mt-1 text-[40px] leading-none font-bold">{formatMoney(bill.amount, cur)}</p>
        {st.done ? (
          <p className="mt-3 inline-flex items-center gap-2 rounded-full bg-sel px-3 py-1.5 font-semibold">
            <CheckCircle2 size={18} aria-hidden /> All done: every item claimed and every payment confirmed
          </p>
        ) : (
          <p className="mt-3 text-[15px] text-ink2">
            <b className="text-ink">{st.itemsClaimed}</b> of {st.itemsTotal} items claimed
            {st.sharing > 0 && (
              <>
                {' '}
                · <b className="text-ink">{st.paidUp}</b> of {st.sharing} paid{st.toConfirm > 0 && <> · <b className="text-ink">{st.toConfirm} to confirm</b></>}
              </>
            )}
          </p>
        )}
      </div>

      {iPaid ? (
        <>
          {!st.done && (
          <div className={cx('card mx-4 mt-3 p-4', params.get('share') && 'ring-2 ring-primary')}>
            <p className="text-[17px] font-bold">{params.get('share') ? 'Saved! Now send the link' : 'Send the link'}</p>
            <p className="mt-1 text-[14px] text-ink2">Send it to everyone who was there. They tap it, tick what they had and see how to pay you. No app or sign-up needed.</p>
            <div className="mt-3 flex gap-2">
              <Button block onClick={share}>
                <Share2 size={18} aria-hidden /> Share link
              </Button>
              <Button variant="secondary" data-link={link} onClick={() => copy(link, 'Link copied')}>
                <Copy size={18} aria-hidden /> Copy
              </Button>
            </div>
            {details.length === 0 && (
              <Link to="/settings#pay-me" className="mt-3 flex min-h-11 items-center gap-2 rounded-2xl bg-sel px-3 text-[14px] font-semibold">
                <Wallet size={18} aria-hidden /> Add how people can pay you (PayNow, bank…)
              </Link>
            )}
          </div>
          )}
          {left.length > 0 && (
            <div className="mx-4 mt-3 rounded-[22px] bg-accent p-4 text-accent-ink">
              <p className="text-[18px] font-bold">{leftWords} still not claimed</p>
              <p className="text-[14px]">{nudged ? 'Nudge sent. They now stand out for everyone.' : 'Send a nudge and they stand out for everyone who opens the bill.'}</p>
              <button type="button" onClick={nudge} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-surface font-semibold text-ink">
                <BellRing size={18} aria-hidden /> {nudged ? 'Nudge again' : 'Nudge everyone'}
              </button>
            </div>
          )}
          {st.flagged > 0 && (
            <div role="alert" className="card mx-4 mt-3 flex items-start gap-3 p-4">
              <AlertTriangle size={20} className="mt-0.5 shrink-0" aria-hidden />
              <span className="flex-1 text-[15px]">
                <b>
                  {st.flagged} item{st.flagged === 1 ? '' : 's'} may be wrong.
                </b>{' '}
                {itemList(it)
                  .filter((i) => flaggedBy(i.id).length)
                  .map((i) => `${flaggedBy(i.id).map(nm).join(', ')}: “${i.name}”`)
                  .join(' · ')}
              </span>
              <Link to={`/g/${group.id}/bill/${bill.id}`} className="inline-flex min-h-11 shrink-0 items-center rounded-full bg-primary px-4 font-semibold text-white">
                Fix
              </Link>
            </div>
          )}
        </>
      ) : (
        mine && (
          <>
          {nudged && (
            <Link to={`/g/${group.id}/e/${bill.id}/claim`} className="mx-4 mt-3 block rounded-[22px] bg-accent p-4 text-accent-ink">
              <span className="flex items-center gap-2 text-[18px] font-bold">
                <BellRing size={20} aria-hidden /> {leftWords} still not claimed
              </span>
              <span className="text-[14px] underline">Had one of these? Tap to tick it.</span>
            </Link>
          )}
          <div className="card mx-4 mt-3 p-4">
            <p className="text-[13px] font-bold tracking-wide text-ink2 uppercase">Your share</p>
            {!mine.ticked ? (
              <>
                <p className="mt-1 text-[15px]">Tick what you had. Tax and service are added in proportion, and you'll see exactly what to pay.</p>
                <Link to={`/g/${group.id}/e/${bill.id}/claim`} className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary font-semibold text-white">
                  <ListChecks size={20} aria-hidden /> Tick what you had
                </Link>
              </>
            ) : (
              <>
                <p className="money mt-1 text-[32px] leading-none font-bold">{formatMoney(mine.share, cur)}</p>
                {mine.owes > 0 ? (
                  <>
                    {mine.owes !== mine.share && <p className="mt-1 text-[14px] text-ink2">{formatMoney(mine.owes, cur)} still to pay</p>}
                    <PayDetails details={details} payerName={nm(payer)} />
                    <Button block className="mt-3" onClick={() => pay(me!, mine.owes)}>
                      <HandCoins size={18} aria-hidden /> I've paid {formatMoney(mine.owes, cur)}
                    </Button>
                  </>
                ) : (
                  <p className="mt-2 flex items-center gap-2 font-semibold">
                    {mine.pending > 0 ? <Clock size={18} className="shrink-0" aria-hidden /> : <Check size={18} className="shrink-0" aria-hidden />}
                    {mine.pending > 0 ? `Paid. Waiting for ${nm(payer)} to confirm` : `Paid and confirmed by ${nm(payer)}`}
                    {mine.pending > 0 && (
                      <button type="button" onClick={() => undoPay(me!)} className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[14px] text-primary-text">
                        <Undo2 size={16} aria-hidden /> Undo
                      </button>
                    )}
                  </p>
                )}
                <Link to={`/g/${group.id}/e/${bill.id}/claim`} className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-full bg-surface font-semibold ring-2 ring-primary">
                  <Pencil size={18} aria-hidden /> Edit what I had
                </Link>
              </>
            )}
          </div>
          </>
        )
      )}

      <SectionTitle>Everyone</SectionTitle>
      <ul className="card mx-4 divide-y divide-line">
        <li className="flex items-center gap-3 p-3">
          <Avatar member={members.find((m) => m.id === payer)} size={36} />
          <span className="flex-1 font-semibold">{who(payer)}</span>
          <span className="text-[14px] text-ink2">paid the bill · share {formatMoney(bill.splits.find((x) => x.memberId === payer)?.amount ?? 0, cur)}</span>
        </li>
        {st.people.map((p) => (
          <li key={p.id} className="flex items-center gap-3 p-3">
            <Avatar member={members.find((m) => m.id === p.id)} size={36} />
            <span className="min-w-0 flex-1">
              <span className="block font-semibold">{who(p.id)}</span>
              <span className="block text-[13px] text-ink2">
                {!p.ticked && p.share === 0 ? "Hasn't ticked anything yet" : p.pending > 0 ? `${iPaid ? 'Says they paid' : 'Paid'} ${formatMoney(p.pending, cur)} · not confirmed${p.owes > 0 ? ` · owes ${formatMoney(p.owes, cur)} more` : ''}` : p.owes === 0 ? `Paid ${formatMoney(p.share, cur)} · confirmed` : `Owes ${formatMoney(p.owes, cur)}`}
              </span>
            </span>
            {p.owes === 0 && p.share > 0 && (p.pending > 0 ? <Clock size={18} aria-hidden /> : <Check size={18} aria-hidden />)}
            {iPaid && p.pending > 0 && (
              <button type="button" onClick={() => confirm(p.id)} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-primary px-4 text-[14px] font-semibold text-white" aria-label={`Confirm ${nm(p.id)}'s payment`}>
                <Check size={16} aria-hidden /> Confirm
              </button>
            )}
            {iPaid && p.owes > 0 && p.pending === 0 && (
              <button type="button" onClick={() => pay(p.id, p.owes)} className="inline-flex min-h-11 items-center rounded-full bg-surface2 px-3 text-[14px] font-semibold" aria-label={`Got the money from ${nm(p.id)}`}>
                Got the money
              </button>
            )}
            {iPaid && p.owes === 0 && p.pending === 0 && payments(p.id).length > 0 && (
              <button type="button" onClick={() => undoPay(p.id)} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[14px] font-semibold text-primary-text" aria-label={`Undo ${nm(p.id)}'s payment`}>
                <Undo2 size={16} aria-hidden /> Undo
              </button>
            )}
          </li>
        ))}
        {st.people.length === 0 && <li className="p-3 text-[14px] text-ink2">Nobody's on the bill yet. Send the link, or add people yourself.</li>}
        {iPaid && (
          <li>
            <button type="button" onClick={() => setAdding(true)} className="flex min-h-14 w-full items-center gap-3 px-4 font-semibold text-primary-text">
              <UserPlus size={20} aria-hidden /> Add someone
            </button>
          </li>
        )}
      </ul>
      <Modal open={adding} onClose={() => setAdding(false)} title="Add someone">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!newName.trim()) return;
            addMember(group.id, newName, members.length, me);
            toast(`${newName.trim()} added`);
            setNewName('');
            setAdding(false);
          }}
        >
          <p className="mb-3 text-[14px] text-ink2">They can tap this name when they open the link, or you can choose what they had yourself.</p>
          <input className={inputCls} value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="Name" aria-label="Name" maxLength={40} />
          <Button type="submit" block className="mt-4" disabled={!newName.trim()}>
            Add
          </Button>
        </form>
      </Modal>
      {assigning && it.items[assigning] && <AssignSheet group={group} members={members} bill={bill} item={it.items[assigning]} me={me} onClose={() => setAssigning(null)} />}

      <SectionTitle>Items</SectionTitle>
      <p className="-mt-1 px-5 pb-2 text-[14px] text-ink2">Tap an item to tick it. The pencil splits it or says who else had it.</p>
      <ItemList bill={bill} res={res} me={me} iPaid={iPaid} showLeft={iPaid || nudged} nameOf={(id) => (id === me ? 'you' : nm(id))} flaggedBy={flaggedBy} onAssign={setAssigning} onTick={tick} onFlag={(itemId, on) => flagItem(group, members, bill, itemId, me, on)} />
      {st.unclaimed > 0 && (
        <p className="mx-4 mt-2 rounded-2xl bg-surface2 p-3 text-[14px]">
          {formatMoney(st.unclaimed, cur)} not claimed yet: {it.unclaimed === 'everyone' ? 'split between everyone' : `${iPaid ? 'you are' : `${nm(payer)} is`} covering it`} for now.
        </p>
      )}
      <div className="px-4 pt-6 pb-4">
        <Button variant="danger" block onClick={() => setDeleting(true)}>
          <Trash2 size={18} aria-hidden /> Delete bill
        </Button>
      </div>
      {/* leaves the page first, so it isn't showing a half-deleted bill */}
      <DeleteSplit group={group} open={deleting} onClose={() => setDeleting(false)} onConfirmed={() => nav('/', { replace: true })} />
    </Screen>
  );
}

function PayDetails({ details, payerName }: { details: ReturnType<typeof detailsFor>; payerName: string }) {
  if (details.length === 0) return <p className="mt-3 rounded-2xl bg-surface2 p-3 text-[14px]">{payerName} hasn't added payment details. Ask them how they'd like to be paid.</p>;
  return (
    <div className="mt-3 rounded-2xl bg-surface2 p-3">
      <p className="mb-1 flex items-center gap-1 text-[13px] font-semibold text-ink2">
        <Wallet size={15} aria-hidden /> How to pay {payerName}
      </p>
      <PayDetailList details={details} />
    </div>
  );
}

function ItemList({ bill, res, me, iPaid, showLeft, nameOf, flaggedBy, onFlag, onAssign, onTick }: { bill: Expense; res: ReturnType<typeof computeItemised>; me: string | null; iPaid: boolean; showLeft: boolean; nameOf: (id: string) => string; flaggedBy: (itemId: string) => string[]; onFlag: (itemId: string, on: boolean) => void; onAssign: (itemId: string) => void; onTick: (itemId: string) => void }) {
  const cur = bill.currency;
  return (
    <ul className="card mx-4 divide-y divide-line overflow-hidden">
      {itemList(bill.itemised!).map((item) => {
        const per = res.perItem[item.id];
        const whoHad = Object.keys(per?.shares ?? {}).filter((m) => per.shares[m] && item.mode !== 'bill');
        const flags = flaggedBy(item.id);
        const iFlagged = Boolean(me && flags.includes(me));
        // mine = solid green; still unclaimed = solid mustard (to the payer, or after a nudge)
        const isMine = Boolean(me && whoHad.includes(me));
        const isLeft = !isMine && item.mode !== 'bill' && (per?.unclaimed ?? 0) > 0 && showLeft;
        const soft = isMine ? 'text-white/85' : isLeft ? '' : 'text-ink2';
        return (
          <li key={item.id} className={cx('relative p-3', isMine && 'bg-primary text-white', isLeft && 'bg-accent text-accent-ink')}>
            {/* anywhere on the item ticks it; the other buttons sit above this one */}
            {me && item.mode !== 'bill' && <button type="button" onClick={() => onTick(item.id)} className="absolute inset-0" aria-label={`I had ${item.name}`} aria-pressed={isMine} />}
            <div className="flex items-start gap-3">
              {me && item.mode !== 'bill' && (
                <span className={cx('flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border-2', isMine ? 'border-white bg-white text-primary' : isLeft ? 'border-accent-ink' : 'border-ink2')} aria-hidden>
                  {isMine && <Check size={22} strokeWidth={3.5} />}
                </span>
              )}
              <span className="min-w-0 flex-1">
                {isMine && (
                  <span className="mb-0.5 flex items-center gap-1 text-[12px] font-bold tracking-wider uppercase">
                    <Check size={14} strokeWidth={3} aria-hidden /> {iPaid ? 'Yours' : 'You had this'}
                  </span>
                )}
                {isLeft && <span className="mb-0.5 block text-[12px] font-bold tracking-wider uppercase">{whoHad.length ? 'Partly claimed' : 'Not claimed'}</span>}
                <span className={cx('block font-semibold', (isMine || isLeft) && 'text-[17px]')}>{item.name}</span>
                <span className={cx('block text-[13px]', soft)}>
                  {item.mode === 'bill' ? '% of bill: shared between everyone' : whoHad.length ? whoHad.map((m) => nameOf(m) + (item.mode === 'percent' ? ` ${item.claims[m]}%` : '')).join(', ') : isLeft ? 'Nobody has ticked this' : <b className="text-ink">Not claimed yet</b>}
                </span>
              </span>
              <span className="tabular font-semibold">{formatMoney(item.amount, cur)}</span>
              {me && item.mode !== 'bill' && (
                <button type="button" onClick={() => onAssign(item.id)} className="relative -mt-2 -mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full" aria-label={`Who had ${item.name}?`}>
                  <Pencil size={16} aria-hidden />
                </button>
              )}
            </div>
            {(flags.length > 0 || !iPaid) && (
              <div className="mt-1 flex flex-wrap items-center gap-x-3">
                {flags.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[13px] font-semibold">
                    <AlertTriangle size={14} aria-hidden /> {flags.map(nameOf).join(', ')} {flags.length === 1 && flags[0] !== me ? 'says' : 'say'} this looks wrong
                  </span>
                )}
                {!iPaid && me && (
                  <button type="button" aria-pressed={iFlagged} onClick={() => onFlag(item.id, !iFlagged)} className={cx('relative ml-auto inline-flex min-h-9 items-center rounded-full px-2 text-[13px] font-semibold underline', !isMine && !isLeft && 'text-primary-text')}>
                    {iFlagged ? 'Undo “looks wrong”' : 'Looks wrong?'}
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
