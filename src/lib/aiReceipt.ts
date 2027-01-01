/**
 * "Try AI reading": sends the photo to our own Cloudflare worker (worker/ai.js) and
 * tidies what comes back. The answer comes from an AI model, so nothing in it is trusted.
 */
import { auth } from './firebase';
import { straightPhoto } from './ocr';
import { currencySymbol } from './money';
import { placeCurrency } from './placeCurrency';
import { misread, receiptDate, type ReceiptGuess } from './receiptParse';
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

const cents = (v: string) => Math.round(Number(v) * 100);

/**
 * Tax and service are a percentage of what came before them, so they can be checked. Corrects a
 * misread percentage in the name ("GST 5%" when it works out as exactly 9%). True if one was right
 * as printed, which means the items above it add up properly.
 */
function checkPercents(items: ReceiptItem[]): boolean {
  const food = items.filter((i) => i.mode === 'equal').reduce((a, i) => a + cents(i.amount), 0);
  let running = food;
  let proven = false;
  for (const i of items.filter((x) => x.mode === 'bill')) {
    const amount = cents(i.amount);
    const m = /(\d+(?:\.\d+)?)\s?%/.exec(i.name);
    const is = (pct: number, base: number) => base > 0 && Math.abs((base * pct) / 100 - amount) <= 1;
    // a small bill can match several percentages by chance, so it proves nothing
    if (m && amount >= 200) {
      if (is(Number(m[1]), food) || is(Number(m[1]), running)) proven = true;
      else if (proven) {
        const pct = Math.round((amount / running) * 100);
        if (pct > 0 && is(pct, running)) i.name = i.name.replace(m[0], `${pct}%`);
      }
    }
    running += amount;
  }
  return proven;
}

/** Is this currency's code or own symbol in the text? A plain "$" could be anyone's, so it doesn't count. */
const printed = (code: string, text: string) => {
  const sym = currencySymbol(code).trim();
  return text.toUpperCase().includes(code) || (sym !== '$' && text.includes(sym));
};

export function fromAi(data: unknown): AiReading {
  const d = (data ?? {}) as Record<string, unknown>;
  const items: ReceiptItem[] = [];
  // a place called "io" has items like "iO BEER", which look like "10 BEER"
  const io = /^[il1|]o\b/i.test(words(d.merchant, 40));
  for (const raw of Array.isArray(d.items) ? d.items.slice(0, 60) : []) {
    const i = (raw ?? {}) as Record<string, unknown>;
    let amount = money(i.amount);
    let name = words(i.name, 56);
    if (!amount || !name) continue;
    const discount = i.kind === 'discount';
    if (discount && !amount.startsWith('-')) amount = `-${amount}`;
    // the copied row is the better witness for the quantity
    const lead = /^(\d{1,2})\s*[x×]?\s+(?=\S*\p{L}|\d+\s)/iu.exec(words(i.row, 80).replace(/^7\s?-?up\b/i, ''));
    let qty = lead ? Number(lead[1]) : Math.floor(Number(i.qty)) || 1;
    if (qty > 1 && qty !== 10) name = name.replace(new RegExp(`^${qty}\\s*[x×]?\\s+(?=\\p{L})`, 'iu'), '');
    if (io && qty === 10) {
      qty = Number(i.qty) > 0 && Number(i.qty) < 10 ? Math.floor(Number(i.qty)) : 1;
      if (!/^(10|[il1]o)\s/i.test(name)) name = `iO ${name}`;
    }
    if (io) name = name.replace(/^10\s+(?=\p{L})/u, 'iO ');
    // ten or more of something is more likely a misreading: one line is easy to correct, ten aren't
    if (qty > 9) {
      if (!name.startsWith(String(qty))) name = `${qty} ${name}`;
      qty = 1;
    }
    items.push({ name, amount, mode: discount || i.kind === 'charge' ? 'bill' : 'equal', qty: Math.max(1, qty) });
  }
  const itemsAddUp = checkPercents(items);
  let total = money(d.total);
  // the tax proves the items are right, so a total that's one look-alike digit out (432.64 for 432.84) was misread
  const sum = items.reduce((a, i) => a + cents(i.amount), 0);
  if (total && itemsAddUp && misread(sum, cents(total))) total = (sum / 100).toFixed(2);
  const place = typeof d.place_text === 'string' ? d.place_text.slice(0, 500) : '';
  const currency = words(d.currency, 3).toUpperCase();
  return {
    guess: {
      total: total && !total.startsWith('-') ? total : undefined,
      date: receiptDate(words(d.date, 10)),
      // only if it's really printed, or the address and tax number say so: asked for a currency, AI tends to make one up
      currency: /^[A-Z]{3}$/.test(currency) && printed(currency, words(d.currency_text, 20)) ? currency : placeCurrency(place, words(d.currency_text, 20).includes('$')),
      merchant: words(d.merchant, 40) || undefined,
    },
    items,
  };
}

/** Errors are thrown with a message that can be shown as it is. */
export async function aiReadReceipt(file: Blob): Promise<AiReading> {
  if (!navigator.onLine) throw new Error('AI reading needs internet.');
  const token = await auth.currentUser?.getIdToken();
  const res = await fetch('/api/read-receipt', { method: 'POST', headers: { authorization: `Bearer ${token ?? ''}`, 'content-type': 'image/jpeg' }, body: await straightPhoto(file) }).catch(() => null);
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
