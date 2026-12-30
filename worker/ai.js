// "Try AI reading": a receipt photo in, line items out, using Cloudflare Workers AI.
// Only signed-in app users (including the automatic anonymous sign-in) may call it,
// so strangers can't use up the free daily allowance.

// tried in order; the second is the back-up if the first fails or answers nonsense
export const MODELS = ['@cf/google/gemma-4-26b-a4b-it', '@cf/meta/llama-4-scout-17b-16e-instruct'];

const PROMPT = `This is a photo of a shop or restaurant receipt. Reply with only JSON, no other text:
{"merchant": string, "date": "YYYY-MM-DD" or "", "currency": 3-letter code or "", "total": number,
 "items": [{"qty": number, "name": string, "amount": number, "kind": "item" | "charge" | "discount"}]}
"amount" is the price of the whole line (all of the quantity). Use "charge" for tax, GST, VAT, service charge and tips.
Do not list subtotal, total, cash, change or card payment lines. Copy the numbers exactly as printed.`;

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
  for (const model of MODELS) {
    try {
      const out = await env.AI.run(model, { messages, max_tokens: 3000, temperature: 0, chat_template_kwargs: { enable_thinking: false } });
      const data = parseAnswer(out);
      if (data) return reply(200, data);
      detail = 'no items in the answer';
    } catch (e) {
      console.error(model, String(e));
      detail = String(e).slice(0, 120);
      // 4006: the free daily allowance is used up
      if (/4006|neurons|daily/i.test(String(e))) limit = true;
    }
  }
  return reply(limit ? 429 : 502, { error: limit ? 'allowance' : 'unreadable', detail });
}
