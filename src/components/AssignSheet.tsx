import { Check, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { addMember, assignItem } from '../data/api';
import { claimsFor, ITEM_MODES, percentTotal, setPercent, toggleClaim, type TypedClaims } from '../lib/itemised';
import { currencySymbol, formatMoney, parseMoney, toDecimalString } from '../lib/money';
import type { BillItem, Expense, Group, ItemMode, Member } from '../lib/types';
import { Dropdown } from './Dropdown';
import { Avatar, Button, Modal, cx, inputCls } from './ui';

const MODES = ITEM_MODES.filter((m) => m.id !== 'bill').map((m) => ({ value: m.id, label: m.label, hint: m.hint, info: m.info }));

/** Anyone on the bill can say who had an item, including someone who isn't on it yet. */
export function AssignSheet({ group, members, bill, item, me, onClose }: { group: Group; members: Member[]; bill: Expense; item: BillItem; me: string; onClose: () => void }) {
  const cur = bill.currency;
  const [mode, setMode] = useState<ItemMode>(item.mode);
  const [claims, setClaims] = useState<TypedClaims>(() => Object.fromEntries(Object.entries(item.claims ?? {}).map(([id, v]) => [id, item.mode === 'exact' ? toDecimalString(v, cur) : String(v)])));
  const [name, setName] = useState('');
  // only what was changed here is saved, so ticks made while this is open survive
  const [opened] = useState(item);
  const nameOf = (m: Member) => (m.id === me ? 'Me' : m.name);
  const tooMuch = mode === 'percent' && percentTotal(claims) > 100.1;

  const save = () => {
    const out: Record<string, number> = {};
    for (const [id, v] of Object.entries(claims)) {
      const n = mode === 'exact' ? (parseMoney(v || '0', cur) ?? 0) : Number((v || '0').replace(',', '.'));
      if (n > 0) out[id] = n;
    }
    assignItem(group, members, bill, opened, mode, out, me);
    onClose();
  };
  const add = () => {
    const n = name.trim();
    if (!n) return;
    const there = members.find((m) => m.active && m.name.toLowerCase() === n.toLowerCase());
    const id = there?.id ?? addMember(group.id, n, members.length, me);
    setClaims((c) => (id in c ? c : toggleClaim(mode, c, id)));
    setName('');
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`Who had ${item.name}?`}
      footer={
        <Button block onClick={save} disabled={tooMuch}>
          <Check size={18} aria-hidden /> Done
        </Button>
      }
    >
      {/* tall enough for the list of ways to split, and its explanations */}
      <div className="min-h-[27rem]">
      <div className="mb-3 flex items-center justify-between gap-3">
        <span className="money text-[24px] font-bold">{formatMoney(item.amount, cur)}</span>
        <Dropdown
          compact
          label={`How it's split: ${ITEM_MODES.find((m) => m.id === mode)!.label}. Change`}
          value={mode}
          options={MODES}
          onChange={(v) => {
            setMode(v as ItemMode);
            setClaims((c) => claimsFor(v as ItemMode, Object.keys(c)));
          }}
        />
      </div>
      <ul className="space-y-2">
        {members
          .filter((m) => m.active || m.id in claims)
          .map((m) => {
            const on = m.id in claims;
            return (
              <li key={m.id} className={cx('flex items-center gap-2 rounded-2xl pr-3', on ? 'bg-primary text-white' : 'bg-surface2')}>
                <button type="button" aria-pressed={on} onClick={() => setClaims((c) => toggleClaim(mode, c, m.id))} className="flex min-h-14 flex-1 items-center gap-3 pl-3 text-left font-semibold">
                  <Avatar member={m} size={36} />
                  <span className="flex-1">{nameOf(m)}</span>
                  {on && <Check size={20} strokeWidth={3} aria-hidden />}
                </button>
                {on && mode !== 'equal' && (
                  <span className="flex items-center gap-1">
                    {mode === 'exact' && currencySymbol(cur).trim()}
                    <input
                      className="w-20 rounded-xl bg-surface px-2 py-2 text-right font-semibold text-ink tabular outline-none"
                      inputMode="decimal"
                      aria-label={`${nameOf(m)} ${mode === 'percent' ? 'percent' : mode === 'shares' ? 'shares' : 'amount'}`}
                      placeholder={mode === 'exact' ? '0.00' : '0'}
                      value={claims[m.id]}
                      onChange={(e) => {
                        const v = e.target.value.replace(/[^\d.,]/g, '');
                        setClaims((c) => (mode === 'percent' ? setPercent(c, m.id, v) : { ...c, [m.id]: v }));
                      }}
                    />
                    {mode === 'percent' && '%'}
                  </span>
                )}
              </li>
            );
          })}
      </ul>
      {tooMuch && (
        <p role="alert" className="mt-2 text-[14px] font-semibold text-owe">
          That's {Math.round(percentTotal(claims))}%. It can't be more than 100%.
        </p>
      )}
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Someone else" aria-label="Someone else's name" maxLength={40} />
        <Button type="submit" variant="secondary" disabled={!name.trim()}>
          <UserPlus size={18} aria-hidden /> Add
        </Button>
      </form>
      </div>
    </Modal>
  );
}
