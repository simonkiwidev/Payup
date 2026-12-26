/**
 * On-device receipt reading. Loads Tesseract (open-source OCR) only when someone scans,
 * from our own site, so the photo never leaves the device and nothing is paid for.
 */

export type OcrProgress = { stage: 'loading' | 'reading'; progress: number };

/** Grey-scale, upscale small photos and stretch contrast: helps OCR on thermal receipts. */
async function prepare(file: Blob): Promise<HTMLCanvasElement> {
  const img = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions);
  const long = Math.max(img.width, img.height);
  const scale = long > 2200 ? 2200 / long : long < 1400 ? 1400 / long : 1;
  const w = Math.round(img.width * scale);
  const h = Math.round(img.height * scale);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(img, 0, 0, w, h);
  const data = ctx.getImageData(0, 0, w, h);
  const px = data.data;
  // luminance histogram → stretch the 2nd..98th percentile to full range
  const hist = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    const y = (px[i] * 299 + px[i + 1] * 587 + px[i + 2] * 114) / 1000;
    px[i] = y;
    hist[y | 0]++;
  }
  const total = w * h;
  let lo = 0;
  let hi = 255;
  for (let acc = 0; lo < 255 && (acc += hist[lo]) < total * 0.02; lo++);
  for (let acc = 0; hi > 0 && (acc += hist[hi]) < total * 0.02; hi--);
  const range = Math.max(1, hi - lo);
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.max(0, Math.min(255, ((px[i] - lo) * 255) / range));
    px[i] = px[i + 1] = px[i + 2] = v;
  }
  ctx.putImageData(data, 0, 0);
  return c;
}

export async function readReceiptImage(file: Blob, onProgress?: (p: OcrProgress) => void): Promise<string> {
  const [{ createWorker }, canvas] = await Promise.all([import('tesseract.js'), prepare(file)]);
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
    const { data } = await worker.recognize(canvas);
    return data.text;
  } finally {
    void worker.terminate();
  }
}
