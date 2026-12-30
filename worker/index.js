// Cloudflare Worker in front of the static app. It only runs for /api/* and /join/* (see
// run_worker_first in wrangler.jsonc). /api/read-receipt is the optional AI receipt reader; for a "Split a bill" link it fills in the chat
// preview (WhatsApp, Messenger, iMessage) with the bill's name and total, which the
// link carries in its query string. Everything else is served straight from ./dist.

import { readReceipt } from './ai.js';

const DESC = 'Tap to tick what you had and see your share. No app or sign-up needed.';

// keep preview text plain: no quotes or angle brackets, short
const clean = (s, max) => (s || '').replace(/["<>\u0000-\u001f]/g, '').trim().slice(0, max);

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/read-receipt') return readReceipt(request, env);
    const page = await env.ASSETS.fetch(new Request(new URL('/', url), request));
    if (url.searchParams.get('bill') !== '1') return page;
    const what = clean(url.searchParams.get('t'), 80);
    const by = clean(url.searchParams.get('by'), 40);
    if (!what) return page;
    const title = by ? `${by} is splitting ${what}` : `Split the bill: ${what}`;
    const set = (content) => ({ element: (el) => el.setAttribute('content', content) });
    return new HTMLRewriter()
      .on('title', { element: (el) => el.setInnerContent(`${title} · PayUp`) })
      .on('meta[property="og:title"]', set(title))
      .on('meta[name="twitter:title"]', set(title))
      .on('meta[property="og:description"]', set(DESC))
      .on('meta[name="description"]', set(DESC))
      .on('meta[property="og:url"]', set(url.href))
      .on('meta[property="og:image"]', set(`${url.origin}/pwa-512.png`))
      .transform(page);
  },
};
