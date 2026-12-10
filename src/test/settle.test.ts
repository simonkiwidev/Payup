import { describe, expect, it } from 'vitest';
import { detailsFor, paymentGroupAmount, reminderText, toSettle } from '../lib/settle';

describe('settle-up currency', () => {
  it('converts group-currency debts to the settle currency', () => {
    // ฿1,000.00 at 1 SGD = 26.4 THB → S$37.88
    expect(toSettle(100000, 'THB', 'SGD', 26.4)).toBe(3788);
    expect(toSettle(100000, 'THB', 'THB', 26.4)).toBe(100000);
    // JPY group, NZD settle: ¥10,000 at 1 NZD = 90 JPY → NZ$111.11
    expect(toSettle(10000, 'JPY', 'NZD', 90)).toBe(11111);
  });
  it('clears the exact suggested debt when paying the suggested converted amount', () => {
    const suggested = 100001; // ฿1,000.01
    const sgd = toSettle(suggested, 'THB', 'SGD', 26.4);
    expect(paymentGroupAmount({ amount: sgd, currency: 'SGD', groupCurrency: 'THB', rate: 26.4, suggestedGroupAmount: suggested })).toBe(suggested);
  });
  it('converts partial or edited payments at the rate', () => {
    expect(paymentGroupAmount({ amount: 2000, currency: 'SGD', groupCurrency: 'THB', rate: 26.4, suggestedGroupAmount: 100000 })).toBe(52800);
    expect(paymentGroupAmount({ amount: 2000, currency: 'THB', groupCurrency: 'THB', rate: 1 })).toBe(2000);
  });
});

describe('payment details', () => {
  const details = [
    { id: '1', method: 'Bank (NZ)', value: '12-3456-7890123-00', currency: 'NZD' },
    { id: '2', method: 'Revolut', value: '@simon' },
    { id: '3', method: 'PayNow', value: '9123 4567', currency: 'SGD' },
  ];
  it('prefers details for the payment currency, then any-currency ones', () => {
    expect(detailsFor(details, 'SGD').map((d) => d.id)).toEqual(['3', '2', '1']);
    expect(detailsFor(details, 'NZD').map((d) => d.id)).toEqual(['1', '2', '3']);
    expect(detailsFor(details, 'THB').map((d) => d.id)).toEqual(['2', '1', '3']);
  });
  it('puts the best detail in the reminder', () => {
    expect(reminderText({ debtor: 'Sam', creditor: 'Simon', creditorIsMe: true, amount: 3788, currency: 'SGD', groupName: 'Bangkok', details })).toBe(
      'Hey Sam, you owe me S$37.88 for Bangkok. You can pay me by PayNow: 9123 4567 (SGD) – sent from PayUp',
    );
    expect(reminderText({ debtor: 'Sam', creditor: 'Alex', creditorIsMe: false, amount: 500, currency: 'SGD', groupName: 'X', details: [] })).toBe('Hey Sam, you owe Alex S$5.00 for X – sent from PayUp');
  });
  it('puts preferred methods first and lists them all in the reminder', () => {
    const d = [
      { id: 'w', method: 'Wise', value: '@simon', currency: '' },
      { id: 'p', method: 'PayNow', value: '9123 4567', currency: 'SGD', preferred: true },
      { id: 'n', method: 'NZ bank account', value: '12-3456-7890123-00', currency: 'NZD', preferred: true },
    ];
    expect(detailsFor(d, 'SGD').map((x) => x.id)).toEqual(['p', 'n', 'w']);
    expect(detailsFor(d, 'NZD').map((x) => x.id)).toEqual(['n', 'p', 'w']);
    expect(reminderText({ debtor: 'Sam', creditor: 'Simon', creditorIsMe: true, amount: 500, currency: 'SGD', groupName: 'X', details: d })).toBe(
      'Hey Sam, you owe me S$5.00 for X. You can pay me by PayNow: 9123 4567 (SGD) or NZ bank account: 12-3456-7890123-00 (NZD) – sent from PayUp',
    );
  });
});
