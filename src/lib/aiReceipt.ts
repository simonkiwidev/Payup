/**
 * "Try AI reading": sends the photo to our own Cloudflare worker (worker/ai.js) and
 * tidies what comes back. The answer comes from an AI model, so nothing in it is trusted.
 */
import { auth } from './firebase';
import type { ReceiptGuess } from './receiptParse';
import type { ReceiptItem } from './receiptParse';

export interface AiReading {
  guess: ReceiptGuess;
  items: ReceiptItem[];
}

const money = (v: unknown): string | undefined => {
  const n = Number(typeof v === 'string' ? v.replace(/[^\d.-]/g, '') : v);
  return Number.isFinite(n) && n !== 0 && Math.abs(n) < 1e10 ? n.toFixed(2) : undefined;
};
const words = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, max) : '');

export function fromAi(data: unknown): AiReading {
  const d = (data ?? {}) as Record<string, unknown>;
  const items: ReceiptItem[] = [];
  for (const raw of Array.isArray(d.items) ? d.items.slice(0, 60) : []) {
    const i = (raw ?? {}) as Record<string, unknown>;
    let amount = money(i.amount);
    const name = words(i.name, 56);
    if (!amount || !name) continue;
    const discount = i.kind === 'discount';
    if (discount && !amount.startsWith('-')) amount = `-${amount}`;
    const qty = Math.floor(Number(i.qty));
    items.push({ name: qty > 1 && qty < 100 ? `${qty}x ${name}` : name, amount, mode: discount || i.kind === 'charge' ? 'bill' : 'equal' });
  }
  const total = money(d.total);
  const date = words(d.date, 10);
  const currency = words(d.currency, 3).toUpperCase();
  return {
    guess: {
      total: total && !total.startsWith('-') ? total : undefined,
      date: /^\d{4}-\d{2}-\d{2}$/.test(date) && !Number.isNaN(Date.parse(date)) ? date : undefined,
      currency: /^[A-Z]{3}$/.test(currency) ? currency : undefined,
      merchant: words(d.merchant, 40) || undefined,
    },
    items,
  };
}

/** A smaller JPEG: quicker to send and cheaper to read. */
async function shrink(file: Blob): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * scale);
  c.height = Math.round(img.height * scale);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('image'))), 'image/jpeg', 0.85));
}

/** Errors are thrown with a message that can be shown as it is. */
export async function aiReadReceipt(file: Blob): Promise<AiReading> {
  if (!navigator.onLine) throw new Error('AI reading needs internet.');
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch('/api/read-receipt', { method: 'POST', headers: { authorization: `Bearer ${token ?? ''}`, 'content-type': 'image/jpeg' }, body: await shrink(file) }).catch(() => null);
  if (res?.status === 429) {
    const { error } = await res.json().catch(() => ({ error: '' }));
    throw new Error(error === 'allowance' ? "Today's free AI readings are used up. Try tomorrow, or type it in." : 'Too many tries. Wait a minute and try again.');
  }
  if (!res) throw new Error("Couldn't reach AI reading. Check your internet and try again.");
  if (!res.ok) {
    const { error, detail } = await res.json().catch(() => ({ error: '', detail: '' }));
    if (res.status === 401) throw new Error("AI reading couldn't check who you are. Close and reopen PayUp, then try again. (401)");
    if (error !== 'unreadable') throw new Error(`AI reading isn't working right now. (${res.status})`);
    throw new Error(`AI couldn't read it. (${res.status}${detail ? `: ${detail}` : ''})`);
  }
  const out = fromAi(await res.json().catch(() => null));
  if (!out.items.length && !out.guess.total) throw new Error("AI couldn't read it either. Try a clearer photo, or type it in.");
  return out;
}
