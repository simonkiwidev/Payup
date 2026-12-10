/** Resize to max 1200px on the long side and compress to JPEG under ~300 KB. Returns a data URL. */
export async function compressImage(file: File, maxSide = 1200, maxBytes = 300 * 1024): Promise<string> {
  const bitmap = await loadImage(file);
  let w = bitmap.width;
  let h = bitmap.height;
  const scale = Math.min(1, maxSide / Math.max(w, h));
  w = Math.round(w * scale);
  h = Math.round(h * scale);
  const canvas = document.createElement('canvas');
  let quality = 0.82;
  for (let attempt = 0; attempt < 8; attempt++) {
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, w, h);
    ctx.drawImage(bitmap, 0, 0, w, h);
    const url = canvas.toDataURL('image/jpeg', quality);
    const bytes = Math.floor(((url.length - url.indexOf(',') - 1) * 3) / 4);
    if (bytes <= maxBytes) return url;
    if (quality > 0.45) quality -= 0.12;
    else {
      w = Math.round(w * 0.8);
      h = Math.round(h * 0.8);
    }
  }
  return canvas.toDataURL('image/jpeg', 0.4);
}

function loadImage(file: File): Promise<HTMLImageElement | ImageBitmap> {
  if ('createImageBitmap' in window) {
    return createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions).catch(() => loadViaImg(file));
  }
  return loadViaImg(file);
}

function loadViaImg(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}
