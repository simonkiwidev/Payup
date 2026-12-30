/** Popular ways to get paid back, with the right field label, example and default currency. */
export interface PayPart {
  label: string;
  example: string;
  /** digits only, dashed in groups of these sizes, e.g. 12-34-56 */
  groups?: number[];
  /** digits only, at most this many */
  digits?: number;
  /** letters and digits, at most this many */
  code?: number;
  /** a row of its own */
  full?: boolean;
  /** a name, not something to copy */
  noCopy?: boolean;
}

export interface PayMethod {
  id: string;
  label: string;
  /** what goes in the main field */
  field: string;
  placeholder: string;
  currency?: string;
  /** ask for the account holder's name too */
  accountName?: boolean;
  /** things a bank app asks for separately: each gets its own box and copy button */
  parts?: PayPart[];
  /** short note shown in the picker */
  region: string;
}

export const PAY_METHODS: PayMethod[] = [
  { id: 'paynow', label: 'PayNow', field: 'Mobile number or UEN', placeholder: '9123 4567', currency: 'SGD', region: 'Singapore' },
  { id: 'paylah', label: 'PayLah!', field: 'Mobile number', placeholder: '9123 4567', currency: 'SGD', region: 'Singapore' },
  { id: 'wise', label: 'Wise', field: 'Wisetag', placeholder: '@simonk', region: 'Any currency' },
  { id: 'revolut', label: 'Revolut', field: 'Revtag', placeholder: '@simonk', region: 'Any currency' },
  { id: 'paypal', label: 'PayPal', field: 'PayPal.me link or email', placeholder: 'paypal.me/simonk', region: 'Any currency' },
  { id: 'bank', label: 'Bank account', field: 'Bank and account number', placeholder: 'DBS 123-456789-0', accountName: true, region: 'Any country', parts: [{ label: 'Bank', example: 'DBS', noCopy: true }, { label: 'Account number', example: '123-456789-0' }] },
  { id: 'nzbank', label: 'NZ bank account', field: 'Account number', placeholder: '12-3456-7890123-00', currency: 'NZD', accountName: true, region: 'New Zealand' },
  { id: 'payid', label: 'PayID', field: 'Mobile, email or ABN', placeholder: '0412 345 678', currency: 'AUD', region: 'Australia' },
  { id: 'aubank', label: 'AU bank (BSB)', field: 'BSB and account number', placeholder: '', currency: 'AUD', accountName: true, region: 'Australia', parts: [{ label: 'BSB', example: '062-000', groups: [3, 3] }, { label: 'Account number', example: '12345678', digits: 10 }] },
  { id: 'ukbank', label: 'UK bank', field: 'Sort code and account number', placeholder: '', currency: 'GBP', accountName: true, region: 'United Kingdom', parts: [{ label: 'Sort code', example: '12-34-56', groups: [2, 2, 2] }, { label: 'Account number', example: '12345678', digits: 8 }] },
  { id: 'usbank', label: 'US bank', field: 'Routing and account number', placeholder: '', currency: 'USD', accountName: true, region: 'United States', parts: [{ label: 'Routing number', example: '123456789', digits: 9, full: true }, { label: 'Account number', example: '1234567890', digits: 17, full: true }] },
  { id: 'cabank', label: 'Canadian bank', field: 'Institution, transit and account number', placeholder: '', currency: 'CAD', accountName: true, region: 'Canada', parts: [{ label: 'Institution number', example: '001', digits: 3 }, { label: 'Transit number', example: '12345', digits: 5 }, { label: 'Account number', example: '1234567', digits: 12, full: true }] },
  { id: 'inbank', label: 'Indian bank', field: 'IFSC and account number', placeholder: '', currency: 'INR', accountName: true, region: 'India', parts: [{ label: 'IFSC code', example: 'ABCD0123456', code: 11, full: true }, { label: 'Account number', example: '123456789012', digits: 18, full: true }] },
  { id: 'hkbank', label: 'Hong Kong bank', field: 'Bank code and account number', placeholder: '', currency: 'HKD', accountName: true, region: 'Hong Kong', parts: [{ label: 'Bank code', example: '004', digits: 3 }, { label: 'Account number', example: '123456789', digits: 15 }] },
  { id: 'iban', label: 'IBAN', field: 'IBAN', placeholder: 'DE89 3704 0044 0532 0130 00', currency: 'EUR', accountName: true, region: 'Europe' },
  { id: 'promptpay', label: 'PromptPay', field: 'Mobile or ID number', placeholder: '081 234 5678', currency: 'THB', region: 'Thailand' },
  { id: 'duitnow', label: 'DuitNow', field: 'Mobile number or ID', placeholder: '012 345 6789', currency: 'MYR', region: 'Malaysia' },
  { id: 'gcash', label: 'GCash', field: 'Mobile number', placeholder: '0917 123 4567', currency: 'PHP', region: 'Philippines' },
  { id: 'upi', label: 'UPI', field: 'UPI ID', placeholder: 'simon@okbank', currency: 'INR', region: 'India' },
  { id: 'venmo', label: 'Venmo', field: 'Username', placeholder: '@simonk', currency: 'USD', region: 'United States' },
  { id: 'zelle', label: 'Zelle', field: 'Email or mobile', placeholder: 'simon@email.com', currency: 'USD', region: 'United States' },
  { id: 'other', label: 'Other', field: 'Details', placeholder: 'How to pay you', region: 'Anything else' },
];

const byLabel = new Map(PAY_METHODS.map((m) => [m.label.toLowerCase(), m]));

/** Look up a saved method by its label; unknown labels behave like "Other". */
export function methodFor(label: string): PayMethod {
  return byLabel.get(label.trim().toLowerCase()) ?? { ...PAY_METHODS[PAY_METHODS.length - 1], label: label || 'Other' };
}

/** Tidy what's typed in one box: "123456" → "12-34-56", also while it's still being typed. */
export function formatPart(p: PayPart, typed: string): string {
  if (p.code) return typed.replace(/[^a-z\d]/gi, '').toUpperCase().slice(0, p.code);
  // · separates the parts when they're saved
  if (!p.digits && !p.groups) return typed.replace(/·/g, '').slice(0, 40);
  let rest = typed.replace(/\D/g, '');
  if (!p.groups) return rest.slice(0, p.digits);
  const out: string[] = [];
  for (const n of p.groups) {
    if (rest) out.push(rest.slice(0, n));
    rest = rest.slice(n);
  }
  return out.join('-');
}

/** The parts are saved together, e.g. "12-34-56 · 12345678". */
export const joinParts = (values: string[]) => (values.some((v) => v) ? values.join(' · ') : '');

/** Details typed before there were separate boxes, or null if it isn't clear what's what. */
function oldValue(parts: PayPart[], value: string): string[] | null {
  const v = value.trim();
  const { groups } = parts[0];
  if (groups) {
    const g = groups.map((n) => `\\d{${n}}`);
    const m = new RegExp(`^(${g.join('-?')}|${g.join(' ')})(?!\\d)(?:[\\s,/]+(\\d[\\d\\s-]*))?$`).exec(v);
    return m && [formatPart(parts[0], m[1]), formatPart(parts[1], m[2] ?? '')];
  }
  if (parts[0].noCopy) {
    const m = /^([^\d·]*[^\d·\s,:-])[\s,:-]+(\d[\d\s-]*)$/.exec(v);
    return m && [m[1], m[2]];
  }
  return null;
}

/** What goes in each box. Older details that aren't clear stay whole in the last one. */
export function boxValues(parts: PayPart[], value: string): string[] {
  if (value.includes('·')) {
    const got = value.split('·');
    return parts.map((_, i) => (got[i] ?? '').replace(i ? /^ / : /^$/, '').replace(i < got.length - 1 ? / $/ : /^$/, ''));
  }
  return oldValue(parts, value) ?? parts.map((_, i) => (i === parts.length - 1 ? value : ''));
}

/** The parts to show and copy separately, or null to show the details as they were typed. */
export function payParts(d: { method: string; value: string }): { label: string; value: string; noCopy?: boolean }[] | null {
  const { parts } = methodFor(d.method);
  if (!parts || !(d.value.includes('·') || oldValue(parts, d.value))) return null;
  const values = boxValues(parts, d.value);
  return parts.map((p, i) => ({ label: p.label, value: values[i].trim(), noCopy: p.noCopy })).filter((p) => p.value);
}
