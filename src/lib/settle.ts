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
  const exact = list.filter((d) => d.currency?.toUpperCase() === currency.toUpperCase());
  const any = list.filter((d) => !d.currency);
  const other = list.filter((d) => d.currency && d.currency.toUpperCase() !== currency.toUpperCase());
  return [...exact, ...any, ...other];
}

export function formatDetail(d: PaymentDetail): string {
  const name = d.accountName?.trim() ? `, ${d.accountName.trim()}` : '';
  return `${d.method.trim() || 'Pay'}: ${d.value.trim()}${name}${d.currency ? ` (${d.currency})` : ''}`;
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
  const d = detailsFor(p.details, p.currency)[0];
  if (d) msg += `. ${p.creditorIsMe ? 'You can pay me by' : `${p.creditor}'s details:`} ${formatDetail(d)}`;
  return msg + ' – sent from PayUp';
}
