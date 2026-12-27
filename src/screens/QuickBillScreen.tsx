import { AlertTriangle, Check, CheckCircle2, Copy, HandCoins, ListChecks, Pencil, Share2, Undo2, Wallet } from 'lucide-react';
import { Link, Navigate, useParams, useSearchParams } from 'react-router-dom';
import { useToast } from '../components/toast';
import { Avatar, Button, EmptyState, Header, IconButton, Screen, SectionTitle, SkeletonList, cx } from '../components/ui';
import { flagItem, recordBillPayment, setExpenseDeleted } from '../data/api';
import { useGroupData } from '../data/store';
import { formatLongDate } from '../lib/dates';
import { computeItemised, itemList } from '../lib/itemised';
import { formatMoney } from '../lib/money';
import { billLink, billStatus } from '../lib/quickBill';
import { detailsFor } from '../lib/settle';
import { shareText } from '../lib/share';
import type { Expense } from '../lib/types';
import NotFound from './NotFound';

/** The page for a standalone "Split a bill", for the person who paid and for everyone they sent it to. */
export default function QuickBillScreen() {
  const { groupId } = useParams();
  const [params] = useSearchParams();
  const toast = useToast();
  const { group, members, allExpenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back="/" /><SkeletonList /></Screen>;
  if (group.kind !== 'bill') return <Navigate to={`/g/${group.id}`} replace />;
  if (!loaded) return <Screen><Header back="/" title="Bill" /><SkeletonList /></Screen>;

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
    toast(from === me ? `Marked as paid: ${formatMoney(amount, cur)} to ${nm(payer)}` : `${nm(from)} marked as paid`, { label: 'Undo', run: () => setExpenseDeleted(group, members, e, true, me) });
  };
  const undoPay = (from: string) => {
    const last = payments(from)[0];
    if (last) {
      setExpenseDeleted(group, members, last, true, me);
      toast('Payment removed');
    }
  };
  const flaggedBy = (itemId: string) => Object.keys(it.flags?.[itemId] ?? {});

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
            <CheckCircle2 size={18} aria-hidden /> All done: every item claimed and everyone's paid
          </p>
        ) : (
          <p className="mt-3 text-[15px] text-ink2">
            <b className="text-ink">{st.itemsClaimed}</b> of {st.itemsTotal} items claimed
            {st.sharing > 0 && (
              <>
                {' '}
                · <b className="text-ink">{st.paidUp}</b> of {st.sharing} paid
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
                    <PayDetails details={details} payerName={nm(payer)} onCopy={(v, m) => copy(v, `${m} details copied`)} />
                    <Button block className="mt-3" onClick={() => pay(me!, mine.owes)}>
                      <HandCoins size={18} aria-hidden /> I've paid {formatMoney(mine.owes, cur)}
                    </Button>
                  </>
                ) : (
                  <p className="mt-2 flex items-center gap-2 font-semibold">
                    <Check size={18} aria-hidden /> You've paid {nm(payer)}
                    {payments(me!).length > 0 && (
                      <button type="button" onClick={() => undoPay(me!)} className="ml-auto inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[14px] text-primary-text">
                        <Undo2 size={16} aria-hidden /> Undo
                      </button>
                    )}
                  </p>
                )}
                <Link to={`/g/${group.id}/e/${bill.id}/claim`} className="mt-2 inline-flex min-h-11 items-center font-semibold text-primary-text underline">
                  Change what I had
                </Link>
              </>
            )}
          </div>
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
                {!p.ticked && p.share === 0 ? "Hasn't ticked anything yet" : p.owes === 0 ? `Paid · ${formatMoney(p.share, cur)}` : `Owes ${formatMoney(p.owes, cur)}`}
              </span>
            </span>
            {p.owes === 0 && p.share > 0 && <Check size={18} aria-label="paid" />}
            {iPaid && p.owes > 0 && (
              <button type="button" onClick={() => pay(p.id, p.owes)} className="inline-flex min-h-11 items-center rounded-full bg-surface2 px-3 text-[14px] font-semibold" aria-label={`Mark ${nm(p.id)} as paid`}>
                Mark paid
              </button>
            )}
            {iPaid && p.owes === 0 && payments(p.id).length > 0 && (
              <button type="button" onClick={() => undoPay(p.id)} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-[14px] font-semibold text-primary-text" aria-label={`Undo ${nm(p.id)}'s payment`}>
                <Undo2 size={16} aria-hidden /> Undo
              </button>
            )}
          </li>
        ))}
        {st.people.length === 0 && <li className="p-3 text-[14px] text-ink2">Nobody's opened the link yet.</li>}
      </ul>

      <SectionTitle>Items</SectionTitle>
      <ItemList bill={bill} res={res} me={me} iPaid={iPaid} nameOf={(id) => (id === me ? 'you' : nm(id))} flaggedBy={flaggedBy} onFlag={(itemId, on) => me && flagItem(group, members, bill, itemId, me, on)} />
      {st.unclaimed > 0 && (
        <p className="mx-4 mt-2 rounded-2xl bg-surface2 p-3 text-[14px]">
          {formatMoney(st.unclaimed, cur)} not claimed yet: {it.unclaimed === 'everyone' ? 'split between everyone' : `${iPaid ? 'you are' : `${nm(payer)} is`} covering it`} for now.
        </p>
      )}
    </Screen>
  );
}

function PayDetails({ details, payerName, onCopy }: { details: ReturnType<typeof detailsFor>; payerName: string; onCopy: (value: string, method: string) => void }) {
  if (details.length === 0) return <p className="mt-3 rounded-2xl bg-surface2 p-3 text-[14px]">{payerName} hasn't added payment details. Ask them how they'd like to be paid.</p>;
  return (
    <div className="mt-3 rounded-2xl bg-surface2 p-3">
      <p className="mb-1 flex items-center gap-1 text-[13px] font-semibold text-ink2">
        <Wallet size={15} aria-hidden /> How to pay {payerName}
      </p>
      <ul className="space-y-1">
        {details.map((d) => (
          <li key={d.id} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 text-[15px]">
              <b>{d.method || 'Pay'}</b>
              {d.preferred && <span className="ml-1 text-[12px] font-bold text-primary-text">★ Preferred</span>}: <span className="break-all select-all">{d.value}</span>
              {d.accountName && <span className="text-ink2"> ({d.accountName})</span>}
            </span>
            <button type="button" onClick={() => onCopy(d.value, d.method || 'Payment')} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full" aria-label={`Copy ${d.method} details`}>
              <Copy size={18} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ItemList({ bill, res, me, iPaid, nameOf, flaggedBy, onFlag }: { bill: Expense; res: ReturnType<typeof computeItemised>; me: string | null; iPaid: boolean; nameOf: (id: string) => string; flaggedBy: (itemId: string) => string[]; onFlag: (itemId: string, on: boolean) => void }) {
  const cur = bill.currency;
  return (
    <ul className="card mx-4 divide-y divide-line">
      {itemList(bill.itemised!).map((item) => {
        const per = res.perItem[item.id];
        const whoHad = Object.keys(per?.shares ?? {}).filter((m) => per.shares[m] && item.mode !== 'bill');
        const flags = flaggedBy(item.id);
        const iFlagged = Boolean(me && flags.includes(me));
        return (
          <li key={item.id} className="p-3">
            <div className="flex items-start gap-3">
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{item.name}</span>
                <span className="block text-[13px] text-ink2">
                  {item.mode === 'bill' ? '% of bill: shared in proportion' : whoHad.length ? whoHad.map(nameOf).join(', ') : <b className="text-ink">Not claimed yet</b>}
                </span>
              </span>
              <span className="tabular font-semibold">{formatMoney(item.amount, cur)}</span>
            </div>
            {(flags.length > 0 || !iPaid) && (
              <div className="mt-1 flex items-center gap-2">
                {flags.length > 0 && (
                  <span className="inline-flex items-center gap-1 text-[13px] font-semibold">
                    <AlertTriangle size={14} aria-hidden /> {flags.map(nameOf).join(', ')} {flags.length === 1 && flags[0] !== me ? 'says' : 'say'} this looks wrong
                  </span>
                )}
                {!iPaid && me && (
                  <button type="button" aria-pressed={iFlagged} onClick={() => onFlag(item.id, !iFlagged)} className="ml-auto inline-flex min-h-9 items-center rounded-full px-2 text-[13px] font-semibold text-primary-text underline">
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
