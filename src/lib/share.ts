/** Share text via the Web Share API, falling back to the clipboard. Returns what happened. */
export async function shareText(text: string, title?: string, url?: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (navigator.share) {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'cancelled';
    }
  }
  try {
    await navigator.clipboard.writeText(url ? `${text}\n${url}`.trim() : text);
    return 'copied';
  } catch {
    return 'failed';
  }
}

export async function shareFile(content: string, filename: string, mime: string): Promise<'shared' | 'downloaded'> {
  const file = new File([content], filename, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  const mobile = matchMedia('(pointer: coarse)').matches;
  if (mobile && nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: filename });
      return 'shared';
    } catch {
      /* fall back to download */
    }
  }
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'downloaded';
}
