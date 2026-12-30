import { describe, expect, it } from 'vitest';
import { boxValues, formatPart, joinParts, methodFor, PAY_METHODS, payParts } from '../lib/payMethods';
import { formatDetail } from '../lib/settle';

const parts = (label: string) => methodFor(label).parts!;
const uk = parts('UK bank');
const bank = parts('Bank account');

describe('bank details with separate numbers', () => {
  it('tidies while typing', () => {
    expect(['1', '123', '123456', '12-34-567'].map((v) => formatPart(uk[0], v))).toEqual(['1', '12-3', '12-34-56', '12-34-56']);
    expect(formatPart(parts('AU bank (BSB)')[0], '062000')).toBe('062-000');
    expect(formatPart(parts('Indian bank')[0], 'abcd 0123456x')).toBe('ABCD0123456');
  });
  it('keeps every box as typed, however far along it is', () => {
    for (const m of PAY_METHODS) {
      if (!m.parts) continue;
      for (let on = 1; on < 2 ** m.parts.length; on++) {
        const v = m.parts.map((p, i) => (on & (1 << i) ? formatPart(p, p.example).slice(0, 3) : ''));
        expect(boxValues(m.parts, joinParts(v))).toEqual(v);
        expect(boxValues(m.parts, joinParts(v).trim())).toEqual(v); // saved
      }
    }
    // a space at the end of a name being typed
    expect(boxValues(bank, joinParts(['Standard ', '1']))).toEqual(['Standard ', '1']);
    expect(joinParts(['', ''])).toBe('');
  });
  it('reads details saved before there were separate boxes', () => {
    for (const v of ['12-34-56 12345678', '123456 12345678', '12 34 56 12345678', '12-34-56, 12345678']) expect(boxValues(uk, v)).toEqual(['12-34-56', '12345678']);
    expect(boxValues(uk, '12345678')).toEqual(['', '12345678']);
    expect(boxValues(bank, 'DBS 123-456789-0')).toEqual(['DBS', '123-456789-0']);
    expect(boxValues(bank, 'ask me')).toEqual(['', 'ask me']);
  });
  it('shows them separately only when it is clear which is which', () => {
    const d = { id: '1', method: 'UK bank', value: '12-34-56 · 12345678', currency: 'GBP' };
    const both = [['Sort code', '12-34-56'], ['Account number', '12345678']];
    const show = (x: typeof d) => payParts(x)?.map((p) => [p.label, p.value]) ?? null;
    expect(show(d)).toEqual(both);
    expect(show({ ...d, value: '12-34-56 12345678' })).toEqual(both);
    expect(show({ ...d, value: 'Barclays 12-34-56 12345678' })).toBeNull();
    expect(show({ ...d, method: 'PayNow', value: '9123 4567' })).toBeNull();
    expect(formatDetail(d)).toBe('UK bank: Sort code 12-34-56, Account number 12345678 (GBP)');
  });
});
