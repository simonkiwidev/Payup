import { Archive, ArchiveRestore, ChevronRight, Copy, Link2, Pencil, Plus, QrCode, Share2, Trash2, UserCheck, UserMinus, UserPlus } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useOnline } from '../components/OfflineBanner';
import { ColorPicker, CurrencyPicker, EmojiPicker } from '../components/pickers';
import { useToast } from '../components/toast';
import { Avatar, Button, Confirm, Field, Header, IconButton, Modal, Screen, SectionTitle, SkeletonList, Toggle, inputCls } from '../components/ui';
import { addMember, claimMember, deleteGroup, relabelGroupCurrency, updateGroup, updateMember } from '../data/api';
import { useGroupData } from '../data/store';
import { currencyName } from '../lib/currencies';
import { shareText } from '../lib/share';
import { APP_TIP } from '../lib/browserEnv';
import type { Member, PaymentDetail } from '../lib/types';
import { PaymentDetailsEditor } from '../components/PaymentDetailsEditor';
import NotFound from './NotFound';

export default function GroupSettings() {
  const { groupId } = useParams();
  const nav = useNavigate();
  const toast = useToast();
  const online = useOnline();
  const { group, members, allExpenses, me, groupsLoaded, loaded } = useGroupData(groupId);
  const [name, setName] = useState('');
  const [pickCur, setPickCur] = useState(false);
  const [pickSettle, setPickSettle] = useState(false);
  const [newMember, setNewMember] = useState('');
  const [editing, setEditing] = useState<Member | null>(null);
  const [qr, setQr] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteText, setDeleteText] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [pickRelabel, setPickRelabel] = useState(false);
  const [relabelTo, setRelabelTo] = useState<string | null>(null);

  useEffect(() => {
    if (group) setName(group.name);
  }, [group?.name]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (location.hash === '#members') document.getElementById('members')?.scrollIntoView();
  }, [loaded]);

  if (!group) return groupsLoaded ? <NotFound /> : <Screen><Header back /><SkeletonList /></Screen>;
  const link = `${location.origin}/join/${group.id}?code=${group.inviteCode}`;
  const myName = members.find((m) => m.id === me)?.name ?? 'Someone';
  const hasExpenses = allExpenses.some((e) => !e.deleted);

  const share = async () => {
    const r = await shareText(`Join “${group.name}” on PayUp to split expenses. ${APP_TIP}`, `Join ${group.name} on PayUp`, link);
    if (r === 'copied') toast('Invite link copied');
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      toast('Invite link copied');
    } catch {
      toast("Couldn't copy. Long-press the link to copy it.", undefined, 'error');
    }
  };
  const showQr = async () => setQr(await QRCode.toDataURL(link, { margin: 1, width: 480, color: { dark: '#0F172A', light: '#FFFFFF' } }));

  return (
    <Screen>
      <Header back={`/g/${group.id}`} title="Group settings" subtitle={`${group.emoji} ${group.name}`} />

      <SectionTitle>Invite people</SectionTitle>
      <div className="card mx-4 space-y-3 p-4">
        <p className="text-[14px] text-ink2">Anyone with this link can join and pick their name. No sign-up needed.</p>
        <p className="flex items-center gap-2 rounded-2xl bg-surface2 p-3 text-[13px] break-all select-all">
          <Link2 size={16} className="shrink-0" aria-hidden /> {link}
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={share}>
            <Share2 size={18} aria-hidden /> Share link
          </Button>
          <Button variant="secondary" onClick={copy}>
            <Copy size={18} aria-hidden /> Copy
          </Button>
          <Button variant="secondary" onClick={showQr}>
            <QrCode size={18} aria-hidden /> QR code
          </Button>
        </div>
      </div>

      <SectionTitle>Group</SectionTitle>
      <div className="card mx-4 space-y-5 p-4">
        <Field label="Name">
          <div className="flex gap-2">
            <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
            <Button variant="secondary" disabled={!name.trim() || name.trim() === group.name} onClick={() => { updateGroup(group.id, { name: name.trim() }, me, `${myName} renamed the group to “${name.trim()}”`); toast('Renamed'); }}>
              Save
            </Button>
          </div>
        </Field>
        <div>
          <span className="mb-2 block text-[13px] font-semibold text-ink2">Emoji</span>
          <EmojiPicker value={group.emoji} onChange={(e) => updateGroup(group.id, { emoji: e }, me)} />
        </div>
        <div>
          <span className="mb-2 block text-[13px] font-semibold text-ink2">Cover colour</span>
          <ColorPicker value={group.coverColor} onChange={(c) => updateGroup(group.id, { coverColor: c }, me)} />
        </div>
        <Field label="Group currency" hint={hasExpenses ? 'Can’t be changed once there are expenses, because balances are stored in this currency. Each expense can still use its own currency.' : 'Balances are worked out in this currency.'}>
          <button type="button" disabled={hasExpenses} className={inputCls + ' flex items-center justify-between text-left disabled:opacity-60'} onClick={() => setPickCur(true)}>
            <span>
              <b>{group.currency}</b> · {currencyName(group.currency)}
            </span>
            {!hasExpenses && <span className="font-semibold text-primary-text">Change</span>}
          </button>
          {hasExpenses && (
            <RelabelHint
              ok={allExpenses.filter((e) => !e.deleted).every((e) => e.currency === group.currency)}
              currency={group.currency}
              onStart={() => setPickRelabel(true)}
            />
          )}
        </Field>
        <Field label="Settle-up currency" hint="The currency you pay each other back in. Change it any time, e.g. at the end of a trip.">
          <button type="button" className={inputCls + ' flex items-center justify-between text-left'} onClick={() => setPickSettle(true)}>
            <span>
              <b>{group.settleCurrency || group.currency}</b> · {currencyName(group.settleCurrency || group.currency)}
            </span>
            <span className="font-semibold text-primary-text">Change</span>
          </button>
        </Field>
        <Toggle checked={group.simplifyDebts} onChange={(v) => updateGroup(group.id, { simplifyDebts: v }, me, `${myName} turned simplify debts ${v ? 'on' : 'off'}`)} label="Simplify debts" description="Combine debts so the group settles with the fewest payments." />
        <Link to={`/g/${group.id}/settle#combine`} className="flex min-h-14 items-center gap-3 rounded-2xl bg-surface2 px-4 py-3">
          <span className="flex-1">
            <span className="block font-semibold">Combined accounts</span>
            <span className="block text-[13px] text-ink2">For couples or families who pay as one, Set it up on Settle up.</span>
          </span>
          <ChevronRight size={20} aria-hidden />
        </Link>
      </div>

      <SectionTitle>
        <span id="members">Members</span>
      </SectionTitle>
      {!me && loaded && <p className="mx-5 mb-2 font-semibold text-owe">⚠ Tap “This is me” next to your name.</p>}
      <ul className="card mx-4 divide-y divide-line">
        {members.map((m) => (
          <li key={m.id} className="flex min-h-16 items-center gap-3 px-4 py-2">
            <Avatar member={m} />
            <span className="min-w-0 flex-1">
              <span className={`block truncate font-semibold ${m.active ? '' : 'text-ink2 line-through'}`}>{m.name}</span>
              <span className="block text-[13px] text-ink2">
                {m.id === me ? 'You (this device)' : m.claimedBy ? 'Linked to a device' : 'Not linked yet'}
                {!m.active && ' · inactive'}
                {m.defaultShares !== 1 && ` · ${m.defaultShares} shares`}
                {m.paymentDetails?.length ? ` · ${m.paymentDetails.length} payment method${m.paymentDetails.length === 1 ? '' : 's'}` : ''}
              </span>
            </span>
            {m.id !== me && m.active && (
              <Button variant="secondary" className="!min-h-10 !px-3 text-[13px]" onClick={() => { claimMember(group, members, m.id); toast(`You're now ${m.name} in this group`); }}>
                <UserCheck size={16} aria-hidden /> This is me
              </Button>
            )}
            <IconButton label={`Edit ${m.name}`} onClick={() => setEditing(m)}>
              <Pencil size={18} />
            </IconButton>
          </li>
        ))}
      </ul>
      <form
        className="mx-4 mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!newMember.trim()) return;
          addMember(group.id, newMember, members.length, me);
          setNewMember('');
        }}
      >
        <input className={inputCls} placeholder="Add a person" value={newMember} onChange={(e) => setNewMember(e.target.value)} aria-label="New member name" maxLength={40} />
        <Button type="submit" disabled={!newMember.trim()}>
          <Plus size={18} aria-hidden /> Add
        </Button>
      </form>

      <SectionTitle>Danger zone</SectionTitle>
      <div className="card mx-4 space-y-2 p-4">
        <Button variant="secondary" block onClick={() => { updateGroup(group.id, { archived: !group.archived }, me, `${myName} ${group.archived ? 'unarchived' : 'archived'} the group`); toast(group.archived ? 'Unarchived' : 'Archived'); }}>
          {group.archived ? <ArchiveRestore size={18} aria-hidden /> : <Archive size={18} aria-hidden />} {group.archived ? 'Unarchive group' : 'Archive group'}
        </Button>
        <Button variant="danger" block onClick={() => setConfirmDelete(true)} disabled={!online}>
          <Trash2 size={18} aria-hidden /> Delete group
        </Button>
        {!online && <p className="text-[13px] text-ink2">Deleting needs a connection.</p>}
      </div>

      <CurrencyPicker open={pickCur} value={group.currency} onClose={() => setPickCur(false)} onPick={(c) => updateGroup(group.id, { currency: c }, me, `${myName} changed the currency to ${c}`)} />
      <CurrencyPicker open={pickSettle} value={group.settleCurrency || group.currency} onClose={() => setPickSettle(false)} onPick={(c) => updateGroup(group.id, { settleCurrency: c }, me, `${myName} set the settle-up currency to ${c}`)} />
      <Modal open={Boolean(qr)} onClose={() => setQr(null)} title="Scan to join">
        {qr && <img src={qr} alt={`QR code for the invite link to ${group.name}`} className="mx-auto w-full max-w-xs rounded-2xl" />}
        <p className="mt-3 text-center text-ink2">Point a phone camera at this code to join “{group.name}”.</p>
      </Modal>
      {editing && <MemberEditor key={editing.id} member={editing} groupId={group.id} isMe={editing.id === me} onClose={() => setEditing(null)} />}
      <CurrencyPicker open={pickRelabel} value={group.currency} onClose={() => setPickRelabel(false)} onPick={(c) => c !== group.currency && setRelabelTo(c)} />
      <Confirm
        open={relabelTo !== null}
        title={`Change amounts to ${relabelTo}?`}
        body={
          <>
            Every amount keeps its number and becomes {relabelTo}: for example {group.currency} 89.29 becomes {relabelTo} 89.29. Nothing is converted. Use this if the amounts were typed in {relabelTo} while the group was set to {group.currency}.
          </>
        }
        confirmLabel={`Change to ${relabelTo}`}
        onClose={() => setRelabelTo(null)}
        onConfirm={async () => {
          const to = relabelTo!;
          setRelabelTo(null);
          try {
            await relabelGroupCurrency(group, allExpenses.filter((e) => !e.deleted), to, me, myName);
            toast(`Amounts are now in ${to}`);
          } catch {
            toast("Couldn't change the currency. Check your connection and try again.", undefined, 'error');
          }
        }}
      />
      <Confirm
        open={confirmDelete}
        onClose={() => { setConfirmDelete(false); setDeleteText(''); }}
        title="Delete this group?"
        confirmLabel={deleting ? 'Deleting…' : 'Delete forever'}
        danger
        onConfirm={async () => {
          if (deleteText.trim().toLowerCase() !== 'delete' || deleting) return;
          setDeleting(true);
          try {
            await deleteGroup(group.id);
            toast('Group deleted');
            nav('/', { replace: true });
          } catch (e) {
            console.error(e);
            toast("Couldn't delete the group", undefined, 'error');
            setDeleting(false);
          }
        }}
        body={
          <div className="space-y-3">
            <p>This deletes “{group.name}”, all its expenses and history for everyone. It can’t be undone. Consider archiving instead.</p>
            <label className="block">
              <span className="text-[13px] font-semibold">Type DELETE to confirm</span>
              <input className={inputCls} value={deleteText} onChange={(e) => setDeleteText(e.target.value)} autoCapitalize="characters" />
            </label>
          </div>
        }
      />
    </Screen>
  );
}

function MemberEditor({ member, groupId, onClose, isMe }: { member: Member; groupId: string; onClose: () => void; isMe: boolean }) {
  const [details, setDetails] = useState<PaymentDetail[]>(member.paymentDetails ?? []);
  const [name, setName] = useState(member.name);
  const [emoji, setEmoji] = useState(member.emoji);
  const [shares, setShares] = useState(String(member.defaultShares ?? 1));
  const valid = name.trim() && Number(shares) > 0;
  return (
    <Modal
      open
      onClose={onClose}
      title={`Edit ${member.name}`}
      footer={
        <Button
          block
          disabled={!valid}
          onClick={() => {
            const clean = details.filter((d) => d.value.trim()).map((d) => ({ ...d, method: d.method.trim(), value: d.value.trim(), currency: d.currency || '' }));
            updateMember(groupId, member.id, { name: name.trim(), emoji: emoji.trim().slice(0, 4), defaultShares: Number(shares), paymentDetails: clean });
            onClose();
          }}
        >
          Save
        </Button>
      }
    >
      <div className="space-y-4">
        <Field label="Name">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} maxLength={40} />
        </Field>
        <Field label="Avatar emoji or initials (optional)">
          <input className={inputCls} value={emoji} onChange={(e) => setEmoji(e.target.value)} maxLength={4} placeholder="e.g. 🐼 or SK" />
        </Field>
        <Field label="Default shares" hint="Used as the starting value when splitting by shares (e.g. 2 for a couple).">
          <input className={inputCls} inputMode="decimal" value={shares} onChange={(e) => setShares(e.target.value)} />
        </Field>
        <div>
          <span className="mb-1 block text-[13px] font-semibold text-ink2">How to pay {isMe ? 'you' : member.name}</span>
          <p className="mb-2 text-[13px] text-ink2">
            {isMe ? 'Only for this group. To set them for all your groups at once, use Settings → How people can pay you.' : 'Visible to everyone in this group.'}
          </p>
          <PaymentDetailsEditor value={details} onChange={setDetails} />
        </div>
        <Button variant="secondary" block onClick={() => { updateMember(groupId, member.id, { active: !member.active }); onClose(); }}>
          {member.active ? <UserMinus size={18} aria-hidden /> : <UserPlus size={18} aria-hidden />}
          {member.active ? 'Deactivate (hide from new expenses)' : 'Reactivate'}
        </Button>
      </div>
    </Modal>
  );
}

function RelabelHint({ ok, currency, onStart }: { ok: boolean; currency: string; onStart: () => void }) {
  if (!ok)
    return <p className="mt-2 text-[13px] text-ink2">Some expenses use another currency, so the group currency can't be relabelled.</p>;
  return (
    <button type="button" onClick={onStart} className="mt-2 inline-flex min-h-9 items-center text-[14px] font-semibold text-primary-text underline">
      Amounts were typed in another currency, not {currency}?
    </button>
  );
}
