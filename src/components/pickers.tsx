import { Check, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { allCurrencies, commonCurrencies, currencyName } from '../lib/currencies';
import { currencySymbol } from '../lib/money';
import { CATEGORIES } from '../lib/categories';
import { Modal, cx, inputCls } from './ui';

export function CurrencyPicker({ open, value, onClose, onPick }: { open: boolean; value: string; onClose: () => void; onPick: (c: string) => void }) {
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const all = allCurrencies();
    const s = q.trim().toLowerCase();
    const matches = all.filter((c) => !s || c.toLowerCase().includes(s) || currencyName(c).toLowerCase().includes(s));
    if (s) return matches;
    const common = commonCurrencies();
    return [...common, ...matches.filter((c) => !common.includes(c)).sort()];
  }, [q]);
  return (
    <Modal open={open} onClose={onClose} title="Currency" full>
      <div className="relative mb-3">
        <Search size={18} className="absolute top-1/2 left-4 -translate-y-1/2 text-ink2" aria-hidden />
        <input autoFocus className={cx(inputCls, 'pl-11')} placeholder="Search currencies" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search currencies" />
      </div>
      <ul className="divide-y divide-line">
        {list.map((c) => (
          <li key={c}>
            <button
              type="button"
              onClick={() => {
                onPick(c);
                onClose();
                setQ('');
              }}
              className="flex min-h-12 w-full items-center gap-3 px-1 text-left"
            >
              <span className="w-12 font-bold">{c}</span>
              <span className="flex-1 text-ink2">{currencyName(c)}</span>
              <span className="text-ink2">{currencySymbol(c).trim()}</span>
              {c === value && <Check size={20} className="text-primary-text" aria-label="selected" />}
            </button>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

const EMOJIS = ['✈️', '🏝️', '🏔️', '🏕️', '🚗', '🏠', '🛋️', '❤️', '🍽️', '🍻', '🎉', '⚽', '🎿', '🏖️', '🗺️', '🎒', '💼', '🎓', '👨‍👩‍👧', '🐶', '🛒', '🎄', '🎂', '💸', '🌏', '🚢', '🚆', '🏨', '🎸', '🧗'];

export function EmojiPicker({ value, onChange }: { value: string; onChange: (e: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Emoji">
      {EMOJIS.map((e) => (
        <button
          key={e}
          type="button"
          role="radio"
          aria-checked={value === e}
          aria-label={e}
          onClick={() => onChange(e)}
          className={cx('flex h-12 w-12 items-center justify-center rounded-2xl text-[26px]', value === e ? 'bg-sel ring-3 ring-primary' : 'bg-surface2')}
        >
          {e}
        </button>
      ))}
    </div>
  );
}

export const COVER_COLORS = [
  { id: 'sage', value: '#4F7D59', label: 'Sage' },
  { id: 'mustard', value: '#E9B949', label: 'Mustard' },
  { id: 'blue', value: '#2563EB', label: 'Blue' },
  { id: 'orange', value: '#C2410C', label: 'Orange' },
  { id: 'teal', value: '#0F766E', label: 'Teal' },
  { id: 'purple', value: '#7C3AED', label: 'Purple' },
  { id: 'slate', value: '#334155', label: 'Slate' },
  { id: 'pink', value: '#BE185D', label: 'Pink' },
];

export function ColorPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Cover colour">
      {COVER_COLORS.map((c) => (
        <button
          key={c.id}
          type="button"
          role="radio"
          aria-checked={value === c.value}
          onClick={() => onChange(c.value)}
          className={cx('flex min-h-11 items-center gap-2 rounded-full border-2 py-1 pr-3 pl-1 text-[14px] font-semibold', value === c.value ? 'border-ink' : 'border-transparent bg-surface2')}
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-full text-white" style={{ background: c.value }}>
            {value === c.value && <Check size={18} aria-hidden />}
          </span>
          {c.label}
        </button>
      ))}
    </div>
  );
}

export function CategoryPicker({ open, value, onClose, onPick }: { open: boolean; value: string; onClose: () => void; onPick: (id: string) => void }) {
  return (
    <Modal open={open} onClose={onClose} title="Category">
      <div className="grid grid-cols-3 gap-2">
        {CATEGORIES.filter((c) => c.id !== 'payment').map((c) => (
          <button
            key={c.id}
            type="button"
            onClick={() => {
              onPick(c.id);
              onClose();
            }}
            className={cx('flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl p-2 text-center text-[12px] font-semibold', value === c.id ? 'bg-sel text-ink ring-2 ring-primary' : 'bg-surface2 text-ink2')}
            aria-pressed={value === c.id}
          >
            <c.icon size={24} aria-hidden />
            {c.label}
          </button>
        ))}
      </div>
    </Modal>
  );
}
