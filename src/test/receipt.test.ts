import { describe, expect, it } from 'vitest';
import { findCurrency, findDate, normaliseAmount, parseReceipt } from '../lib/receiptParse';

const today = new Date(2026, 11, 26);

describe('receipt reading', () => {
  it('normalises amounts in different formats', () => {
    expect(normaliseAmount('1,234.56')).toBe('1234.56');
    expect(normaliseAmount('1.234,56')).toBe('1234.56');
    expect(normaliseAmount('12,50')).toBe('12.50');
    expect(normaliseAmount('180')).toBe('180');
    expect(normaliseAmount('7.5')).toBe('7.50');
  });

  it('reads a Singapore cafe receipt', () => {
    const text = `TOAST BOX
Tampines Mall #01-23
GST Reg No: 201234567A
Date: 24/12/2026 13:05
Table 12
2 Kaya Toast Set    11.60
1 Iced Milo          3.20
Subtotal            14.80
Svc Chg 10%          1.48
GST 9%               1.47
TOTAL S$17.75
VISA                17.75
Thank you!`;
    expect(parseReceipt(text, { today })).toEqual({ total: '17.75', totalFrom: 'keyword', date: '2026-12-24', currency: 'SGD', merchant: 'Toast Box' });
  });

  it('reads a Thai receipt with Buddhist year and Thai words', () => {
    const text = `ร้านส้มตำนัว
Som Tam Nua
ใบเสร็จรับเงิน
25/12/2569
ส้มตำไทย 1 x 80.00
ไก่ทอด 1 x 120.00
รวม 200.00
ส่วนลด 20.00
รวมทั้งสิ้น 180.00
เงินสด 500.00
เงินทอน 320.00`;
    const r = parseReceipt(text, { today });
    expect(r.total).toBe('180.00');
    expect(r.date).toBe('2026-12-25');
    expect(r.currency).toBe('THB');
  });

  it('prefers grand total over total and ignores cash and change', () => {
    const text = `HOTEL ARUN\nTotal 1,000.00\nService charge 100.00\nGrand Total 1,177.00\nCash 2,000.00\nChange 823.00`;
    expect(parseReceipt(text, { today }).total).toBe('1177.00');
  });

  it('copes with OCR misreads and amounts on the next line', () => {
    expect(parseReceipt('SHOP\nT0TAL\n$ 42.5O', { today, currencyHints: ['NZD'] })).toMatchObject({ total: '42.50', currency: 'NZD' });
  });

  it('keeps "Total incl GST" as a total', () => {
    expect(parseReceipt('Countdown\nTotal incl GST 56.40\nGST 7.36', { today }).total).toBe('56.40');
  });

  it('falls back to the largest amount with cents', () => {
    expect(parseReceipt('Tel 6123 4567\nNoodles 6.50\nDrinks 2.00\n8.50', { today })).toMatchObject({ total: '8.50', totalFrom: 'largest' });
  });

  it('finds dates in many formats and rejects impossible ones', () => {
    expect(findDate('2026-12-20', today)).toBe('2026-12-20');
    expect(findDate('20 Dec 2026', today)).toBe('2026-12-20');
    expect(findDate('Dec 20, 2026', today)).toBe('2026-12-20');
    expect(findDate('12/20/26', today)).toBe('2026-12-20');
    expect(findDate('03.12.2026', today)).toBe('2026-12-03');
    expect(findDate('01/01/2031', today)).toBeUndefined();
  });

  it('guesses the currency, using hints for a bare $', () => {
    expect(findCurrency('Total ฿350')).toBe('THB');
    expect(findCurrency('NZD 12.00')).toBe('NZD');
    expect(findCurrency('Total $12.00', ['THB', 'SGD'])).toBe('SGD');
    expect(findCurrency('Total 12.00')).toBeUndefined();
  });
});
