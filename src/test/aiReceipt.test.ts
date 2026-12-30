import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS worker module
import { MODELS, parseAnswer, readReceipt, verifyToken } from '../../worker/ai.js';
import { fromAi } from '../lib/aiReceipt';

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
      { name: '2x Porchetta Small', amount: '24.00', mode: 'equal' },
      { name: 'GST 9%', amount: '35.74', mode: 'bill' },
      { name: 'Promo', amount: '-5.00', mode: 'bill' },
    ]);
    expect(r.guess).toEqual({ total: '432.84', date: '2026-08-18', currency: 'SGD', merchant: 'io Italian Osteria' });
    expect(fromAi(null)).toEqual({ guess: {}, items: [] });
  });
});
