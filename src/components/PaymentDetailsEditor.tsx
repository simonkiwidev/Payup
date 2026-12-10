import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { randomId } from '../lib/id';
import { methodFor, PAY_METHODS } from '../lib/payMethods';
import type { PaymentDetail } from '../lib/types';
import { CurrencyPicker } from './pickers';
import { IconButton, Modal, inputCls } from './ui';

/** Edit "how to pay me": pick from popular methods, each with the right fields. */
export function PaymentDetailsEditor({ value, onChange }: { value: PaymentDetail[]; onChange: (v: PaymentDetail[]) => void }) {
  const [picking, setPicking] = useState<string | null>(null);
  const [choosing, setChoosing] = useState(false);
  const update = (id: string, patch: Partial<PaymentDetail>) => onChange(value.map((d) => (d.id === id ? { ...d, ...patch } : d)));

  return (
    <div className="space-y-3">
      {value.map((d) => {
        const m = methodFor(d.method);
        const isOther = m.id === 'other';
        return (
          <div key={d.id} className="space-y-2 rounded-2xl bg-surface2 p-3">
            <div className="flex items-center gap-2">
              {isOther ? (
                <input className={inputCls} aria-label="Payment method name" placeholder="Method, e.g. Cash" value={d.method === 'Other' ? '' : d.method} maxLength={30} onChange={(e) => update(d.id, { method: e.target.value || 'Other' })} />
              ) : (
                <span className="flex-1 text-[17px] font-bold">{m.label}</span>
              )}
              <button
                type="button"
                onClick={() => setPicking(d.id)}
                className="min-h-11 shrink-0 rounded-full border border-line bg-surface px-3 text-[14px] font-semibold"
                aria-label={`Currency for ${d.method}: ${d.currency || 'any'}. Change`}
              >
                {d.currency || 'Any currency'}
              </button>
              <IconButton label={`Remove ${d.method}`} onClick={() => onChange(value.filter((x) => x.id !== d.id))}>
                <Trash2 size={18} />
              </IconButton>
            </div>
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
          </div>
        );
      })}
      <button type="button" onClick={() => setChoosing(true)} className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold text-primary-text">
        <Plus size={18} aria-hidden /> Add a way to get paid
      </button>

      <Modal open={choosing} onClose={() => setChoosing(false)} title="How can people pay you?">
        <div className="grid grid-cols-2 gap-2">
          {PAY_METHODS.map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => {
                onChange([...value, { id: randomId(8), method: m.label, value: '', currency: m.currency ?? '' }]);
                setChoosing(false);
              }}
              className="flex min-h-16 flex-col items-start justify-center rounded-2xl bg-surface2 px-3 py-2 text-left hover:ring-2 hover:ring-primary"
            >
              <span className="font-bold">{m.label}</span>
              <span className="text-[12px] text-ink2">
                {m.region}
                {m.currency ? ` · ${m.currency}` : ''}
              </span>
            </button>
          ))}
        </div>
      </Modal>
      <CurrencyPicker open={Boolean(picking)} value={value.find((d) => d.id === picking)?.currency ?? ''} onClose={() => setPicking(null)} onPick={(c) => picking && update(picking, { currency: c })} />
    </div>
  );
}
