import { Copy, Star } from 'lucide-react';
import { payParts } from '../lib/payMethods';
import type { PaymentDetail } from '../lib/types';
import { useToast } from './toast';

/** How to pay someone, with a copy button for each thing a bank app asks for separately. */
export function PayDetailList({ details }: { details: PaymentDetail[] }) {
  const toast = useToast();
  const copy = async (text: string, what: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast(`${what} copied`);
    } catch {
      toast("Couldn't copy", undefined, 'error');
    }
  };
  const button = (value: string, what: string) => (
    <button type="button" onClick={() => copy(value, what)} className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full" aria-label={`Copy ${what}`}>
      <Copy size={18} aria-hidden />
    </button>
  );
  return (
    <ul className="space-y-1">
      {details.map((d) => {
        const parts = payParts(d);
        const method = d.method || 'Pay';
        return (
          <li key={d.id}>
            <div className="flex items-center gap-2">
              <span className="min-w-0 flex-1 text-[15px]">
                <b>{method}</b>
                {d.preferred && (
                  <span className="ml-1 inline-flex items-center gap-0.5 rounded-full bg-primary/15 px-2 align-middle text-[11px] font-bold text-primary-text">
                    <Star size={11} aria-hidden fill="currentColor" /> Preferred
                  </span>
                )}
                {d.currency && <span className="text-[13px] text-ink2"> ({d.currency})</span>}
                {!parts && <>: <span className="break-all select-all">{d.value}</span></>}
                {d.accountName && <span className="text-ink2"> ({d.accountName})</span>}
              </span>
              {!parts && button(d.value, `${method} details`)}
            </div>
            {parts?.map((p) => (
              <div key={p.label} className="flex min-h-8 items-center gap-2 text-[15px]">
                <span className="min-w-0 flex-1">
                  <span className="text-ink2">{p.label}</span> <span className="tabular font-semibold select-all">{p.value}</span>
                </span>
                {!p.noCopy && button(p.value, p.label)}
              </div>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
