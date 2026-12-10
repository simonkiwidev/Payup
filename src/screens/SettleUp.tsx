import { ArrowRight, Bell, HandCoins } from 'lucide-react';
import { Link, useParams } from 'react-router-dom';
import { useToast } from '../components/toast';
import { Avatar, EmptyState, Header, Screen, SkeletonList, Toggle, cx } from '../components/ui';
import { updateGroup } from '../data/api';
import { useSummary } from '../data/derive';
import { useGroupData } from '../data/store';
import { formatMoney } from '../lib/money';
import { shareText } from '../lib/share';
import NotFound from './NotFound';

export default function SettleUp() {
  const { groupId } = useParams();
  const toast = useToast();
  const { group, members, expenses, me, loaded, groupsLoaded } = useGroupData(groupId);
  const s = useSummary(group, members, expenses, me);
  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  const cur = group.currency;
  const m = (id: string) => members.find((x) => x.id === id);
  const nm = (id: string) => m(id)?.name ?? '?';

  const remind = async (from: string, to: string, amount: number) => {
    const msg = `Hey ${nm(from)}, you owe ${to === me ? 'me' : nm(to)} ${formatMoney(amount, cur)} for ${group.name} – sent from PayUp`;
    const r = await shareText(msg, 'PayUp reminder');
    if (r === 'copied') toast('Reminder copied – paste it in WhatsApp or any chat');
    else if (r === 'failed') toast("Couldn't share the reminder", undefined, 'error');
  };

  const sorted = [...s.transfers].sort((a, b) => Number(b.from === me || b.to === me) - Number(a.from === me || a.to === me));

  return (
    <Screen>
      <Header back={`/g/${group.id}`} title="Settle up" subtitle={`${group.emoji} ${group.name}`} />
      <div className="card mx-4 mb-4 px-4 py-2">
        <Toggle
          checked={group.simplifyDebts}
          onChange={(v) => updateGroup(group.id, { simplifyDebts: v }, me, `Simplify debts turned ${v ? 'on' : 'off'}`)}
          label="Simplify debts"
          description={group.simplifyDebts ? 'Showing the fewest payments to settle everyone.' : 'Showing who owes whom from each expense.'}
        />
      </div>
      {!loaded ? (
        <SkeletonList rows={3} />
      ) : sorted.length === 0 ? (
        <EmptyState emoji="🎉" title="All settled up 🎉" body="Nobody owes anybody anything." />
      ) : (
        <ul className="space-y-3 px-4">
          {sorted.map((t) => {
            const mine = t.from === me || t.to === me;
            return (
              <li key={t.from + t.to} className={cx('card p-4', mine && 'ring-2 ring-primary')}>
                {mine && <p className="mb-2 text-[12px] font-bold tracking-wide text-primary-text uppercase">Involves you</p>}
                <div className="flex items-center gap-2">
                  <span className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                    <Avatar member={m(t.from)} size={44} />
                    <span className="w-full truncate font-semibold">{t.from === me ? 'You' : nm(t.from)}</span>
                  </span>
                  <span className="flex flex-col items-center">
                    <span className="tabular text-[22px] font-extrabold">{formatMoney(t.amount, cur)}</span>
                    <ArrowRight size={36} strokeWidth={2.5} aria-label="pays" className="text-primary-text" />
                    <span className="text-[12px] text-ink2">pays</span>
                  </span>
                  <span className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                    <Avatar member={m(t.to)} size={44} />
                    <span className="w-full truncate font-semibold">{t.to === me ? 'You' : nm(t.to)}</span>
                  </span>
                </div>
                <p className="sr-only">
                  {nm(t.from)} pays {nm(t.to)} {formatMoney(t.amount, cur)}
                </p>
                <div className="mt-3 flex gap-2">
                  <Link to={`/g/${group.id}/pay?from=${t.from}&to=${t.to}&amount=${t.amount}`} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-primary font-semibold text-white">
                    <HandCoins size={18} aria-hidden /> Record payment
                  </Link>
                  <button type="button" onClick={() => remind(t.from, t.to, t.amount)} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-surface2 px-4 font-semibold">
                    <Bell size={18} aria-hidden /> Remind
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <div className="px-4 pt-6 text-center">
        <Link to={`/g/${group.id}/pay`} className="font-semibold text-primary-text underline">
          Record a different payment
        </Link>
      </div>
    </Screen>
  );
}
