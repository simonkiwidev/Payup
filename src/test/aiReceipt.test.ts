import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS worker module
import { misfit, MODELS, parseAnswer, readReceipt, verifyToken } from '../../worker/ai.js';
import { fromAi } from '../lib/aiReceipt';
import { splitQuantities } from '../lib/receiptParse';
import { receiptDate } from '../lib/receiptParse';

const b64 = (v: unknown) => btoa(typeof v === 'string' ? v : JSON.stringify(v)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');

async function signer() {
  const pair = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const jwk = { ...(await crypto.subtle.exportKey('jwk', pair.publicKey)), kid: 'k1' };
  const sign = async (claims: object) => {
    const body = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64(claims)}`;
    const sig = new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', pair.privateKey, new TextEncoder().encode(body)));
    return `${body}.${b64(String.fromCharCode(...sig))}`;
  };
  return { sign, keys: async () => [jwk] };
}

const good = { aud: 'demo', iss: 'https://securetoken.google.com/demo', sub: 'u1', exp: Date.now() / 1000 + 600 };
const answer = { merchant: 'Test Cafe', total: 14, items: [{ qty: 2, name: 'Coffee', amount: 14, kind: 'item' }] };

describe('AI receipt worker', () => {
  it('only accepts a genuine, current token for this project', async () => {
    const { sign, keys } = await signer();
    expect(await verifyToken(await sign(good), 'demo', keys)).toBe('u1');
    expect(await verifyToken(await sign({ ...good, exp: 1 }), 'demo', keys)).toBeNull();
    expect(await verifyToken(await sign({ ...good, aud: 'other' }), 'demo', keys)).toBeNull();
    const [h, , s] = (await sign(good)).split('.');
    expect(await verifyToken(`${h}.${b64({ ...good, sub: 'someone-else' })}.${s}`, 'demo', keys)).toBeNull();
    expect(await verifyToken('', 'demo', keys)).toBeNull();
  });

  it('refuses strangers, and falls back to the second model', async () => {
    const { sign, keys } = await signer();
    const used: string[] = [];
    const env = {
      ASSETS: { fetch: async () => new Response('{"projectId":"demo"}') },
      AI: {
        run: async (model: string) => {
          used.push(model);
          return used.length === 1 ? { choices: [{ message: { content: 'sorry' } }] } : { response: `\`\`\`json\n${JSON.stringify(answer)}\n\`\`\`` };
        },
      },
    };
    const call = (token: string) => readReceipt(new Request('https://x.test/api/read-receipt', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: new Uint8Array([1, 2, 3]) }), env, keys);
    expect((await call('nope')).status).toBe(401);
    expect(used).toEqual([]);
    const res = await call(await sign(good));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(answer);
    expect(used).toEqual(MODELS);
  });

  it('asks again when the lines do not add up, and keeps the best answer', async () => {
    const { sign, keys } = await signer();
    const off = { ...answer, items: [{ qty: 1, name: 'Coffee', amount: 30, kind: 'item' }] };
    const near = { ...answer, items: [{ qty: 1, name: 'Coffee', amount: 13, kind: 'item' }] };
    const token = await sign(good);
    const call = async (answers: object[]) => {
      const asked: { model: string; turns: number }[] = [];
      const env = {
        ASSETS: { fetch: async () => new Response('{"projectId":"demo"}') },
        AI: { run: async (model: string, { messages }: { messages: unknown[] }) => (asked.push({ model, turns: messages.length }), { response: JSON.stringify(answers[asked.length - 1]) }) },
      };
      const res = await readReceipt(new Request('https://x.test/api/read-receipt', { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: new Uint8Array([1]) }), env, keys);
      return { asked, data: await res.json() };
    };
    expect(await call([answer])).toEqual({ asked: [{ model: MODELS[0], turns: 1 }], data: answer });
    expect(await call([off, answer])).toEqual({ asked: [{ model: MODELS[0], turns: 1 }, { model: MODELS[0], turns: 3 }], data: answer });
    const worst = await call([off, near, off]);
    expect(worst.asked.map((a) => a.model)).toEqual([MODELS[0], MODELS[0], MODELS[1]]);
    expect(worst.data).toEqual(near);
    expect(misfit({ total: 9, items: [{ amount: 10 }, { amount: 1, kind: 'discount' }] })).toBe(0);
  });

  it('ignores answers without items', () => {
    expect(parseAnswer({ response: '{"items":[]}' })).toBeNull();
    expect(parseAnswer({ response: 'no idea' })).toBeNull();
  });
});

describe('tidying the AI answer', () => {
  it('makes bill lines and drops anything odd', () => {
    const r = fromAi({
      merchant: 'io Italian Osteria',
      date: '2026-08-18',
      currency: 'sgd',
      currency_text: 'Total (SGD)',
      total: '432.84',
      items: [
        { qty: 2, name: 'Porchetta Small', amount: 24, kind: 'item' },
        { qty: 1, name: 'GST 9%', amount: 35.74, kind: 'charge' },
        { qty: 1, name: 'Promo', amount: 5, kind: 'discount' },
        { name: '', amount: 3 },
        { name: 'Nothing', amount: 'free' },
      ],
    });
    expect(r.items).toEqual([
      { name: 'Porchetta Small', amount: '24.00', mode: 'equal', qty: 2 },
      { name: 'GST 9%', amount: '35.74', mode: 'bill', qty: 1 },
      { name: 'Promo', amount: '-5.00', mode: 'bill', qty: 1 },
    ]);
    expect(r.guess).toEqual({ total: '432.84', date: '2026-08-18', currency: 'SGD', merchant: 'io Italian Osteria' });
    expect(fromAi({ currency: 'GBP', total: 5 }).guess.currency).toBeUndefined();
    expect(fromAi({ currency: 'GBP', currency_text: '£', total: 5 }).guess.currency).toBe('GBP');
    expect(fromAi(null)).toEqual({ guess: {}, items: [] });
  });

  it('gets quantities right, and does not turn "iO Beer" into ten beers', () => {
    const lines = (merchant: string, items: object[]) => splitQuantities(fromAi({ merchant, items }).items).map((i) => `${i.name} ${i.amount}`);
    // as the AI really answered for this receipt
    expect(lines('io Italian Osteria', [{ qty: 10, name: 'BEER 450ML', amount: 34 }])).toEqual(['iO BEER 450ML 34.00']);
    expect(lines('io Italian Osteria', [{ qty: 1, name: '10 MERLOT GLS', amount: 12 }])).toEqual(['iO MERLOT GLS 12.00']);
    // the copied row wins over the quantity
    expect(lines('io Italian Osteria', [{ row: '2 10 BEER 450ML 34.00', qty: 10, name: 'BEER 450ML', amount: 34 }])).toEqual(['BEER 450ML 17.00', 'BEER 450ML 17.00']);
    expect(lines('Cafe', [{ row: '2 CANNOLI 28.00', qty: 1, name: 'CANNOLI', amount: 28 }])).toEqual(['CANNOLI 14.00', 'CANNOLI 14.00']);
    expect(lines('Cafe', [{ row: '3x Small Water 1.50 4.50', qty: 3, name: '3x Small Water', amount: 4.5 }])).toHaveLength(3);
    expect(lines('Cafe', [{ qty: 12, name: 'Satay', amount: 12 }])).toEqual(['12 Satay 12.00']);
    expect(lines('Cafe', [{ row: '7 UP 3.00', qty: 1, name: '7 UP', amount: 3 }])).toEqual(['7 UP 3.00']);
  });

  it('uses the tax to correct a misread total and percentage, but only when the items are proven right', () => {
    const items = [{ name: 'Food', amount: 361, kind: 'item' }, { name: 'SERVICE CHARGES 10%', amount: 36.1, kind: 'charge' }, { name: 'GST 5%', amount: 35.74, kind: 'charge' }];
    const r = fromAi({ total: 432.64, items });
    expect(r.guess.total).toBe('432.84');
    expect(r.items.map((i) => i.name)).toEqual(['Food', 'SERVICE CHARGES 10%', 'GST 9%']);
    // an item is wrong here: keep the total as read, so the warning still shows
    const wrong = fromAi({ total: 432.84, items: [{ ...items[0], amount: 360.8 }, ...items.slice(1)] });
    expect(wrong.guess.total).toBe('432.84');
    expect(wrong.items[2].name).toBe('GST 5%');
  });
});

it('corrects a misread year, and ignores a date no receipt would have', () => {
  const today = new Date(2026, 11, 30);
  expect(receiptDate('2020-06-18', today)).toBe('2026-06-18');
  expect(receiptDate('2026-06-18', today)).toBe('2026-06-18');
  expect(receiptDate('2025-12-31', today)).toBe('2025-12-31');
  expect(receiptDate('2011-06-18', today)).toBeUndefined();
  expect(receiptDate('2026-02-31', today)).toBeUndefined();
  expect(receiptDate('', today)).toBeUndefined();
});
