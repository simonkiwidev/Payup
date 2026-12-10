import { useEffect, useState } from 'react';
import { getRate } from './fx';
import { formatRate } from './money';

/**
 * Exchange rate from → to (1 `from` = rate `to`), fetched automatically and editable.
 * `status`: same | loading | ok | stale (offline cache) | manual (user typed) | unavailable
 */
export function useRate(from: string, to: string, initial?: number | null) {
  const [rateStr, setRateStr] = useState(initial ? formatRate(initial) : '');
  const [status, setStatus] = useState<'same' | 'loading' | 'ok' | 'stale' | 'manual' | 'unavailable'>(from === to ? 'same' : initial ? 'ok' : 'loading');
  useEffect(() => {
    if (from.toUpperCase() === to.toUpperCase()) {
      setStatus('same');
      return;
    }
    if (initial) return;
    let alive = true;
    setStatus('loading');
    getRate(from, to).then((r) => {
      if (!alive) return;
      if (r) {
        setRateStr(formatRate(r.rate));
        setStatus(r.stale ? 'stale' : 'ok');
      } else {
        setRateStr('');
        setStatus('unavailable');
      }
    });
    return () => {
      alive = false;
    };
  }, [from, to, initial]);
  const rate = status === 'same' ? 1 : Number(rateStr.replace(',', '.'));
  return {
    rate,
    rateOk: status === 'same' || (Number.isFinite(rate) && rate > 0),
    rateStr,
    status,
    setRateStr: (v: string) => {
      setRateStr(v);
      if (status !== 'unavailable') setStatus('manual');
    },
  };
}
