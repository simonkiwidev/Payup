// Renders the PWA icons from SVG using the preinstalled Playwright Chromium.
// Usage: npm run icons
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const svg = (size, pad) => `<!doctype html><html><body style="margin:0">
<div style="width:${size}px;height:${size}px;background:#2563EB;display:flex;align-items:center;justify-content:center;border-radius:${pad ? 0 : size * 0.22}px">
<span style="font:800 ${size * (pad ? 0.34 : 0.46)}px/1 Inter,-apple-system,'Segoe UI',Helvetica,Arial,sans-serif;color:#fff;letter-spacing:-${size * 0.02}px">P$</span>
</div></body></html>`;

const out = [
  ['public/pwa-192.png', 192, false],
  ['public/pwa-512.png', 512, false],
  ['public/pwa-maskable-512.png', 512, true],
  ['public/apple-touch-icon.png', 180, true],
];
const browser = await chromium.launch();
for (const [file, size, square] of out) {
  const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
  await page.setContent(svg(size, square));
  await page.screenshot({ path: file, omitBackground: !square });
  await page.close();
  console.log('wrote', file);
}
await browser.close();
