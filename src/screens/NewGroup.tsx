import { Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ColorPicker, COVER_COLORS, CurrencyPicker, EmojiPicker } from '../components/pickers';
import { Button, Field, Header, IconButton, Screen, Segmented, inputCls } from '../components/ui';
import { createGroup } from '../data/api';
import { useStore } from '../data/store';
import { currencyName } from '../lib/currencies';
import { prefs } from '../lib/prefs';
import type { GroupType } from '../lib/types';

const TYPE_EMOJI: Record<GroupType, string> = { trip: '✈️', home: '🏠', couple: '❤️', other: '💸' };

export default function NewGroup() {
  const nav = useNavigate();
  const { uid } = useStore();
  const [name, setName] = useState('');
  const [type, setType] = useState<GroupType>('trip');
  const [emoji, setEmoji] = useState('✈️');
  const [emojiTouched, setEmojiTouched] = useState(false);
  const [currency, setCurrency] = useState(prefs.getDefaultCurrency());
  const [color, setColor] = useState(COVER_COLORS[0].value);
  const [myName, setMyName] = useState(prefs.getName());
  const [others, setOthers] = useState<string[]>(['']);
  const [pickCur, setPickCur] = useState(false);
  const home = prefs.getDefaultCurrency();
  const [settleCurrency, setSettleCurrency] = useState<string | null>(null); // null = my home currency
  const [pickSettle, setPickSettle] = useState(false);

  const canSave = name.trim() && myName.trim() && uid;

  return (
    <Screen className="anim-sheet">
      <Header title="New group" back />
      <form
        className="space-y-6 px-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!canSave) return;
          const id = createGroup({ name, emoji, type, currency, settleCurrency: settleCurrency ?? home, coverColor: color, myName, others: others.filter((o) => o.trim()) });
          nav(`/g/${id}`, { replace: true });
        }}
      >
        <Field label="Group name">
          <input autoFocus className={inputCls + ' text-[18px] font-semibold'} placeholder="e.g. Bali trip" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />
        </Field>
        <div>
          <span className="mb-2 block text-[13px] font-semibold text-ink2">Type</span>
          <Segmented
            label="Group type"
            value={type}
            onChange={(t) => {
              setType(t);
              if (!emojiTouched) setEmoji(TYPE_EMOJI[t]);
            }}
            options={[
              { value: 'trip', label: 'Trip' },
              { value: 'home', label: 'Home' },
              { value: 'couple', label: 'Couple' },
              { value: 'other', label: 'Other' },
            ]}
          />
        </div>
        <div>
          <span className="mb-2 block text-[13px] font-semibold text-ink2">Emoji</span>
          <EmojiPicker
            value={emoji}
            onChange={(e) => {
              setEmoji(e);
              setEmojiTouched(true);
            }}
          />
        </div>
        <div>
          <span className="mb-2 block text-[13px] font-semibold text-ink2">Cover colour</span>
          <ColorPicker value={color} onChange={setColor} />
        </div>
        <Field label="Expenses usually in" hint="New expenses start in this currency, and balances are kept in it. Any expense can still use another currency.">
          <button type="button" className={inputCls + ' flex items-center justify-between text-left'} onClick={() => setPickCur(true)} aria-label={`Expense currency ${currency}. Change`}>
            <span>
              <b>{currency}</b> · {currencyName(currency)}
            </span>
            <span className="text-primary-text font-semibold">Change</span>
          </button>
        </Field>
        <Field label="Settle up in" hint="The currency you'll pay each other back in, e.g. spend in THB on the trip, settle in SGD at home. You can change it any time.">
          <button type="button" className={inputCls + ' flex items-center justify-between text-left'} onClick={() => setPickSettle(true)} aria-label={`Settle-up currency ${settleCurrency ?? home}. Change`}>
            <span>
              <b>{settleCurrency ?? home}</b> · {currencyName(settleCurrency ?? home)}
              {(settleCurrency ?? home) === currency ? <span className="text-ink2"> (same)</span> : !settleCurrency && <span className="text-ink2"> (your home currency)</span>}
            </span>
            <span className="text-primary-text font-semibold">Change</span>
          </button>
        </Field>
        <div>
          <span className="mb-2 block text-[13px] font-semibold text-ink2">Members</span>
          <div className="space-y-2">
            <input className={inputCls} aria-label="Your name" value={myName} onChange={(e) => setMyName(e.target.value)} placeholder="Your name" />
            {others.map((o, i) => (
              <div key={i} className="flex gap-2">
                <input
                  className={inputCls}
                  aria-label={`Member ${i + 2} name`}
                  placeholder="Friend's name"
                  value={o}
                  onChange={(e) => setOthers((s) => s.map((x, k) => (k === i ? e.target.value : x)))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      if (o.trim()) setOthers((s) => [...s, '']);
                    }
                  }}
                />
                <IconButton label="Remove" onClick={() => setOthers((s) => (s.length > 1 ? s.filter((_, k) => k !== i) : ['']))}>
                  <X size={20} />
                </IconButton>
              </div>
            ))}
            <Button variant="ghost" onClick={() => setOthers((s) => [...s, ''])}>
              <Plus size={18} aria-hidden /> Add person
            </Button>
            <p className="text-[13px] text-ink2">You can add more people later, or they can add themselves from the invite link.</p>
          </div>
        </div>
        <Button type="submit" block disabled={!canSave}>
          Create group
        </Button>
      </form>
      <CurrencyPicker open={pickCur} value={currency} onClose={() => setPickCur(false)} onPick={setCurrency} />
      <CurrencyPicker open={pickSettle} value={settleCurrency ?? home} onClose={() => setPickSettle(false)} onPick={(c) => setSettleCurrency(c)} />
    </Screen>
  );
}
