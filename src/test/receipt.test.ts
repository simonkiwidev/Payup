import { describe, expect, it } from 'vitest';
import { findCurrency, findDate, normaliseAmount, parseReceipt, dropIncludedTax, reliableItems } from '../lib/receiptParse';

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

describe('receipt item lines', () => {
  it('reads dishes, tax and service charge from a Singapore receipt', async () => {
    const { parseItems } = await import('../lib/receiptParse');
    const text = `TOAST BOX\nDate: 24/12/2026 13:05\nTable 12\n2 Kaya Toast Set    11.60\n1 Iced Milo          3.20\nSubtotal            14.80\nSvc Chg 10%          1.48\nGST 9%               1.47\nTOTAL S$17.75\nVISA                17.75`;
    expect(parseItems(text)).toEqual([
      { name: '2 Kaya Toast Set', amount: '11.60', mode: 'equal' },
      { name: '1 Iced Milo', amount: '3.20', mode: 'equal' },
      { name: 'Svc Chg 10%', amount: '1.48', mode: 'bill' },
      { name: 'GST 9%', amount: '1.47', mode: 'bill' },
    ]);
  });
  it('reads Thai lines and turns a discount into a negative % of bill line', async () => {
    const { parseItems } = await import('../lib/receiptParse');
    const text = `ร้านส้มตำนัว\n25/12/2569\nส้มตำไทย 1 x 80.00\nไก่ทอด 1 x 120.00\nรวม 200.00\nส่วนลด 20.00\nรวมทั้งสิ้น 180.00\nเงินสด 500.00\nเงินทอน 320.00`;
    expect(parseItems(text)).toEqual([
      { name: 'ส้มตำไทย 1', amount: '80.00', mode: 'equal' },
      { name: 'ไก่ทอด 1', amount: '120.00', mode: 'equal' },
      { name: 'ส่วนลด', amount: '-20.00', mode: 'bill' },
    ]);
  });
  it('skips addresses, phone numbers and lines after the total', async () => {
    const { parseItems } = await import('../lib/receiptParse');
    const text = `BANGKOK NOODLE HOUSE\n123 Sukhumvit Soi 11\nTel 02 123 4567\n2 Pad Thai           360.00\n1 Tom Yum Goong       280.00\nService 10%          64.00\nTOTAL THB 704.00\nThank you 1.00`;
    expect(parseItems(text).map((i) => i.name)).toEqual(['2 Pad Thai', '1 Tom Yum Goong', 'Service 10%']);
  });
  it('reads a real photographed receipt: wrapped names, two price columns, margin specks', async () => {
    const { parseItems, parseReceipt } = await import('../lib/receiptParse');
    // what the reader produced for a phone photo; the true total is 47.50, read as 47.60
    const text = `TEST LEAF RESTAURANT
Date: 25-10-2026 12:31:42 AM
QT ITEM PRICE TOTAL
Fad: 1x Garlic Naan ~~ 4.00 4.00
iv  § 1x Panner Butter 10.00 10.00
iF Masala |
¥ £4 2x Kothu Prata 8.50 17.00 |
5 Mutton |
“ 1x Egg Prata 2.00 200 |
3x Small Mineral 1.50 4.50
Water
1 2x Orreo 5.00
“= Milkshake Ea 00 -
B : 47.60 |
oll Tena ing 47.60 9`;
    expect(parseItems(text).map((i) => [i.name, i.amount])).toEqual([
      ['1x Garlic Naan', '4.00'],
      ['1x Panner Butter Masala', '10.00'],
      ['2x Kothu Prata Mutton', '17.00'],
      ['1x Egg Prata', '2.00'],
      ['3x Small Mineral Water', '4.50'],
      ['2x Orreo Milkshake', '10.00'],
    ]);
    expect(parseReceipt(text, { today: new Date('2026-12-28') }).total).toBe('47.50');
  });
  it('leaves a bill empty rather than filling it with a garbled reading', async () => {
    const { reliableItems, receiptMisfit } = await import('../lib/receiptParse');
    expect(reliableItems('Ung 5\nRA y ER 2\nNE 2 NG 2.00\nTR 3\nMag 5')).toEqual([]);
    expect(reliableItems('Laksa 12.00\nSatay 8.00\nTOTAL 432.84')).toEqual([]);
    expect(receiptMisfit('Laksa 12.00\nSatay 8.00\nTOTAL 20.00')).toBe(0);
  });
  it('shows the quantity the same way when the "x" was not read', async () => {
    const { parseItems } = await import('../lib/receiptParse');
    expect(parseItems('1x Egg Prata 2.00 2.00\n2 Orreo Milkshake 5.00 10.00\nTOTAL 12.00').map((i) => i.name)).toEqual(['1x Egg Prata', '2x Orreo Milkshake']);
  });
});

describe('one line per thing', () => {
  it('splits quantities, keeps the sum, and leaves charges and 7 Up alone', async () => {
    const { splitQuantities } = await import('../lib/receiptParse');
    const out = splitQuantities([
      { name: '2x Orreo Milkshake', amount: '10.00', mode: 'equal' },
      { name: '3 Beer', amount: '10.00', mode: 'equal' },
      { name: '1x Egg Prata', amount: '2.00', mode: 'equal' },
      { name: '7 Up', amount: '2.00', mode: 'equal' },
      { name: 'Service 10%', amount: '2.40', mode: 'bill' },
    ]);
    expect(out.map((i) => `${i.name} ${i.amount}`)).toEqual(['Orreo Milkshake 5.00', 'Orreo Milkshake 5.00', 'Beer 3.34', 'Beer 3.33', 'Beer 3.33', 'Egg Prata 2.00', '7 Up 2.00', 'Service 10% 2.40']);
  });
});

describe('tax that is already in the prices', () => {
  const mill = 'The Mill\nTAX INVOICE\n1 Bruschetta of the Day (Serve) $15.00\n1 Lamb Ragu (Serve) $28.00\n1 Lemon Lime Bitters (Glass) $8.00\n1 Cosmopolitan (Serve) $26.00\nGST Component: $7.00\nTotal (inc GST): $77.00\n01-01-2027 9:02 PM';
  const names = (l: { name: string }[]) => l.map((i) => i.name);
  const line = (name: string, amount: string, mode: 'equal' | 'bill' = 'bill') => ({ name, amount, mode });

  it('is not added again', () => {
    const found = dropIncludedTax(reliableItems(mill), parseReceipt(mill).total);
    expect(found).toHaveLength(4);
    expect(found.reduce((a, i) => a + Number(i.amount), 0)).toBe(77);
    // said in the name, even if a line was misread so the sum doesn't match
    expect(names(dropIncludedTax([line('Ragu', '27.00', 'equal'), line('Hi GST Component', '7.00')], '77.00'))).toEqual(['Ragu']);
    // not said, but the total is already made without it
    expect(names(dropIncludedTax([line('Ragu', '28.00', 'equal'), line('GST', '2.55')], '28.00'))).toEqual(['Ragu']);
  });
  it('is kept when it is charged on top', () => {
    const items = [line('Pizza', '100.00', 'equal'), line('Service 10%', '10.00'), line('GST 9%', '9.90')];
    expect(dropIncludedTax(items, '119.90')).toEqual(items);
    expect(dropIncludedTax(items)).toEqual(items);
  });
});
