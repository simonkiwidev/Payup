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

const REGION_CURRENCY: Record<string, string> = {
  NZ: 'NZD', AU: 'AUD', SG: 'SGD', GB: 'GBP', US: 'USD', CA: 'CAD', MY: 'MYR', TH: 'THB', ID: 'IDR', PH: 'PHP', VN: 'VND', JP: 'JPY', KR: 'KRW',
  CN: 'CNY', HK: 'HKD', TW: 'TWD', IN: 'INR', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', ZA: 'ZAR', AE: 'AED', IE: 'EUR', DE: 'EUR', FR: 'EUR',
  NL: 'EUR', ES: 'EUR', IT: 'EUR', PT: 'EUR', AT: 'EUR', BE: 'EUR', FI: 'EUR', GR: 'EUR',
};

/** A first guess at the user's currency from the phone's region (en-NZ → NZD). */
function localCurrency(): string {
  try {
    const region = new Intl.Locale(navigator.language).maximize().region ?? '';
    return REGION_CURRENCY[region] ?? 'SGD';
  } catch {
    return 'SGD';
  }
}

export type Theme = 'system' | 'light' | 'dark';

export const prefs = {
  getName: () => get('name') ?? '',
  setName: (v: string) => set('name', v.trim()),
  getDefaultCurrency: () => get('defaultCurrency') ?? localCurrency(),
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
  if (meta) meta.setAttribute('content', dark ? '#121712' : '#F4F1E6');
}
