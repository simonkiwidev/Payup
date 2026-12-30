/**
 * On-device receipt reading. Loads Tesseract (open-source OCR) only when someone scans,
 * from our own site, so the photo never leaves the device and nothing is paid for.
 */
import type { PSM } from 'tesseract.js';
import { receiptMisfit } from './receiptParse';

export type OcrProgress = { stage: 'loading' | 'reading'; progress: number };

/**
 * How far the text lines are from level, in degrees. Tries a range of angles and keeps the one
 * where the dark pixels bunch most tightly into rows.
 */
function skewAngle(canvas: HTMLCanvasElement): number {
  const k = 800 / Math.max(canvas.width, canvas.height);
  const c = document.createElement('canvas');
  c.width = Math.round(canvas.width * k);
  c.height = Math.round(canvas.height * k);
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(canvas, 0, 0, c.width, c.height);
  const px = ctx.getImageData(0, 0, c.width, c.height).data;
  const dark: number[] = [];
  // the middle of the photo is where the receipt is; edges are table, fingers, menus
  for (let y = Math.round(c.height * 0.15); y < c.height * 0.85; y++) {
    for (let x = Math.round(c.width * 0.15); x < c.width * 0.85; x++) if (px[(y * c.width + x) * 4] < 180) dark.push(x, y);
  }
  let best = 0;
  let bestScore = 0;
  const rows = new Float64Array(c.height + c.width);
  for (let deg = -25; deg <= 25; deg += 0.5) {
    const t = Math.tan((deg * Math.PI) / 180);
    rows.fill(0);
    for (let i = 0; i < dark.length; i += 2) rows[Math.round(dark[i + 1] - dark[i] * t + c.width / 2)]++;
    let score = 0;
    for (const n of rows) score += n * n;
    if (score > bestScore) {
      bestScore = score;
      best = deg;
    }
  }
  return best;
}

/** Turn the photo so the text lines are level. */
function level(canvas: HTMLCanvasElement, deg: number): HTMLCanvasElement {
  if (Math.abs(deg) < 1.5) return canvas;
  const c = document.createElement('canvas');
  c.width = canvas.width;
  c.height = canvas.height;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((-deg * Math.PI) / 180);
  ctx.drawImage(canvas, -canvas.width / 2, -canvas.height / 2);
  return c;
}

/**
 * Grey-scale, resize so small print is big enough, then even out the lighting: each pixel is
 * compared with the average around it, which removes shadows, creases and dark backgrounds.
 * This matters far more for phone photos than anything else.
 */
async function prepare(file: Blob): Promise<{ grey: HTMLCanvasElement; flat: HTMLCanvasElement; deg: number }> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const scale = 2200 / Math.max(img.width, img.height);
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  const plain = document.createElement('canvas');
  plain.width = w;
  plain.height = h;
  plain.getContext('2d')!.drawImage(c, 0, 0);
  const grey = new Uint8Array(w * h);
  for (let i = 0; i < grey.length; i++) grey[i] = (px[i * 4] * 299 + px[i * 4 + 1] * 587 + px[i * 4 + 2] * 114) / 1000;
  // summed-area table, so the local average around any pixel is cheap
  const sums = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let row = 0;
    for (let x = 0; x < w; x++) {
      row += grey[y * w + x];
      sums[(y + 1) * (w + 1) + x + 1] = sums[y * (w + 1) + x + 1] + row;
    }
  }
  const r = 30;
  for (let y = 0; y < h; y++) {
    const y0 = Math.max(0, y - r);
    const y1 = Math.min(h, y + r + 1);
    for (let x = 0; x < w; x++) {
      const x0 = Math.max(0, x - r);
      const x1 = Math.min(w, x + r + 1);
      const mean = (sums[y1 * (w + 1) + x1] - sums[y0 * (w + 1) + x1] - sums[y1 * (w + 1) + x0] + sums[y0 * (w + 1) + x0]) / ((x1 - x0) * (y1 - y0));
      const i = y * w + x;
      px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.min(255, (grey[i] / (mean + 1)) * 235);
    }
  }
  ctx.putImageData(data, 0, 0);
  const deg = skewAngle(c);
  return { flat: level(c, deg), grey: level(plain, deg), deg };
}

/**
 * The photo as a JPEG for AI reading, turned so the printed rows are level. On a tilted photo the AI
 * matches prices and quantities to the row above or below. Nothing is cut off by turning it.
 */
export async function straightPhoto(file: Blob, size = 2000): Promise<Blob> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const deg = await prepare(file).then((p) => p.deg, () => 0);
  const rad = (-deg * Math.PI) / 180;
  const w = Math.abs(img.width * Math.cos(rad)) + Math.abs(img.height * Math.sin(rad));
  const h = Math.abs(img.width * Math.sin(rad)) + Math.abs(img.height * Math.cos(rad));
  const scale = Math.min(1, size / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * scale);
  c.height = Math.round(h * scale);
  const ctx = c.getContext('2d')!;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate(rad);
  ctx.scale(scale, scale);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  return new Promise((ok, fail) => c.toBlob((b) => (b ? ok(b) : fail(new Error('image'))), 'image/jpeg', 0.88));
}

export async function readReceiptImage(file: Blob, onProgress?: (p: OcrProgress) => void): Promise<string> {
  const [{ createWorker }, photo] = await Promise.all([import('tesseract.js'), prepare(file)]);
  const base = new URL('/tesseract/', window.location.origin).href;
  onProgress?.({ stage: 'loading', progress: 0 });
  const worker = await createWorker('eng', 1, {
    workerPath: base + 'worker.min.js',
    corePath: base,
    langPath: base.replace(/\/$/, ''),
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text') onProgress?.({ stage: 'reading', progress: m.progress });
      else onProgress?.({ stage: 'loading', progress: m.progress });
    },
  });
  try {
    // try again another way while the items don't add up to the total, and keep the best reading
    const attempts = [
      { image: photo.flat, mode: '3' },
      { image: photo.grey, mode: '6' },
      { image: photo.flat, mode: '4' },
    ];
    let best = { text: '', misfit: Infinity };
    for (const { image, mode } of attempts) {
      await worker.setParameters({ tessedit_pageseg_mode: mode as PSM });
      const { data } = await worker.recognize(image);
      const misfit = receiptMisfit(data.text);
      if (misfit < best.misfit) best = { text: data.text, misfit };
      if (misfit === 0) break;
    }
    return best.text;
  } finally {
    void worker.terminate();
  }
}
