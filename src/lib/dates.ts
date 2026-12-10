import type { RecurFreq } from './types';

export function todayISO(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

function daysInMonth(y: number, m: number) {
  return new Date(y, m + 1, 0).getDate();
}

/** Advance a YYYY-MM-DD date by one recurrence period. Month-end dates clamp (31 Jan → 28/29 Feb). */
export function advanceDate(iso: string, freq: RecurFreq, anchorDay?: number): string {
  const d = parseISO(iso);
  switch (freq) {
    case 'weekly':
      d.setDate(d.getDate() + 7);
      return todayISO(d);
    case 'fortnightly':
      d.setDate(d.getDate() + 14);
      return todayISO(d);
    case 'monthly': {
      const day = anchorDay ?? d.getDate();
      const y = d.getMonth() === 11 ? d.getFullYear() + 1 : d.getFullYear();
      const m = (d.getMonth() + 1) % 12;
      return todayISO(new Date(y, m, Math.min(day, daysInMonth(y, m))));
    }
    case 'yearly': {
      const day = anchorDay ?? d.getDate();
      const y = d.getFullYear() + 1;
      const m = d.getMonth();
      return todayISO(new Date(y, m, Math.min(day, daysInMonth(y, m))));
    }
  }
}

/** All occurrence dates from nextDate up to and including today, and the following nextDate. */
export function dueOccurrences(nextDate: string, freq: RecurFreq, today: string, anchorDay?: number, max = 60): { dates: string[]; next: string } {
  const dates: string[] = [];
  let cur = nextDate;
  while (cur <= today && dates.length < max) {
    dates.push(cur);
    cur = advanceDate(cur, freq, anchorDay);
  }
  return { dates, next: cur };
}

export function formatDayMonth(iso: string): { day: string; month: string } {
  const d = parseISO(iso);
  return { day: String(d.getDate()), month: d.toLocaleString('en', { month: 'short' }) };
}

export function formatLongDate(iso: string): string {
  return parseISO(iso).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7);
}

export function formatMonthKey(key: string): string {
  const [y, m] = key.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleString('en', { month: 'long', year: 'numeric' });
}

export function formatRelative(ms: number, now = Date.now()): string {
  const s = Math.round((now - ms) / 1000);
  if (s < 60) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d} d ago`;
  return new Date(ms).toLocaleDateString('en', { day: 'numeric', month: 'short', year: new Date(ms).getFullYear() === new Date(now).getFullYear() ? undefined : 'numeric' });
}

export const FREQ_LABEL: Record<RecurFreq, string> = {
  weekly: 'Weekly',
  fortnightly: 'Every 2 weeks',
  monthly: 'Monthly',
  yearly: 'Yearly',
};
