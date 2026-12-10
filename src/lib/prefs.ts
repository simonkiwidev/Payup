/** Small device-local preferences in localStorage. */
const P = 'payup.';

function get(key: string): string | null {
  try {
    return localStorage.getItem(P + key);
  } catch {
    return null;
  }
}
function set(key: string, v: string | null) {
  try {
    if (v === null) localStorage.removeItem(P + key);
    else localStorage.setItem(P + key, v);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent('payup-prefs', { detail: key }));
}

import type { PaymentDetail } from './types';

export type Theme = 'system' | 'light' | 'dark';

export const prefs = {
  getName: () => get('name') ?? '',
  setName: (v: string) => set('name', v.trim()),
  getDefaultCurrency: () => get('defaultCurrency') ?? 'SGD',
  setDefaultCurrency: (v: string) => set('defaultCurrency', v),
  getLastCurrency: (groupId: string) => get('lastCurrency.' + groupId),
  setLastCurrency: (groupId: string, v: string) => set('lastCurrency.' + groupId, v),
  getTheme: (): Theme => (get('theme') as Theme) ?? 'system',
  setTheme: (v: Theme) => set('theme', v),
  getActivitySeen: () => Number(get('activitySeen') ?? 0),
  setActivitySeen: (v: number) => set('activitySeen', String(v)),
  getMeFilter: () => (get('meFilter') ?? 'all') as 'me' | 'all',
  setMeFilter: (v: 'me' | 'all') => set('meFilter', v),
  getPaymentDetails: (): PaymentDetail[] => {
    try {
      return JSON.parse(get('paymentDetails') ?? '[]');
    } catch {
      return [];
    }
  },
  setPaymentDetails: (v: PaymentDetail[]) => set('paymentDetails', JSON.stringify(v)),
  getRecoveryMap: (): Record<string, { c: string; m: string }> => {
    try {
      return JSON.parse(get('recovery') ?? '{}');
    } catch {
      return {};
    }
  },
  setRecoveryMap: (v: Record<string, { c: string; m: string }>) => set('recovery', JSON.stringify(v)),
};

export function applyTheme(theme: Theme) {
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#0B1220' : '#2563EB');
}
