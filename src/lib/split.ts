import { allocate, convertMinor, sum } from './money';
import type { Payer, Split, SplitType } from './types';

export interface SplitInput {
  memberId: string;
  /** equal: 1 = included / 0 = excluded; exact & adjust: minor units; percent: %; shares: share count */
  value: number;
}

export interface SplitResult {
  ok: boolean;
  /** owed share per participant in the expense's own currency, minor units */
  amounts: { memberId: string; value: number; amount: number }[];
  /** amount still to assign (minor units) or percentage left for percent splits */
  remaining: number;
  error?: string;
}

const PCT_EPS = 1e-6;

/**
 * Compute each participant's share of `total` (minor units) for any split type.
 * Shares always add up exactly to `total` when ok is true.
 */
export function computeSplit(total: number, type: SplitType, inputs: SplitInput[]): SplitResult {
  const fail = (error: string, remaining = 0): SplitResult => ({
    ok: false,
    amounts: inputs.map((i) => ({ memberId: i.memberId, value: i.value, amount: 0 })),
    remaining,
    error,
  });
  if (!Number.isInteger(total)) return fail('Amount must be whole minor units');
  if (total <= 0) return fail('Enter an amount');

  switch (type) {
    case 'equal': {
      const included = inputs.filter((i) => i.value > 0);
      if (included.length === 0) return fail('Pick at least one person');
      const parts = allocate(total, inputs.map((i) => (i.value > 0 ? 1 : 0)));
      return { ok: true, remaining: 0, amounts: inputs.map((i, k) => ({ memberId: i.memberId, value: i.value > 0 ? 1 : 0, amount: parts[k] })) };
    }
    case 'exact': {
      if (inputs.some((i) => !Number.isInteger(i.value) || i.value < 0)) return fail('Amounts must be positive');
      const remaining = total - sum(inputs.map((i) => i.value));
      if (remaining !== 0) return fail(remaining > 0 ? 'left to assign' : 'over the total', remaining);
      return { ok: true, remaining: 0, amounts: inputs.map((i) => ({ memberId: i.memberId, value: i.value, amount: i.value })) };
    }
    case 'percent': {
      if (inputs.some((i) => !(i.value >= 0))) return fail('Percentages must be positive');
      const totalPct = sum(inputs.map((i) => i.value));
      const remaining = Math.round((100 - totalPct) * 1e6) / 1e6;
      if (Math.abs(remaining) > PCT_EPS) return fail(remaining > 0 ? '% left to assign' : '% over 100', remaining);
      const parts = allocate(total, inputs.map((i) => Math.round(i.value * 1e6)));
      return { ok: true, remaining: 0, amounts: inputs.map((i, k) => ({ memberId: i.memberId, value: i.value, amount: parts[k] })) };
    }
    case 'shares': {
      if (inputs.some((i) => !(i.value >= 0))) return fail('Shares must be positive');
      if (sum(inputs.map((i) => i.value)) <= 0) return fail('Give at least one share');
      const parts = allocate(total, inputs.map((i) => Math.round(i.value * 1e6)));
      return { ok: true, remaining: 0, amounts: inputs.map((i, k) => ({ memberId: i.memberId, value: i.value, amount: parts[k] })) };
    }
    case 'adjust': {
      // everyone listed takes an equal share of what's left after adjustments, plus their own adjustment
      if (inputs.length === 0) return fail('Pick at least one person');
      if (inputs.some((i) => !Number.isInteger(i.value))) return fail('Adjustments must be whole minor units');
      const rest = total - sum(inputs.map((i) => i.value));
      if (rest < 0) return fail('Adjustments are more than the total', rest);
      const equal = allocate(rest, inputs.map(() => 1));
      const amounts = inputs.map((i, k) => ({ memberId: i.memberId, value: i.value, amount: equal[k] + i.value }));
      if (amounts.some((a) => a.amount < 0)) return fail('A share would be negative');
      return { ok: true, remaining: 0, amounts };
    }
    case 'itemised':
      return fail('Itemised bills are split by their items');
  }
}

/** Check that multiple payers add up to the total. Returns the amount left to assign. */
export function payersRemaining(total: number, payers: { memberId: string; amount: number }[]): number {
  return total - sum(payers.map((p) => p.amount));
}

/**
 * Turn original-currency payers and shares into group-currency records.
 * The total is converted once (groupAmount); payers and shares are then allocated
 * from groupAmount in proportion to their original amounts, so everything adds up exactly.
 */
export function toGroupCurrency(params: {
  amount: number;
  currency: string;
  groupCurrency: string;
  fxRate: number;
  payers: { memberId: string; amount: number }[];
  splits: { memberId: string; value: number; amount: number }[];
}): { groupAmount: number; payers: Payer[]; splits: Split[] } {
  const { amount, currency, groupCurrency, fxRate } = params;
  const groupAmount = convertMinor(amount, currency, groupCurrency, fxRate);
  const same = currency.toUpperCase() === groupCurrency.toUpperCase();
  const payerParts = same ? params.payers.map((p) => p.amount) : allocate(groupAmount, params.payers.map((p) => p.amount));
  const splitParts = same ? params.splits.map((s) => s.amount) : allocate(groupAmount, params.splits.map((s) => s.amount));
  return {
    groupAmount,
    payers: params.payers.map((p, i) => ({ memberId: p.memberId, amount: payerParts[i], origAmount: p.amount })),
    splits: params.splits.map((s, i) => ({ memberId: s.memberId, value: s.value, amount: splitParts[i], origAmount: s.amount })),
  };
}
