/** Exchange rates: frankfurter → open.er-api → manual. Cached in localStorage for 12 hours. */

const TTL = 12 * 60 * 60 * 1000;
const KEY = (base: string) => `payup.fx.${base.toUpperCase()}`;

interface CacheEntry {
  at: number;
  rates: Record<string, number>;
  source: string;
}

export interface RateResult {
  rate: number;
  source: 'frankfurter' | 'open.er-api' | 'cache' | 'same';
  at: number;
  stale: boolean;
}

function readCache(base: string): CacheEntry | null {
  try {
    const raw = localStorage.getItem(KEY(base));
    return raw ? (JSON.parse(raw) as CacheEntry) : null;
  } catch {
    return null;
  }
}

function writeCache(base: string, entry: CacheEntry) {
  try {
    localStorage.setItem(KEY(base), JSON.stringify(entry));
  } catch {
    /* storage full: ignore */
  }
}

async function fetchJson(url: string, ms = 6000): Promise<unknown> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    const res = await fetch(url, { signal: ctrl.signal });
    if (!res.ok) throw new Error(String(res.status));
    return await res.json();
  } finally {
    clearTimeout(t);
  }
}

async function fetchFrankfurter(base: string): Promise<Record<string, number>> {
  const j = (await fetchJson(`https://api.frankfurter.app/latest?from=${encodeURIComponent(base)}`)) as { rates?: Record<string, number> };
  if (!j.rates) throw new Error('no rates');
  return j.rates;
}

async function fetchErApi(base: string): Promise<Record<string, number>> {
  const j = (await fetchJson(`https://open.er-api.com/v6/latest/${encodeURIComponent(base)}`)) as { result?: string; rates?: Record<string, number> };
  if (j.result !== 'success' || !j.rates) throw new Error('no rates');
  return j.rates;
}

/**
 * Rate to convert 1 unit of `from` into `to`. Returns null when no rate is available
 * (unsupported and offline with no cache) — the caller then asks the user to type it.
 */
export async function getRate(from: string, to: string): Promise<RateResult | null> {
  from = from.toUpperCase();
  to = to.toUpperCase();
  if (from === to) return { rate: 1, source: 'same', at: Date.now(), stale: false };
  const cached = readCache(from);
  if (cached && Date.now() - cached.at < TTL && cached.rates[to]) {
    return { rate: cached.rates[to], source: 'cache', at: cached.at, stale: false };
  }
  const online = typeof navigator === 'undefined' || navigator.onLine !== false;
  if (online) {
    try {
      const rates = await fetchFrankfurter(from);
      if (rates[to]) {
        writeCache(from, { at: Date.now(), rates: { ...(cached?.rates ?? {}), ...rates }, source: 'frankfurter' });
        return { rate: rates[to], source: 'frankfurter', at: Date.now(), stale: false };
      }
    } catch {
      /* fall through */
    }
    try {
      const rates = await fetchErApi(from);
      if (rates[to]) {
        writeCache(from, { at: Date.now(), rates, source: 'open.er-api' });
        return { rate: rates[to], source: 'open.er-api', at: Date.now(), stale: false };
      }
    } catch {
      /* fall through */
    }
  }
  // stale cache is better than nothing; also try inverse cache
  if (cached?.rates[to]) return { rate: cached.rates[to], source: 'cache', at: cached.at, stale: true };
  const inv = readCache(to);
  if (inv?.rates[from]) return { rate: 1 / inv.rates[from], source: 'cache', at: inv.at, stale: Date.now() - inv.at >= TTL };
  return null;
}
