/** Money helpers. All amounts are integers in minor units (cents). */

const decimalsCache = new Map<string, number>();

export function currencyDecimals(currency: string): number {
  const c = currency.toUpperCase();
  const hit = decimalsCache.get(c);
  if (hit !== undefined) return hit;
  let d = 2;
  try {
    d = new Intl.NumberFormat('en', { style: 'currency', currency: c }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    d = 2;
  }
  decimalsCache.set(c, d);
  return d;
}

/** Symbols that make dollar-style currencies unambiguous (Intl's "en" gives "SGD 45.20"). */
const SYMBOLS: Record<string, string> = {
  SGD: 'S$',
  AUD: 'A$',
  NZD: 'NZ$',
  HKD: 'HK$',
  CAD: 'CA$',
  TWD: 'NT$',
  MXN: 'MX$',
  BRL: 'R$',
  USD: 'US$',
  MYR: 'RM',
  IDR: 'Rp',
  THB: '฿',
  PHP: '₱',
  VND: '₫',
  KRW: '₩',
  INR: '₹',
  CHF: 'CHF ',
  CNY: 'CN¥',
  JPY: '¥',
};

export function currencySymbol(currency: string): string {
  const c = currency.toUpperCase();
  if (SYMBOLS[c]) return SYMBOLS[c];
  try {
    const parts = new Intl.NumberFormat('en', { style: 'currency', currency: c }).formatToParts(0);
    const sym = parts.find((p) => p.type === 'currency')?.value ?? c;
    return sym.length > 1 && /^[A-Z]{3}$/.test(sym) ? sym + ' ' : sym;
  } catch {
    return c + ' ';
  }
}

/** Convert minor units to a decimal string, e.g. 4520 SGD -> "45.20", 4000 JPY -> "4000". */
export function toDecimalString(minor: number, currency: string): string {
  const d = currencyDecimals(currency);
  const neg = minor < 0;
  const abs = Math.abs(Math.round(minor));
  if (d === 0) return (neg ? '-' : '') + String(abs);
  const s = String(abs).padStart(d + 1, '0');
  return (neg ? '-' : '') + s.slice(0, -d) + '.' + s.slice(-d);
}

/** Format minor units with symbol and grouping, never showing a sign (callers add +/−). */
export function formatMoney(minor: number, currency: string, opts: { sign?: boolean } = {}): string {
  const d = currencyDecimals(currency);
  const abs = Math.abs(minor) / 10 ** d;
  const num = new Intl.NumberFormat('en', { minimumFractionDigits: d, maximumFractionDigits: d }).format(abs);
  const body = currencySymbol(currency) + num;
  if (opts.sign) {
    if (minor > 0) return '+' + body;
    if (minor < 0) return '−' + body;
  } else if (minor < 0) {
    return '−' + body;
  }
  return body;
}

/** Parse user input like "45.2", "1,234.50", "45,20" into minor units. Returns null if invalid. */
export function parseMoney(input: string, currency: string): number | null {
  const d = currencyDecimals(currency);
  let s = input.trim().replace(/[\s'’]/g, '');
  if (!s) return null;
  let neg = false;
  if (s.startsWith('-') || s.startsWith('−')) {
    neg = true;
    s = s.slice(1);
  }
  // If the only separator is a comma followed by 1-2 digits, treat it as a decimal separator.
  if (!s.includes('.') && /,\d{1,2}$/.test(s) && (s.match(/,/g) || []).length === 1) s = s.replace(',', '.');
  s = s.replace(/,/g, '');
  if (!/^\d*(\.\d*)?$/.test(s) || s === '.' ) return null;
  const [intPart, fracPart = ''] = s.split('.');
  if (fracPart.length > d) {
    // round half up on the extra digits
    const keep = fracPart.slice(0, d);
    const next = Number(fracPart[d]);
    let minor = Number((intPart || '0') + keep.padEnd(d, '0'));
    if (next >= 5) minor += 1;
    return neg ? -minor : minor;
  }
  const minor = Number((intPart || '0') + fracPart.padEnd(d, '0'));
  if (!Number.isFinite(minor)) return null;
  return neg ? -minor : minor;
}

/**
 * Convert an amount between currencies, rounding once.
 * rate = how many units of `to` one unit of `from` buys.
 */
export function convertMinor(amountMinor: number, from: string, to: string, rate: number): number {
  if (from.toUpperCase() === to.toUpperCase()) return amountMinor;
  const df = currencyDecimals(from);
  const dt = currencyDecimals(to);
  const raw = (amountMinor * rate * 10 ** dt) / 10 ** df;
  // guard against float noise like 4364.999999999
  const rounded = Math.round(Number(raw.toFixed(6)));
  return Object.is(rounded, -0) ? 0 : rounded;
}

/**
 * Split `total` into integer parts proportional to `weights`.
 * Leftover minor units go one each to entries in their given (stable) order,
 * starting with the largest fractional remainders' ties resolved by position.
 * Parts always sum exactly to `total`.
 */
export function allocate(total: number, weights: number[]): number[] {
  const n = weights.length;
  if (n === 0) return [];
  const sumW = weights.reduce((a, b) => a + b, 0);
  if (sumW <= 0) {
    // nothing to weigh by: equal split
    return allocate(total, weights.map(() => 1));
  }
  const sign = total < 0 ? -1 : 1;
  const abs = Math.abs(total);
  const parts = weights.map((w) => Math.floor((abs * w) / sumW + 1e-9));
  let left = abs - parts.reduce((a, b) => a + b, 0);
  // stable order: hand out leftovers one each, in order, to entries with a positive weight
  for (let i = 0; left > 0; i = (i + 1) % n) {
    if (weights[i] > 0) {
      parts[i] += 1;
      left -= 1;
    }
  }
  return parts.map((p) => p * sign);
}

export function sum(nums: number[]): number {
  return nums.reduce((a, b) => a + b, 0);
}

/** Format an exchange rate compactly, e.g. 1.4553 */
export function formatRate(rate: number): string {
  if (!Number.isFinite(rate)) return '—';
  const digits = rate >= 100 ? 2 : rate >= 1 ? 4 : 6;
  return String(Number(rate.toFixed(digits)));
}
