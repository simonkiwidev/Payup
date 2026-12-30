import { payParts } from './payMethods';
import { convertMinor, formatMoney } from './money';
import type { PaymentDetail } from './types';

/**
 * Convert a group-currency amount to the settle-up currency.
 * `rate` = how many group-currency units one settle-currency unit buys (e.g. 1 SGD = 26.4 THB).
 */
export function toSettle(groupMinor: number, groupCurrency: string, settleCurrency: string, rate: number): number {
  if (groupCurrency.toUpperCase() === settleCurrency.toUpperCase()) return groupMinor;
  return convertMinor(groupMinor, groupCurrency, settleCurrency, 1 / rate);
}

/**
 * Group-currency value of a payment made in the settle currency. If the payment is exactly
 * the suggested (converted) amount, the suggestion's group amount is used so the debt clears
 * to the last cent despite rounding.
 */
export function paymentGroupAmount(params: {
  amount: number;
  currency: string;
  groupCurrency: string;
  rate: number;
  suggestedGroupAmount?: number | null;
}): number {
  const { amount, currency, groupCurrency, rate, suggestedGroupAmount } = params;
  if (currency.toUpperCase() === groupCurrency.toUpperCase()) return amount;
  if (suggestedGroupAmount != null && toSettle(suggestedGroupAmount, groupCurrency, currency, rate) === amount) return suggestedGroupAmount;
  return convertMinor(amount, currency, groupCurrency, rate);
}

/** Payment details that suit a currency: exact currency matches first, then "any currency". */
export function detailsFor(details: PaymentDetail[] | undefined, currency: string): PaymentDetail[] {
  const list = (details ?? []).filter((d) => d.value.trim());
  const rank = (d: PaymentDetail) =>
    (d.preferred ? 0 : 3) + (d.currency?.toUpperCase() === currency.toUpperCase() ? 0 : !d.currency ? 1 : 2);
  // preferred methods first; within each, ones in this currency, then "any", then others (stable)
  return list.map((d, i) => ({ d, i })).sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i).map((x) => x.d);
}

export function formatDetail(d: PaymentDetail): string {
  const name = d.accountName?.trim() ? `, ${d.accountName.trim()}` : '';
  const value = payParts(d)?.map((p) => `${p.label} ${p.value}`).join(', ') ?? d.value.trim();
  return `${d.method.trim() || 'Pay'}: ${value}${name}${d.currency ? ` (${d.currency})` : ''}`;
}

export function reminderText(p: {
  debtor: string;
  creditor: string;
  creditorIsMe: boolean;
  amount: number;
  currency: string;
  groupName: string;
  details: PaymentDetail[];
}): string {
  const who = p.creditorIsMe ? 'me' : p.creditor;
  let msg = `Hey ${p.debtor}, you owe ${who} ${formatMoney(p.amount, p.currency)} for ${p.groupName}`;
  const list = detailsFor(p.details, p.currency);
  const preferred = list.filter((d) => d.preferred);
  const pick = preferred.length ? preferred : list.slice(0, 1);
  if (pick.length) msg += `. ${p.creditorIsMe ? 'You can pay me by' : `${p.creditor}'s details:`} ${pick.map(formatDetail).join(' or ')}`;
  return msg + ' – sent from PayUp';
}
