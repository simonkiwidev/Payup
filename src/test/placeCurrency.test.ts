import { describe, expect, it } from 'vitest';
import { fromAi } from '../lib/aiReceipt';
import { placeCurrency } from '../lib/placeCurrency';
import { findCurrency } from '../lib/receiptParse';

const mill = 'The Mill\nABN: 87 715 951 866\n71 Hardware Lane\nMelbourne, 3000\nPhone: (03) 9600 1454\n1 Lamb Ragu (Serve) $28.00\nTotal (inc GST): $77.00\nwww.ordermate.com.au';

describe('currency from where the receipt is from', () => {
  it('uses the tax number, address, phone or website', () => {
    expect(findCurrency(mill, ['SGD'])).toBe('AUD');
    expect(findCurrency('CAFE\n12 Queen St, Auckland 1010\nTotal $9.00', ['SGD'])).toBe('NZD');
    expect(findCurrency('io Italian Osteria\n4 Hillview Rise, #02-01\nHillV2, (S 667979)\nGST Reg No : 20-0517740-C\nTOTAL 432.84', ['AUD'])).toBe('SGD');
    expect(findCurrency('DINER\nSan Francisco, CA 94105\nTotal $9.00', ['SGD'])).toBe('USD');
  });
  it('lets a printed currency win, and keeps the usual one when there is no clue', () => {
    expect(findCurrency(`${mill}\nS$77.00`, [])).toBe('SGD');
    expect(findCurrency('CAFE\nTotal $9.00', ['SGD'])).toBe('SGD');
  });
  it('is not fooled by food, or by clues that disagree', () => {
    expect(findCurrency('Wok Star\n2 Singapore Noodles $30.00\nBangkok Salad $12.00\nTotal $42.00', ['NZD'])).toBe('NZD');
    expect(placeCurrency('www.a.com.au\nwww.b.co.nz')).toBeUndefined();
    // it says $, so it can't be baht
    expect(placeCurrency('12 Bangkok Lane\nTotal $9')).toBeUndefined();
  });
  it('works with AI reading', () => {
    const ai = { merchant: 'The Mill', total: 77, currency: 'USD', currency_text: '$', items: [] };
    expect(fromAi({ ...ai, place_text: 'ABN: 87 715 951 866\nMelbourne, 3000' }).guess.currency).toBe('AUD');
    expect(fromAi(ai).guess.currency).toBeUndefined();
  });
});
