import { ArrowRight, Edit3, History, MessageCircle, Repeat, RotateCcw, Send, Trash2 } from 'lucide-react';
import { ItemisedSection } from '../components/ItemisedSection';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useToast } from '../components/toast';
import { Avatar, Button, CategoryIcon, Confirm, Header, IconButton, Modal, Screen, SectionTitle, SkeletonList, cx, inputCls } from '../components/ui';
import { addComment, describeExpense, loadReceipt, setExpenseDeleted } from '../data/api';
import { useGroupData } from '../data/store';
import { getCategory } from '../lib/categories';
import { formatLongDate, formatRelative, FREQ_LABEL } from '../lib/dates';
import { db } from '../lib/firebase';
import { formatMoney, formatRate } from '../lib/money';
import type { Activity, Comment } from '../lib/types';
import NotFound from './NotFound';

export default function ExpenseDetail() {
  const { groupId, expenseId } = useParams();
  const nav = useNavigate();
  const toast = useToast();

  const { group, members, allExpenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  const e = allExpenses.find((x) => x.id === expenseId);
  const [comments, setComments] = useState<Comment[]>([]);
  const [history, setHistory] = useState<Activity[]>([]);
  const [text, setText] = useState('');
  const [receipt, setReceipt] = useState<string | null>(null);
  const [fullReceipt, setFullReceipt] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    if (!groupId || !expenseId) return;
    const u1 = onSnapshot(collection(db, 'groups', groupId, 'expenses', expenseId, 'comments'), (s) =>
      setComments(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Comment, 'id'>) })).sort((a, b) => a.createdAt - b.createdAt)),
    );
    const u2 = onSnapshot(query(collection(db, 'groups', groupId, 'activity'), where('expenseId', '==', expenseId)), (s) =>
      setHistory(s.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Activity, 'id'>) })).filter((a) => a.type !== 'comment').sort((a, b) => b.createdAt - a.createdAt)),
    );
    return () => {
      u1();
      u2();
    };
  }, [groupId, expenseId]);

  useEffect(() => {
    if (e?.hasReceipt && groupId) loadReceipt(groupId, e.id).then(setReceipt).catch(() => setReceipt(null));
  }, [e?.hasReceipt, e?.id, groupId, e?.updatedAt]);

  const rows = useMemo(() => {
    if (!e) return [];
    return members
      .map((m) => {
        const paid = e.payers.filter((p) => p.memberId === m.id).reduce((a, p) => a + p.amount, 0);
        const share = e.splits.filter((s) => s.memberId === m.id).reduce((a, s) => a + s.amount, 0);
        return { m, paid, share };
      })
      .filter((r) => r.paid || r.share);
  }, [e, members]);

  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  if (!loaded) return <Screen><Header back /><SkeletonList /></Screen>;
  if (!e) return <NotFound title="Expense not found" />;

  const cur = group.currency;
  const nameOf = (id: string | null | undefined) => (id === me ? 'you' : (members.find((m) => m.id === id)?.name ?? 'someone'));
  const isPayment = e.kind === 'payment';
  const editPath = isPayment ? `/g/${group.id}/pay/${e.id}` : e.itemised ? `/g/${group.id}/bill/${e.id}` : `/g/${group.id}/e/${e.id}/edit`;

  const doDelete = () => {
    setConfirmDel(false);
    setExpenseDeleted(group, members, e, true, me);
    toast('Deleted', { label: 'Undo', run: () => setExpenseDeleted(group, members, e, false, me) });
    nav(`/g/${group.id}`, { replace: true });
  };

  return (
    <Screen>
      <Header
        back={`/g/${group.id}`}
        title={isPayment ? 'Payment' : 'Expense'}
        subtitle={`${group.emoji} ${group.name}`}
        actions={
          !e.deleted && (
            <>
              <IconButton label="Edit" onClick={() => nav(editPath)}>
                <Edit3 size={20} />
              </IconButton>
              <IconButton label="Delete" onClick={() => setConfirmDel(true)}>
                <Trash2 size={20} />
              </IconButton>
            </>
          )
        }
      />
      {e.deleted && (
        <div className="mx-4 mb-3 flex items-center gap-3 rounded-2xl bg-owe-bg p-3 text-owe">
          <Trash2 size={20} aria-hidden />
          <span className="flex-1 font-semibold">This was deleted.</span>
          <Button variant="secondary" onClick={() => setExpenseDeleted(group, members, e, false, me)}>
            <RotateCcw size={16} aria-hidden /> Restore
          </Button>
        </div>
      )}
      <div className="card mx-4 p-5">
        <div className="flex items-start gap-4">
          <CategoryIcon category={e.category} payment={isPayment} size={64} />
          <div className="min-w-0 flex-1">
            <h2 className="text-[22px] leading-tight font-bold break-words">
              {isPayment ? (
                <span className="inline-flex flex-wrap items-center gap-2">
                  {nameOf(e.payers[0]?.memberId)} <ArrowRight size={20} aria-label="paid" /> {nameOf(e.splits[0]?.memberId)}
                </span>
              ) : (
                e.description
              )}
            </h2>
            <p className="tabular mt-1 text-[34px] leading-none font-extrabold">{formatMoney(e.groupAmount, cur)}</p>
            {e.currency !== cur && (
              <p className="mt-1 text-[14px] text-ink2">
                {formatMoney(e.amount, e.currency)} at rate {formatRate(e.fxRate)} ({e.currency} → {cur})
                {e.rateToConfirm && <b className="ml-1 text-owe">· rate to confirm</b>}
              </p>
            )}
          </div>
        </div>
        <dl className="mt-4 space-y-1 text-[14px] text-ink2">
          <div>
            <dt className="inline">{formatLongDate(e.date)}</dt>
            {!isPayment && <dd className="inline"> · {getCategory(e.category).label}</dd>}
          </div>
          <div>
            Added by {nameOf(e.createdBy)} on {new Date(e.createdAt).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' })}
          </div>
          {e.updatedAt && (
            <div>
              Updated by {nameOf(e.updatedBy)} {formatRelative(e.updatedAt)}
            </div>
          )}
          {e.recurring && (
            <div className="flex items-center gap-1">
              <Repeat size={14} aria-hidden /> Repeats {FREQ_LABEL[e.recurring.freq].toLowerCase()} · next {formatLongDate(e.recurring.nextDate)}
            </div>
          )}
          {e.recurringSourceId && <div className="flex items-center gap-1"><Repeat size={14} aria-hidden /> Created from a repeating expense</div>}
        </dl>
        {e.notes && <p className="mt-3 rounded-2xl bg-surface2 p-3 text-[15px] whitespace-pre-wrap">{e.notes}</p>}
      </div>

      {!isPayment && (
        <>
          <SectionTitle>Who paid and who owes</SectionTitle>
          <ul className="card mx-4 divide-y divide-line">
            {rows.map(({ m, paid, share }) => (
              <li key={m.id} className="flex min-h-14 items-center gap-3 px-4 py-2">
                <Avatar member={m} />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{m.id === me ? `${m.name} (you)` : m.name}</span>
                  <span className="block text-[13px] text-ink2">
                    {paid ? `paid ${formatMoney(paid, cur)}` : ''}
                    {paid && share ? ' · ' : ''}
                    {share ? `share ${formatMoney(share, cur)}` : ''}
                  </span>
                </span>
                <span className={cx('text-right text-[13px] font-semibold', paid - share > 0 ? 'text-owed' : paid - share < 0 ? 'text-owe' : 'text-muted')}>
                  {paid - share > 0 ? `lent ${formatMoney(paid - share, cur)}` : paid - share < 0 ? `owes ${formatMoney(share - paid, cur)}` : 'even'}
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      {e.itemised && !e.deleted && <ItemisedSection group={group} members={members} e={e} me={me} />}

      {e.hasReceipt && (
        <>
          <SectionTitle>Receipt</SectionTitle>
          <div className="px-4">
            {receipt ? (
              <button type="button" onClick={() => setFullReceipt(true)} className="block overflow-hidden rounded-2xl ring-1 ring-line" aria-label="Open receipt full screen">
                <img src={receipt} alt="Receipt" className="max-h-56 w-auto" />
              </button>
            ) : (
              <div className="skeleton h-40 w-32" />
            )}
          </div>
        </>
      )}

      <SectionTitle>
        <span className="inline-flex items-center gap-2">
          <MessageCircle size={16} aria-hidden /> Comments
        </span>
      </SectionTitle>
      <div className="card mx-4 p-4">
        {comments.length === 0 && <p className="text-ink2">No comments yet.</p>}
        <ul className="space-y-3">
          {comments.map((c) => {
            const m = members.find((x) => x.id === c.memberId);
            return (
              <li key={c.id} className="flex gap-3">
                <Avatar member={m} size={32} />
                <div className="min-w-0 flex-1">
                  <p className="text-[13px] text-ink2">
                    <b className="text-ink">{c.memberId === me ? 'You' : (m?.name ?? 'Someone')}</b> · {formatRelative(c.createdAt)}
                  </p>
                  <p className="break-words whitespace-pre-wrap">{c.text}</p>
                </div>
              </li>
            );
          })}
        </ul>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!text.trim()) return;
            addComment(group, members, e, me, text);
            setText('');
          }}
        >
          <input className={inputCls} placeholder="Add a comment" value={text} onChange={(ev) => setText(ev.target.value)} maxLength={500} aria-label="Comment" />
          <IconButton label="Send comment" type="submit" disabled={!text.trim()} className="bg-primary !text-white">
            <Send size={18} />
          </IconButton>
        </form>
      </div>

      <SectionTitle>
        <span className="inline-flex items-center gap-2">
          <History size={16} aria-hidden /> History
        </span>
      </SectionTitle>
      <ul className="card mx-4 divide-y divide-line">
        {history.length === 0 && <li className="p-4 text-ink2">No history yet.</li>}
        {history.map((h) => (
          <li key={h.id} className="p-4">
            <p className="font-semibold">{h.summary}</p>
            <p className="text-[13px] text-ink2">{formatRelative(h.createdAt)}</p>
            {h.changes && h.changes.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-[14px] text-ink2">
                {h.changes.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
      <div className="h-6" />

      <Confirm open={confirmDel} onClose={() => setConfirmDel(false)} onConfirm={doDelete} title="Delete this?" body={`“${describeExpense(e, members)}” will be removed from balances. You can undo or restore it later.`} confirmLabel="Delete" danger />
      <Modal open={fullReceipt} onClose={() => setFullReceipt(false)} title="Receipt" full>
        {receipt && <img src={receipt} alt="Receipt, full size" className="mx-auto max-h-full w-auto" />}
      </Modal>
    </Screen>
  );
}
