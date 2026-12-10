/** Popular ways to get paid back, with the right field label, example and default currency. */
export interface PayMethod {
  id: string;
  label: string;
  /** what goes in the main field */
  field: string;
  placeholder: string;
  currency?: string;
  /** ask for the account holder's name too */
  accountName?: boolean;
  /** short note shown in the picker */
  region: string;
}

export const PAY_METHODS: PayMethod[] = [
  { id: 'paynow', label: 'PayNow', field: 'Mobile number or UEN', placeholder: '9123 4567', currency: 'SGD', region: 'Singapore' },
  { id: 'paylah', label: 'PayLah!', field: 'Mobile number', placeholder: '9123 4567', currency: 'SGD', region: 'Singapore' },
  { id: 'wise', label: 'Wise', field: 'Wisetag', placeholder: '@simonk', region: 'Any currency' },
  { id: 'revolut', label: 'Revolut', field: 'Revtag', placeholder: '@simonk', region: 'Any currency' },
  { id: 'paypal', label: 'PayPal', field: 'PayPal.me link or email', placeholder: 'paypal.me/simonk', region: 'Any currency' },
  { id: 'bank', label: 'Bank account', field: 'Bank and account number', placeholder: 'DBS 123-456789-0', accountName: true, region: 'Any country' },
  { id: 'nzbank', label: 'NZ bank account', field: 'Account number', placeholder: '12-3456-7890123-00', currency: 'NZD', accountName: true, region: 'New Zealand' },
  { id: 'payid', label: 'PayID', field: 'Mobile, email or ABN', placeholder: '0412 345 678', currency: 'AUD', region: 'Australia' },
  { id: 'aubank', label: 'AU bank (BSB)', field: 'BSB and account number', placeholder: '062-000 12345678', currency: 'AUD', accountName: true, region: 'Australia' },
  { id: 'ukbank', label: 'UK bank', field: 'Sort code and account number', placeholder: '12-34-56 12345678', currency: 'GBP', accountName: true, region: 'United Kingdom' },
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
