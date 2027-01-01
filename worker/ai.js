// "Try AI reading": a receipt photo in, line items out, using Cloudflare Workers AI.
// Only signed-in app users (including the automatic anonymous sign-in) may call it,
// so strangers can't use up the free daily allowance.

// tried in order; the second is the back-up if the first fails or answers nonsense
export const MODELS = ['@cf/google/gemma-4-26b-a4b-it', '@cf/meta/llama-4-scout-17b-16e-instruct'];

const PROMPT = `This is a photo of a shop or restaurant receipt. Reply with only JSON, no other text:
{"merchant": string, "date": "YYYY-MM-DD" or "", "currency": 3-letter code or "", "currency_text": string, "place_text": string, "total": number,
 "items": [{"row": string, "qty": number, "name": string, "amount": number, "kind": "item" | "charge" | "discount"}]}
"row" is the whole printed row copied from left to right, such as "2 CANNOLI 28.00". Write it first, then take the quantity, name and amount from it.
"qty" is the number in the quantity column, usually at the far left. Check it on every row: many rows are more than 1. Names can start with letters that look like digits: a place called "io" prints "2 iO BEER 34.00", which is 2 of "iO BEER", not 10 beers.
"amount" is the price of the whole line (all of the quantity). Use "charge" for tax, GST, VAT, service charge and tips.
Do not list subtotal, total, cash, change or card payment lines. Copy the numbers exactly as printed.
Go down the receipt one printed row at a time. The quantity, name and price of an item are on the same row: follow the row across, even if the paper is tilted, and never take a number from the row above or below.
"currency_text" is the currency symbol or code exactly as printed. Many receipts don't print one: then leave "currency" and "currency_text" empty, and don't guess.
"place_text" is the address, phone number, website and tax or business number (such as ABN, UEN or GST Reg No) exactly as printed, one per line. Leave out anything that isn't there.
Before you answer, check that all the amounts add up to the total.`;

const cents = (v) => Math.round((Number(String(v ?? '').replace(/[^\d.-]/g, '')) || 0) * 100);

/** How far the lines are from adding up to the total: 0 = exactly right, 1 = no total to check against. */
export function misfit(data) {
  const total = cents(data.total);
  if (total <= 0) return 1;
  const sum = data.items.reduce((a, i) => a + (i?.kind === 'discount' ? -Math.abs(cents(i.amount)) : cents(i?.amount)), 0);
  return Math.abs(sum - total) / total;
}

const recheck = (data) => {
  const sum = data.items.reduce((a, i) => a + (i?.kind === 'discount' ? -Math.abs(cents(i.amount)) : cents(i?.amount)), 0) / 100;
  return `Your lines add up to ${sum.toFixed(2)}, but the total you read is ${(cents(data.total) / 100).toFixed(2)}. Some prices or quantities are probably from the row above or below, or a line is missing or listed twice. Look at the photo again, row by row from the top, and reply with the corrected JSON only.`;
};

const MAX_BYTES = 4 * 1024 * 1024;
const JWKS = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';

const reply = (status, body) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });

const fromB64url = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const jsonPart = (s) => JSON.parse(new TextDecoder().decode(fromB64url(s)));

/** The user id from a Firebase ID token, or null if it isn't a genuine, current one for this project. */
export async function verifyToken(token, projectId, getKeys, now = Date.now() / 1000) {
  try {
    const [h, p, sig] = token.split('.');
    const header = jsonPart(h);
    const claims = jsonPart(p);
    if (header.alg !== 'RS256' || claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}` || !(claims.exp > now) || !claims.sub) return null;
    const jwk = (await getKeys()).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, fromB64url(sig), new TextEncoder().encode(`${h}.${p}`));
    return ok ? claims.sub : null;
  } catch {
    return null;
  }
}

const googleKeys = async () => (await (await fetch(JWKS, { cf: { cacheTtl: 3600, cacheEverything: true } })).json()).keys;

/** The JSON object inside a model's answer, if it has at least one item. */
export function parseAnswer(out) {
  let text = out?.choices?.[0]?.message?.content ?? out?.response ?? '';
  if (typeof text === 'object') text = JSON.stringify(text);
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start < 0 || end < start) return null;
  try {
    const data = JSON.parse(text.slice(start, end + 1));
    return Array.isArray(data.items) && data.items.length ? data : null;
  } catch {
    return null;
  }
}

const toBase64 = (bytes) => {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

export async function readReceipt(request, env, getKeys = googleKeys) {
  if (request.method !== 'POST') return reply(405, { error: 'method' });
  // written by the build (vite.config.ts), so there's no setting to keep in step by hand
  const config = await env.ASSETS.fetch(new URL('/firebase-project.json', request.url));
  const { projectId } = await config.json().catch(() => ({}));
  const token = (request.headers.get('authorization') ?? '').replace(/^Bearer /, '');
  const uid = projectId ? await verifyToken(token, projectId, getKeys) : null;
  if (!uid) return reply(401, { error: 'signin' });
  if (env.AI_LIMIT && !(await env.AI_LIMIT.limit({ key: uid })).success) return reply(429, { error: 'busy' });
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) return reply(413, { error: 'big' });
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_BYTES) return reply(413, { error: 'big' });

  const messages = [
    {
      role: 'user',
      content: [
        { type: 'text', text: PROMPT },
        { type: 'image_url', image_url: { url: `data:image/jpeg;base64,${toBase64(bytes)}` } },
      ],
    },
  ];
  let limit = false;
  let detail = '';
  let best = null;
  const run = async (model, msgs) => {
    try {
      const out = await env.AI.run(model, { messages: msgs, max_tokens: 5000, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
      const data = parseAnswer(out);
      if (!data) detail = 'no items in the answer';
      else if (!best || misfit(data) < misfit(best)) best = data;
    } catch (e) {
      console.error(model, String(e));
      detail = String(e).slice(0, 120);
      // 4006: the free daily allowance is used up
      if (/4006|neurons|daily/i.test(String(e))) limit = true;
    }
  };
  const good = () => best && misfit(best) < 0.0005;
  await run(MODELS[0], messages);
  // the lines should add up to the total. If not, show it the difference and ask again, then try the other model
  if (best && !good() && cents(best.total) > 0) await run(MODELS[0], [...messages, { role: 'assistant', content: JSON.stringify(best) }, { role: 'user', content: recheck(best) }]);
  if (!good() && !limit) await run(MODELS[1], messages);
  if (best) return reply(200, best);
  return reply(limit ? 429 : 502, { error: limit ? 'allowance' : 'unreadable', detail });
}
