import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { randomId } from '../lib/id';
import type { PaymentDetail } from '../lib/types';
import { CurrencyPicker } from './pickers';
import { IconButton, inputCls } from './ui';

const METHODS = ['PayNow', 'PayLah!', 'Bank transfer', 'PayID', 'Wise', 'Revolut', 'PromptPay', 'PayPal', 'Venmo', 'Cash'];

/** Edit a list of "how to pay me" entries: method, details, optional currency. */
export function PaymentDetailsEditor({ value, onChange }: { value: PaymentDetail[]; onChange: (v: PaymentDetail[]) => void }) {
  const [picking, setPicking] = useState<string | null>(null);
  const update = (id: string, patch: Partial<PaymentDetail>) => onChange(value.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  return (
    <div className="space-y-3">
      {value.map((d, i) => (
        <div key={d.id} className="space-y-2 rounded-2xl bg-surface2 p-3">
          <div className="flex gap-2">
            <input
              className={inputCls}
              list="payup-pay-methods"
              aria-label={`Payment method ${i + 1}`}
              placeholder="Method, e.g. PayNow"
              value={d.method}
              maxLength={30}
              onChange={(e) => update(d.id, { method: e.target.value })}
            />
            <button
              type="button"
              onClick={() => setPicking(d.id)}
              className="min-h-11 shrink-0 rounded-2xl border border-line bg-surface px-3 text-[14px] font-semibold"
              aria-label={`Currency for payment method ${i + 1}: ${d.currency || 'any'}. Change`}
            >
              {d.currency || 'Any currency'}
            </button>
            <IconButton label={`Remove payment method ${i + 1}`} onClick={() => onChange(value.filter((x) => x.id !== d.id))}>
              <Trash2 size={18} />
            </IconButton>
          </div>
          <input
            className={inputCls}
            aria-label={`Payment details ${i + 1}`}
            placeholder="e.g. 9123 4567, or 12-3456-7890123-00"
            value={d.value}
            maxLength={120}
            onChange={(e) => update(d.id, { value: e.target.value })}
          />
          {d.currency && (
            <button type="button" className="text-[13px] font-semibold text-primary-text underline" onClick={() => update(d.id, { currency: '' })}>
              Use for any currency
            </button>
          )}
        </div>
      ))}
      <button
        type="button"
        onClick={() => onChange([...value, { id: randomId(8), method: value.length ? '' : 'PayNow', value: '', currency: '' }])}
        className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold text-primary-text"
      >
        <Plus size={18} aria-hidden /> Add a way to pay
      </button>
      <datalist id="payup-pay-methods">
        {METHODS.map((m) => (
          <option key={m} value={m} />
        ))}
      </datalist>
      <CurrencyPicker
        open={Boolean(picking)}
        value={value.find((d) => d.id === picking)?.currency ?? ''}
        onClose={() => setPicking(null)}
        onPick={(c) => picking && update(picking, { currency: c })}
      />
    </div>
  );
}
