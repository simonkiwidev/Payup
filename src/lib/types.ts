export type GroupType = 'trip' | 'home' | 'couple' | 'other';
export type SplitType = 'equal' | 'exact' | 'percent' | 'shares' | 'adjust';
export type RecurFreq = 'weekly' | 'fortnightly' | 'monthly' | 'yearly';

export interface Group {
  id: string;
  name: string;
  emoji: string;
  coverColor: string;
  type: GroupType;
  currency: string;
  simplifyDebts: boolean;
  /** currency to settle up in (defaults to `currency`), e.g. spend in THB, settle in SGD */
  settleCurrency?: string;
  createdAt: number;
  createdBy: string;
  archived: boolean;
  memberUids: string[];
  inviteCode: string;
}

export interface Member {
  id: string;
  name: string;
  emoji: string; // emoji or initials shown in the avatar
  colorIndex: number;
  defaultShares: number;
  claimedBy: string | null;
  active: boolean;
  /** how to pay this person, e.g. PayNow 9123 4567 (SGD) */
  paymentDetails?: PaymentDetail[];
  createdAt: number;
}

/** amounts in GROUP currency minor units; origAmount in the expense's own currency */
export interface Payer {
  memberId: string;
  amount: number;
  origAmount?: number;
}

export interface Split {
  memberId: string;
  /** raw input: 1/0 for equal, minor units for exact/adjust, percent for percent, share count for shares */
  value: number;
  /** final owed share in group currency minor units */
  amount: number;
  /** owed share in the expense's own currency minor units */
  origAmount?: number;
}

export interface Recurring {
  freq: RecurFreq;
  nextDate: string; // YYYY-MM-DD
}

export interface Expense {
  id: string;
  kind: 'expense' | 'payment';
  description: string;
  category: string;
  date: string; // YYYY-MM-DD
  notes: string;
  amount: number; // original currency, minor units
  currency: string;
  fxRate: number; // 1 unit of `currency` = fxRate units of group currency
  rateToConfirm?: boolean;
  groupAmount: number; // group currency minor units
  payers: Payer[];
  splitType: SplitType;
  splits: Split[];
  hasReceipt?: boolean;
  recurring: Recurring | null;
  recurringSourceId?: string | null;
  createdBy: string; // memberId (or uid if unknown)
  createdAt: number;
  updatedBy: string | null;
  updatedAt: number | null;
  deleted: boolean;
}

export interface Comment {
  id: string;
  memberId: string;
  text: string;
  createdAt: number;
}

export type ActivityType =
  | 'expense_added'
  | 'expense_edited'
  | 'expense_deleted'
  | 'expense_restored'
  | 'payment'
  | 'member_joined'
  | 'comment'
  | 'group_edited';

export interface Activity {
  id: string;
  type: ActivityType;
  memberId: string | null;
  expenseId?: string | null;
  summary: string;
  changes?: string[];
  before?: Record<string, unknown> | null;
  after?: Record<string, unknown> | null;
  createdAt: number;
  uid?: string;
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
}

export interface PaymentDetail {
  id: string;
  /** e.g. "PayNow", "Bank transfer", "PayID", "Wise" */
  method: string;
  /** e.g. phone number, account number, link */
  value: string;
  /** currency this works for (optional = any) */
  currency?: string;
  /** account holder name, for bank transfers */
  accountName?: string;
  /** the owner would rather be paid this way */
  preferred?: boolean;
}
