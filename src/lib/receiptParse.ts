/**
 * Pull the useful bits out of a receipt's text with plain rules (no AI):
 * the total, the date, the currency and the shop name.
 * The text usually comes from on-device OCR, so it allows for common misreads.
 */
import { placeCurrency } from './placeCurrency';

export interface ReceiptGuess {
  /** decimal string with '.' as separator, e.g. "1840.00" */
  total?: string;
  /** how sure we are about the total */
  totalFrom?: 'keyword' | 'largest';
  /** ISO yyyy-mm-dd */
  date?: string;
  currency?: string;
  merchant?: string;
}

// keyword → priority (higher wins). Matched on a normalised, lower-case line.
const TOTAL_WORDS: [RegExp, number][] = [
  [/grand\s*t[o0]t[a4][l1i]/, 10],
  [/รวมทั้งสิ้น|ยอดสุทธิ|ยอดชำระ/, 10],
  [/(amount|balance|total)\s*(due|payable|to\s*pay)/, 9],
  [/net\s*t[o0]t[a4][l1i]|t[o0]t[a4][l1i]\s*(amount|amt|sgd|thb|nzd|aud|usd|incl)/, 8],
  [/t[o0]t[a4][l1i]|ยอดรวม|รวมเงิน/, 6],
  [/\bnett\b|\bto\s*pay\b|\bpayable\b/, 5],
  [/^\s*รวม/, 4],
  [/\bamount\b|\bamt\b/, 2],
];

// lines that look like a total but aren't
const NOT_TOTAL = /sub\s*-?\s*t[o0]t|t[o0]t[a4][l1i]\s*(qty|quantity|items?|pcs|count|savings?|discount)|\b(gst|vat|tax|service|svc|change|cash|tender|tendered|discount|saving|savings|rounding|tip|points?|card\s*no|qty)\b|ภาษี|เงินทอน|ส่วนลด|เงินสด|ก่อนภาษี/;

// lines never used for the "largest amount" fallback
const NOT_FALLBACK = /\b(cash|change|tender|tendered|tel|phone|fax|gst\s*reg|reg\s*no|uen|abn|tax\s*id|card|visa|master|auth|ref|invoice\s*no|receipt\s*no|order\s*no|table|points?)\b|เงินทอน|เงินสด|โทร/;

const AMOUNT = /(?:^|[^\d.,])(\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?![\d])/g;

/** Turn "1,234.56" / "1.234,56" / "12,50" / "180" into "1234.56" style. */
export function normaliseAmount(tok: string): string | null {
  let t = tok;
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
  else t = t.replace(',', '.');
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return null;
  return t.includes('.') ? t.replace(/\.(\d)$/, '.$10') : t;
}

/** Remove things that contain digits but are not amounts (dates, times, percentages, long ids). */
function stripNonAmounts(line: string): string {
  const blank = (m: string) => ' '.repeat(m.length);
  return line
    .replace(/\b\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, blank)
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\s*(am|pm)?\b/gi, blank)
    .replace(/\d+(?:[.,]\d+)?\s*%/g, blank)
    .replace(/\d{7,}/g, blank);
}

/** OCR often reads O for 0, l/I for 1, S for 5 inside numbers; fix those only next to digits. */
function fixDigits(line: string): string {
  return line
    .replace(/(?<=\d[.,]?)[oO](?=[\d.,]|\b)/g, '0')
    .replace(/(?<=\d)[lI|](?=\d)/g, '1')
    .replace(/(?<=\d[.,])[sS](?=\d)/g, '5');
}

function amountsIn(line: string): { value: string; num: number; hasCents: boolean; start: number }[] {
  const out: { value: string; num: number; hasCents: boolean; start: number }[] = [];
  const clean = stripNonAmounts(fixDigits(line));
  for (const m of clean.matchAll(AMOUNT)) {
    const v = normaliseAmount(m[1]);
    if (v) out.push({ value: v, num: Number(v), hasCents: /[.,]\d{2}$/.test(m[1]), start: (m.index ?? 0) + m[0].length - m[1].length });
  }
  return out;
}

function findTotal(lines: string[]): Pick<ReceiptGuess, 'total' | 'totalFrom'> & { line?: number } {
  let best: { prio: number; num: number; value: string; idx: number } | null = null;
  lines.forEach((raw, i) => {
    const line = raw.toLowerCase();
    if (/\b(item|price|qty|qt|description)\b/.test(line) && !amountsIn(raw).length) return;
    if (NOT_TOTAL.test(line) && !/incl|inclusive|grand|nett?\s*t[o0]t/.test(line)) return;
    const hit = TOTAL_WORDS.find(([re]) => re.test(line));
    if (!hit) return;
    let amts = amountsIn(raw);
    // the amount is sometimes on the next line
    if (amts.length === 0 && lines[i + 1] && !NOT_TOTAL.test(lines[i + 1].toLowerCase())) amts = amountsIn(lines[i + 1]);
    if (amts.length === 0) return;
    const a = amts[amts.length - 1];
    if (a.num > 10_000_000) return;
    const prio = hit[1];
    if (!best || prio > best.prio || (prio === best.prio && a.num > best.num)) best = { prio, num: a.num, value: a.value, idx: i };
  });
  if (best) return { total: (best as { value: string }).value, totalFrom: 'keyword', line: (best as { idx: number }).idx };

  // fallback: the largest amount with cents, ignoring cash/change/phone lines
  let largest: { num: number; value: string } | null = null;
  for (const raw of lines) {
    if (NOT_FALLBACK.test(raw.toLowerCase())) continue;
    for (const a of amountsIn(raw)) {
      if (!a.hasCents || a.num > 1_000_000) continue;
      if (!largest || a.num > largest.num) largest = a;
    }
  }
  return largest ? { total: largest.value, totalFrom: 'largest' } : {};
}

const MONTHS: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };

function makeDate(y: number, m: number, d: number, today: Date): string | null {
  if (y < 100) y += 2000;
  if (y > 2400) y -= 543; // Thai Buddhist calendar
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null;
  const t = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  if (dt.getTime() > t + 2 * 86400000) return null; // receipts aren't from the future
  if (dt.getTime() < t - 3 * 366 * 86400000) return null; // or very old
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/**
 * A YYYY-MM-DD date read by AI, if a receipt could have it. A year that's too old or in the future
 * but one look-alike digit from this year or last (2020 for 2026) is put right; otherwise no date.
 */
export function receiptDate(iso: string, today = new Date()): string | undefined {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) return undefined;
  const as = (y: number) => makeDate(y, +m[2], +m[3], today);
  const ok = as(+m[1]);
  if (ok) return ok;
  const now = today.getFullYear();
  for (const y of [now, now - 1]) {
    const fixed = misread(+m[1], y, ['06', '60']) && as(y);
    if (fixed) return fixed;
  }
  return undefined;
}

export function findDate(text: string, today = new Date()): string | undefined {
  const t = text.toLowerCase();
  // 2026-12-25 / 2026/12/25
  for (const m of t.matchAll(/\b(\d{4})[/.-](\d{1,2})[/.-](\d{1,2})\b/g)) {
    const r = makeDate(+m[1], +m[2], +m[3], today);
    if (r) return r;
  }
  // 25/12/2026, 25-12-26, 25.12.2026 (day first unless that's impossible)
  for (const m of t.matchAll(/\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})\b/g)) {
    const a = +m[1];
    const b = +m[2];
    const y = +m[3];
    const r = (b > 12 && a <= 12 ? makeDate(y, a, b, today) : makeDate(y, b, a, today)) ?? makeDate(y, a, b, today);
    if (r) return r;
  }
  // 25 Dec 2026 / 25-Dec-26
  for (const m of t.matchAll(/\b(\d{1,2})[\s-]*(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*[\s,-]*(\d{2,4})\b/g)) {
    const r = makeDate(+m[3], MONTHS[m[2]], +m[1], today);
    if (r) return r;
  }
  // Dec 25, 2026
  for (const m of t.matchAll(/\b(jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*\.?\s+(\d{1,2}),?\s+(\d{2,4})\b/g)) {
    const r = makeDate(+m[3], MONTHS[m[1]], +m[2], today);
    if (r) return r;
  }
  return undefined;
}

const CURRENCY_SIGNS: [RegExp, string][] = [
  [/\bs\$|\bsgd\b|sing\s*dollar/i, 'SGD'],
  [/\bnz\$|\bnzd\b/i, 'NZD'],
  [/\ba\$|\baud\b/i, 'AUD'],
  [/\bhk\$|\bhkd\b/i, 'HKD'],
  [/\bus\$|\busd\b/i, 'USD'],
  [/฿|\bthb\b|\bbaht\b|บาท/i, 'THB'],
  [/€|\beur\b/i, 'EUR'],
  [/£\s?\d|\d\s?£|\bgbp\b/i, 'GBP'],
  [/\bmyr\b|\brm\s?\d/i, 'MYR'],
  [/\bidr\b|\brp\.?\s?\d/i, 'IDR'],
  [/₱|\bphp\b/i, 'PHP'],
  [/₩|\bkrw\b/i, 'KRW'],
  [/₹|\binr\b|\brs\.?\s?\d/i, 'INR'],
  [/₫|\bvnd\b/i, 'VND'],
  [/円|\bjpy\b/i, 'JPY'],
  [/\bcad\b|\bc\$/i, 'CAD'],
];

const DOLLARS = ['SGD', 'NZD', 'AUD', 'USD', 'HKD', 'CAD'];

export function findCurrency(text: string, hints: string[] = []): string | undefined {
  let best: { code: string; n: number } | null = null;
  for (const [re, code] of CURRENCY_SIGNS) {
    const n = (text.match(new RegExp(re.source, 'gi')) ?? []).length;
    if (n > 0 && (!best || n > best.n)) best = { code, n };
  }
  if (best) return best.code;
  if (/[\u0E00-\u0E7F]{3,}/.test(text)) return 'THB'; // Thai script
  const place = placeCurrency(text);
  if (place) return place;
  if (/\$/.test(text)) return hints.find((h) => DOLLARS.includes(h));
  return undefined;
}

const NOT_MERCHANT = /receipt|invoice|tax|welcome|thank|tel|phone|fax|www\.|http|@|gst|vat|reg\b|uen|abn|date|time|table|order|cashier|server|pos\b|terminal|copy|bill|member|address|street|road|\brd\b|\bst\b|soi|ใบเสร็จ|ใบกำกับ|โทร|ขอบคุณ/i;

export function findMerchant(lines: string[]): string | undefined {
  for (const raw of lines.slice(0, 6)) {
    const line = raw.replace(/[^\p{L}\p{N}&'.,\- ]/gu, ' ').replace(/\s+/g, ' ').trim();
    const letters = (line.match(/\p{L}/gu) ?? []).length;
    if (letters < 3 || letters / Math.max(1, line.replace(/ /g, '').length) < 0.6) continue;
    if (NOT_MERCHANT.test(line)) continue;
    const name = line.length > 40 ? line.slice(0, 40).trim() : line;
    // SHOUTY → Title Case
    return name === name.toUpperCase() ? name.toLowerCase().replace(/(^|\s|[-&])(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase()) : name;
  }
  return undefined;
}

export function parseReceipt(text: string, opts: { today?: Date; currencyHints?: string[] } = {}): ReceiptGuess {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const { line: _line, ...total } = findTotal(lines);
  void _line;
  // if the items add up to the total apart from one look-alike digit (47.50 read as 47.60), trust the items
  const items = parseItems(text);
  const sum = items.reduce((a, i) => a + Math.round(Number(i.amount) * 100), 0);
  if (total.total && items.length >= 3 && misread(sum, Math.round(Number(total.total) * 100))) total.total = (sum / 100).toFixed(2);
  return {
    ...total,
    date: findDate(text, opts.today),
    currency: findCurrency(text, opts.currencyHints),
    merchant: findMerchant(lines),
  };
}

export interface ReceiptItem {
  name: string;
  /** decimal string, negative for discounts */
  amount: string;
  /** "bill" = tax, service charge, discount… shared as % of bill */
  mode: 'equal' | 'bill';
  /** how many, when it's known; otherwise it's looked for at the start of the name */
  qty?: number;
}

const BILL_LINE = /\b(gst|vat|tax|service|svc|serv\.?\s*ch\w*|tips?|gratuity|discount|disc|rounding|promo|voucher)\b|ภาษี|ค่าบริการ|ส่วนลด/i;
const DISCOUNT_LINE = /\b(discount|disc|promo|voucher|less)\b|ส่วนลด/i;
const SKIP_ITEM = /sub\s*-?\s*t[o0]t|t[o0]t[a4][l1i]|amount\s*due|balance|\b(cash|change|tender|tendered|card|visa|master|amex|nets|paynow|qr|points?|qty|items?\s*sold|incl|inclusive)\b|เงินทอน|เงินสด|รวม|ยอด/i;

/** True if two amounts (in cents) differ in exactly one digit that OCR often confuses. */
export function misread(a: number, b: number, also: string[] = []): boolean {
  const x = String(a);
  const y = String(b);
  if (a === b || x.length !== y.length) return false;
  const diff = [...x].flatMap((ch, i) => (ch === y[i] ? [] : [ch + y[i]]));
  return diff.length === 1 && ['56', '65', '38', '83', '08', '80', '17', '71', '68', '86', ...also].includes(diff[0]);
}

/** "2x Kothu Prata", possibly after specks the reader picked up in the margin */
const QTY = /(?:^|\s)(\d{1,2})\s?[x×]\s+(?=\p{L})|(?:^|\s)(\d{1,2})\s+(?=\p{L}.*\s\d+[.,]\d{2}\s+\d+[.,]\d{2}\W*$)/iu;
/** prices left on the end of a name by a misread column, e.g. "Naan 400" */
const STRAY_PRICE = /(\s+(\d+[.,]\d+|\d{3,}))+$/;

/** The rest of a long item name that wrapped onto the next line, e.g. "Masala". */
function wrappedName(line: string | undefined): string {
  if (!line || amountsIn(line).some((a) => a.hasCents) || SKIP_ITEM.test(line) || BILL_LINE.test(line)) return '';
  const words = line.split(/\s+/).filter((w) => /^\p{L}{3,}$/u.test(w));
  return words.length <= 3 ? words.join(' ') : '';
}

interface Candidate {
  numbered: boolean;
  name: string;
  cents: number;
  value: string;
  hasCents: boolean;
  qty: number;
  /** only one price on the line, so it may be the price of one rather than of all */
  onePrice: boolean;
  bill: boolean;
  discount: boolean;
}

/**
 * The individual lines on a receipt (dishes, drinks, tax, service charge…), for an itemised bill.
 * Reads lines that end in an amount, above the total, skipping totals, payments and contact details.
 */
export function parseItems(text: string): ReceiptItem[] {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[|]/g, ' ').trim()).filter(Boolean);
  const { line: totalLine, total } = findTotal(lines);
  const upTo = totalLine ?? lines.length;
  let candidates: Candidate[] = [];
  for (let i = 0; i < upTo; i++) {
    let raw = lines[i];
    if (SKIP_ITEM.test(raw) || NOT_FALLBACK.test(raw.toLowerCase())) continue;
    const q = QTY.exec(raw);
    if (q) raw = raw.slice(q.index).trim();
    const amts = amountsIn(raw);
    if (!amts.length) continue;
    const last = amts[amts.length - 1];
    const prev = amts.length > 1 ? amts[amts.length - 2] : undefined;
    const qty = q ? Number(q[1] ?? q[2]) : 1;
    // "… 1.50  4.50": price of one, then the line total
    const unit = q && prev?.hasCents && /^[^\p{L}]*$/u.test(raw.slice(prev.start, last.start)) ? prev : undefined;
    let value = last.value;
    let hasCents = last.hasCents;
    if (unit && !last.hasCents) {
      // the line total lost its decimal point ("200" for 2.00): work it out from the price of one
      value = (unit.num * qty).toFixed(2);
      hasCents = true;
    }
    let name = raw.slice(0, (unit ?? last).start);
    name = name.replace(/[-–]\s*$/, '').replace(/(?:s\$|nz\$|a\$|us\$|hk\$|\$|฿|€|£|thb|sgd|nzd|aud|usd|rm|rp)\s*$/i, '').replace(/[@x×*:.~\s]+$/i, '').replace(/\s+/g, ' ').trim();
    if (q) name = name.replace(STRAY_PRICE, '').replace(/^(\d{1,2})\s+/, '$1x ');
    if ((name.match(/\p{L}/gu) ?? []).length < 2) continue;
    if (q) {
      const more = wrappedName(lines[i + 1]);
      if (more) name = `${name} ${more}`;
    }
    candidates.push({ numbered: Boolean(q), name: name.slice(0, 60), value, cents: Math.round(Number(value) * 100), hasCents, qty, onePrice: Boolean(q) && !unit, bill: BILL_LINE.test(raw), discount: DISCOUNT_LINE.test(raw) });
  }
  // on receipts that number every dish ("1x …"), other lines are totals and noise
  if (candidates.filter((c) => c.numbered).length >= Math.max(2, candidates.length / 2)) candidates = candidates.filter((c) => c.numbered || c.bill);
  // receipts in currencies without cents (yen, rupiah…) have no decimals anywhere
  const withCents = candidates.filter((c) => c.hasCents).length;
  const needCents = withCents >= candidates.length / 2;
  candidates = candidates.filter((c) => !needCents || c.hasCents);
  // "2x Milkshake 5.00" where only the price of one was readable: use the total to tell
  const want = total ? Math.round(Number(total) * 100) : 0;
  const sum = candidates.reduce((a, c) => a + (c.discount ? -c.cents : c.cents), 0);
  if (want && sum < want) {
    const short = candidates.find((c) => c.onePrice && c.qty > 1 && (sum + (c.qty - 1) * c.cents === want || misread(sum + (c.qty - 1) * c.cents, want)));
    if (short) short.value = ((short.cents * short.qty) / 100).toFixed(2);
  }
  return candidates.map((c) => ({ name: c.name, amount: c.discount && !c.value.startsWith('-') ? `-${c.value}` : c.value, mode: c.bill ? 'bill' : 'equal' }));
}

/**
 * How well a reading hangs together: 0 means the item lines add up to the total exactly.
 * Used to choose between attempts, and to avoid filling a bill with nonsense.
 */
export function receiptMisfit(text: string): number {
  const items = parseItems(text);
  if (!items.length) return 3;
  const total = Number(parseReceipt(text).total ?? 0);
  if (!total) return 2;
  const sum = items.reduce((a, i) => a + Number(i.amount), 0);
  return Math.round(Math.abs(sum - total) * 100) / 100 / total;
}

/** The item lines, or none if the reading is too garbled to be worth correcting by hand. */
export function reliableItems(text: string): ReceiptItem[] {
  const items = parseItems(text);
  // a few lines missing or wrong is fine; wildly different sums mean the reader was guessing
  if (parseReceipt(text).total) return receiptMisfit(text) <= 0.25 ? items : [];
  const plausible = items.filter((i) => /\p{L}{3}/u.test(i.name) && /[.,]\d{2}$/.test(i.amount));
  return plausible.length >= items.length * 0.75 ? plausible : [];
}

/** Australian and many other receipts print the GST that's already in the prices: adding it again would overcharge. */
export function dropIncludedTax(items: ReceiptItem[], total?: string): ReceiptItem[] {
  const isTax = (i: ReceiptItem) => i.mode === 'bill' && /\b(gst|vat|tax)\b|ภาษี/i.test(i.name) && !/service|svc|tip|disc/i.test(i.name);
  const cents = (list: ReceiptItem[]) => list.reduce((a, i) => a + Math.round(Number(i.amount) * 100), 0);
  const others = items.filter((i) => !isTax(i));
  // the lines already make the total without it, so it's only there to say how much of it was tax
  const inside = Boolean(total) && cents(others) === Math.round(Number(total) * 100);
  return items.filter((i) => !isTax(i) || !(inside || /\b(component|incl?|inclu(ded|des|sive))\b/i.test(i.name)));
}

/**
 * "2x Milkshake 10.00" becomes two "Milkshake" lines of 5.00, so different people can tick one
 * each. Any odd cent goes on the first lines, so the lines still add up exactly.
 */
export function splitQuantities(items: ReceiptItem[]): ReceiptItem[] {
  return items.flatMap(({ qty: known, ...item }) => {
    const m = known ? null : /^(\d{1,2})(\s?[x×])?\s+(?=\p{L})/iu.exec(item.name);
    const qty = known ?? (m ? Number(m[1]) : 0);
    const name = m ? item.name.slice(m[0].length) : item.name;
    // "7 Up" is a drink, not seven of something
    if (item.mode !== 'equal' || qty < 1 || qty > 20 || (m && !m[2] && /^7\s?-?up\b/i.test(item.name))) return [item];
    const places = item.amount.split('.')[1]?.length ?? 0;
    const units = Math.round(Number(item.amount) * 10 ** places);
    if (units < qty) return [item];
    return Array.from({ length: qty }, (_, i) => ({ ...item, name, amount: ((Math.floor(units / qty) + (i < units % qty ? 1 : 0)) / 10 ** places).toFixed(places) }));
  });
}
