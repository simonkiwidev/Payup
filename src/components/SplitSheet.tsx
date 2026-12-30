import { Check, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { claimsFor, ITEM_MODES, percentTotal, setPercent, toggleClaim, type TypedClaims } from '../lib/itemised';
import { currencySymbol, formatMoney } from '../lib/money';
import type { ItemMode, Member } from '../lib/types';
import { Dropdown } from './Dropdown';
import { SplitLines } from './SplitLines';
import { Avatar, Button, Modal, cx, inputCls } from './ui';

export const modeOptions = ITEM_MODES.map((m) => ({ value: m.id, label: m.label, info: m.info }));
const personModes = modeOptions.filter((m) => m.value !== 'bill');

interface Common {
  title: string;
  /** who can be picked */
  people: Member[];
  me: string | null;
  /** add someone new (or find them if they're already here); returns their id */
  onAdd: (name: string) => string;
  onClose: () => void;
}

function AddName({ onAdd }: { onAdd: (name: string) => void }) {
  const [name, setName] = useState('');
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!name.trim()) return;
        onAdd(name.trim());
        setName('');
      }}
    >
      <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} placeholder="Someone else" aria-label="Someone else's name" maxLength={40} />
      <Button type="submit" variant="secondary" disabled={!name.trim()}>
        <UserPlus size={18} aria-hidden /> Add
      </Button>
    </form>
  );
}

/** Who shares an item, and how much of it each person has. */
export function SplitSheet({
  title,
  name,
  amount,
  currency,
  mode: startMode,
  claims: startClaims,
  people,
  me,
  onAdd,
  onSave,
  onLines,
  onClose,
}: Common & { name: string; amount: number; currency: string; mode: ItemMode; claims: TypedClaims; onSave: (mode: ItemMode, claims: TypedClaims) => void; onLines: (n: number) => void }) {
  const [mode, setMode] = useState<ItemMode>(startMode);
  const [claims, setClaims] = useState<TypedClaims>(startClaims);
  const nameOf = (m: Member) => (m.id === me ? 'Me' : m.name);
  const tooMuch = mode === 'percent' && percentTotal(claims) > 100.1;
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      footer={
        <Button
          block
          disabled={tooMuch}
          onClick={() => {
            onSave(mode, claims);
            onClose();
          }}
        >
          <Check size={18} aria-hidden /> Done
        </Button>
      }
    >
      {/* tall enough for the list of ways to split, and its explanations */}
      <div className="min-h-[24rem]">
        <div className="mb-3 flex items-center justify-between gap-3">
          <span className="money text-[24px] font-bold">{formatMoney(amount, currency)}</span>
          <Dropdown
            compact
            label={`How it's split: ${ITEM_MODES.find((m) => m.id === mode)!.label}. Change`}
            value={mode}
            options={personModes}
            onChange={(v) => {
              if (v === mode) return;
              setMode(v as ItemMode);
              setClaims((c) => claimsFor(v as ItemMode, Object.keys(c)));
            }}
          />
        </div>
        <ul className="space-y-2">
          {people.map((m) => {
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
                    {mode === 'exact' && currencySymbol(currency).trim()}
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
        <AddName
          onAdd={(n) => {
            const id = onAdd(n);
            setClaims((c) => (id in c ? c : toggleClaim(mode, c, id)));
          }}
        />
        <SplitLines
          name={name}
          amount={amount}
          currency={currency}
          className="mt-3 text-primary-text"
          onSplit={(n) => {
            onLines(n);
            onClose();
          }}
        />
      </div>
    </Modal>
  );
}

/** An item that's all one other person's: tap who, or add them. */
export function ForSheet({ title, people, me, picked, onAdd, onPick, onClose }: Common & { picked?: string; onPick: (id: string | null) => void }) {
  const pick = (id: string | null) => {
    onPick(id);
    onClose();
  };
  const others = people.filter((m) => m.id !== me);
  return (
    <Modal open onClose={onClose} title={title}>
      {others.length === 0 && <p className="text-[15px] text-ink2">Nobody else is on the bill yet. Add their name.</p>}
      <ul className="space-y-2">
        {others.map((m) => {
          const on = m.id === picked;
          return (
            <li key={m.id}>
              <button type="button" aria-pressed={on} onClick={() => pick(on ? null : m.id)} className={cx('flex min-h-14 w-full items-center gap-3 rounded-2xl px-3 text-left font-semibold', on ? 'bg-primary text-white' : 'bg-surface2')}>
                <Avatar member={m} size={36} />
                <span className="flex-1">{m.name}</span>
                {on && <Check size={20} strokeWidth={3} aria-hidden />}
              </button>
            </li>
          );
        })}
      </ul>
      <AddName onAdd={(n) => pick(onAdd(n))} />
    </Modal>
  );
}
