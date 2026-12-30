export type GroupType = 'trip' | 'home' | 'couple' | 'other';
export type SplitType = 'equal' | 'exact' | 'percent' | 'shares' | 'adjust' | 'itemised';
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
  /** combined accounts for settling up: member id → the primary member whose account they share */
  combined?: Record<string, string>;
  /** 'bill' = a standalone "Split a bill": one receipt shared by link, kept out of the groups list */
  kind?: 'bill';
  createdAt: number;
  createdBy: string;
  archived: boolean;
  memberUids: string[];
  /** people who deleted their own copy: it's hidden for them, everyone else still has it */
  hiddenBy?: string[];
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
  /** payments on a "Split a bill": false = the sender says they paid, the payer hasn't confirmed. Absent = confirmed. */
  confirmed?: boolean;
  /** an itemised bill: people tick the items they had */
  itemised?: Itemised;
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

/** How one line on an itemised bill is shared. "bill" = % of bill (tax, service, tips, discounts). */
export type ItemMode = 'equal' | 'percent' | 'shares' | 'exact' | 'bill';

export interface BillItem {
  id: string;
  name: string;
  /** expense currency, minor units (negative only for % of bill lines such as discounts) */
  amount: number;
  mode: ItemMode;
  order: number;
  /** memberId → 1 (equal), share count (shares), percent (percent) or minor units (exact). Absent = not ticked. */
  claims: Record<string, number>;
}

export interface ClaimRequest {
  /** a new id each time it's sent, so it replaces the last one */
  id: string;
  to: string[];
  by: string | null;
  at: number;
}

export interface Itemised {
  /** keyed by item id so people can tick items at the same time without overwriting each other */
  items: Record<string, BillItem>;
  /** who pays for items nobody has ticked yet */
  unclaimed: 'payer' | 'everyone';
  /** everyone on this bill */
  people: string[];
  request: ClaimRequest | null;
  /** itemId → memberId → when they said the item looks wrong (only the payer edits items) */
  flags?: Record<string, Record<string, number>>;
  /** when the payer last nudged about unclaimed items; they're then highlighted for everyone */
  nudgedAt?: number;
  /** memberId → the request id they marked Done */
  done: Record<string, string>;
}
