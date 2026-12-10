import { Plus, Star, Trash2 } from 'lucide-react';
import { Dropdown } from './Dropdown';
import { useState } from 'react';
import { randomId } from '../lib/id';
import { methodFor, PAY_METHODS } from '../lib/payMethods';
import type { PaymentDetail } from '../lib/types';
import { CurrencyPicker } from './pickers';
import { IconButton, cx, inputCls } from './ui';

/** Edit "how to pay me": pick from popular methods, each with the right fields. */
export function PaymentDetailsEditor({ value, onChange }: { value: PaymentDetail[]; onChange: (v: PaymentDetail[]) => void }) {
  const [picking, setPicking] = useState<string | null>(null);
  const update = (id: string, patch: Partial<PaymentDetail>) => onChange(value.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  const options = PAY_METHODS.map((m) => ({ value: m.id, label: m.label, hint: `${m.region}${m.currency ? ` · ${m.currency}` : ''}` }));
  const byId = (id: string) => PAY_METHODS.find((m) => m.id === id)!;

  return (
    <div className="space-y-3">
      {value.length > 1 && <p className="text-[13px] text-ink2">Tap “Mark as preferred” on the ones you’d rather be paid with. They show first; the others stay as options.</p>}
      {value.map((d) => {
        const m = methodFor(d.method);
        const isOther = m.id === 'other';
        return (
          <div key={d.id} className="space-y-2 rounded-2xl bg-surface2 p-3">
            <div className="flex items-center gap-2">
              <Dropdown
                className="min-w-0 flex-1"
                label={`Payment method: ${d.method}. Change`}
                value={m.id}
                options={options}
                onChange={(id) => {
                  const nm = byId(id);
                  update(d.id, { method: nm.label, currency: nm.currency ?? d.currency ?? '' });
                }}
              />
              <button
                type="button"
                onClick={() => setPicking(d.id)}
                className="min-h-12 shrink-0 rounded-2xl border border-line bg-surface px-3 text-[14px] font-semibold"
                aria-label={`Currency for ${d.method}: ${d.currency || 'any'}. Change`}
              >
                {d.currency || 'Any'}
              </button>
              <IconButton label={`Remove ${d.method}`} onClick={() => onChange(value.filter((x) => x.id !== d.id))}>
                <Trash2 size={18} />
              </IconButton>
            </div>
            {isOther && (
              <input className={inputCls} aria-label="Payment method name" placeholder="Name of the method, e.g. Cash" value={d.method === 'Other' ? '' : d.method} maxLength={30} onChange={(e) => update(d.id, { method: e.target.value || 'Other' })} />
            )}
            <label className="block">
              <span className="mb-1 block text-[13px] font-semibold text-ink2">{m.field}</span>
              <input className={inputCls} aria-label={`${d.method} ${m.field}`} placeholder={m.placeholder} value={d.value} maxLength={120} onChange={(e) => update(d.id, { value: e.target.value })} />
            </label>
            {(m.accountName || d.accountName) && (
              <label className="block">
                <span className="mb-1 block text-[13px] font-semibold text-ink2">Account name (optional)</span>
                <input className={inputCls} aria-label={`${d.method} account name`} placeholder="Name on the account" value={d.accountName ?? ''} maxLength={60} onChange={(e) => update(d.id, { accountName: e.target.value })} />
              </label>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(d.preferred)}
              aria-label={`Preferred: ${d.method}`}
              onClick={() => update(d.id, { preferred: !d.preferred })}
              className={cx(
                'inline-flex min-h-11 items-center gap-2 rounded-full border px-4 text-[14px] font-semibold',
                d.preferred ? 'border-primary bg-primary text-white' : 'border-line bg-surface text-ink2',
              )}
            >
              <Star size={16} aria-hidden fill={d.preferred ? 'currentColor' : 'none'} />
              {d.preferred ? 'Preferred' : 'Mark as preferred'}
            </button>
          </div>
        );
      })}
      <Dropdown
        label="Add a way to get paid"
        options={options}
        onChange={(id) => {
          const m = byId(id);
          onChange([...value, { id: randomId(8), method: m.label, value: '', currency: m.currency ?? '' }]);
        }}
        trigger={
          <span className="inline-flex items-center gap-2 text-primary-text">
            <Plus size={18} aria-hidden /> Add a way to get paid
          </span>
        }
      />
      <CurrencyPicker open={Boolean(picking)} value={value.find((d) => d.id === picking)?.currency ?? ''} onClose={() => setPicking(null)} onPick={(c) => picking && update(picking, { currency: c })} />
    </div>
  );
}
