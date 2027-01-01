import { Camera, ClipboardPaste, ImageUp, Loader2, Sparkles } from 'lucide-react';
import { useRef, useState, type ChangeEvent } from 'react';
import { aiReadReceipt } from '../lib/aiReceipt';
import { readReceiptImage, type OcrProgress } from '../lib/ocr';
import { placeCurrency } from '../lib/placeCurrency';
import { parseReceipt, type ReceiptGuess, type ReceiptItem } from '../lib/receiptParse';
import { Button, Modal, inputCls } from './ui';

export interface ScanResult {
  guess: ReceiptGuess;
  text: string;
  file?: File;
  /** set by AI reading, which lists the items itself */
  items?: ReceiptItem[];
}

/** Scan a receipt (camera or upload) or paste its text: reads a receipt on this device and hands back what it found. */
export function ReceiptScanner({ currencyHints, onResult, onError }: { currencyHints: string[]; onResult: (r: ScanResult) => void; onError: (msg: string) => void }) {
  const [progress, setProgress] = useState<OcrProgress | null>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [asking, setAsking] = useState(false);
  const firstText = useRef('');

  const askAi = async () => {
    if (!photo) return;
    setAsking(true);
    try {
      const { guess, items } = await aiReadReceipt(photo);
      // the first scan may have caught the address even if it couldn't read the prices
      guess.currency ??= placeCurrency(firstText.current);
      onResult({ guess, items, text: items.map((i) => `${i.name}  ${i.amount}`).join('\n'), file: photo });
    } catch (e) {
      onError(e instanceof Error ? e.message : "AI couldn't read it.");
    } finally {
      setAsking(false);
    }
  };

  const scan = async (file: File | undefined) => {
    if (!file) return;
    setPhoto(file);
    firstText.current = '';
    setProgress({ stage: 'loading', progress: 0 });
    try {
      const text = await readReceiptImage(file, setProgress);
      firstText.current = text;
      onResult({ guess: parseReceipt(text, { currencyHints }), text, file });
    } catch (e) {
      console.error('receipt scan failed', e);
      onError(navigator.onLine ? "Couldn't read that receipt. Try a sharper, flatter photo, or type it in." : 'The receipt reader needs internet the first time you use it.');
    } finally {
      setProgress(null);
    }
  };

  const pickPhoto = (e: ChangeEvent<HTMLInputElement>) => {
    void scan(e.target.files?.[0]);
    e.target.value = '';
  };

  const busy = progress !== null;
  const pct = Math.round((progress?.progress ?? 0) * 100);

  return (
    <div className="rounded-2xl bg-surface2 p-3">
      {asking ? (
        <p role="status" className="flex min-h-11 items-center gap-3 text-[15px] font-semibold">
          <Loader2 className="animate-spin" size={20} aria-hidden /> AI is reading the receipt…
        </p>
      ) : busy ? (
        <p role="status" className="flex min-h-11 items-center gap-3 text-[15px] font-semibold">
          <Loader2 className="animate-spin" size={20} aria-hidden />
          {progress.stage === 'loading' ? 'Getting the receipt reader ready…' : `Reading receipt… ${pct}%`}
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          <p className="w-full text-[14px] font-semibold">Scan receipt</p>
          {/* capture opens the camera straight away; without it, phones show the photo library */}
          <label className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-primary px-4 font-semibold text-white focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2">
            <Camera size={18} aria-hidden /> Camera
            <input type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Scan receipt with the camera" onChange={pickPhoto} />
          </label>
          <label className="inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 rounded-full bg-surface px-4 font-semibold ring-1 ring-line focus-within:ring-2 focus-within:ring-primary">
            <ImageUp size={18} aria-hidden /> Upload
            <input type="file" accept="image/*" className="sr-only" aria-label="Upload a receipt photo" onChange={pickPhoto} />
          </label>
          <button type="button" onClick={() => setPasting(true)} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full px-4 font-semibold text-primary-text">
            <ClipboardPaste size={18} aria-hidden /> Paste text
          </button>
        </div>
      )}
      {photo && !busy && !asking && (
        <button type="button" onClick={() => void askAi()} className="mt-1 inline-flex min-h-11 items-center gap-2 rounded-full bg-surface px-4 text-[14px] font-semibold ring-1 ring-line">
          <Sparkles size={16} aria-hidden /> Not right? Try AI reading
        </button>
      )}
      <p className="mt-2 text-[12px] text-ink2">
        {photo ? 'Scanning happens on this device. AI reading sends the photo to Cloudflare to be read.' : "Read on this device: the photo isn't sent anywhere."} You can check everything before saving.
      </p>

      <Modal
        open={pasting}
        onClose={() => setPasting(false)}
        title="Paste receipt text"
        footer={
          <Button
            block
            disabled={!pasted.trim()}
            onClick={() => {
              onResult({ guess: parseReceipt(pasted, { currencyHints }), text: pasted });
              setPasting(false);
              setPasted('');
            }}
          >
            Fill in the expense
          </Button>
        }
      >
        <p className="mb-2 text-[14px] text-ink2">On iPhone or iPad, press and hold the text in a receipt photo, tap Select All, then Copy, and paste it here.</p>
        <textarea className={inputCls} rows={8} aria-label="Receipt text" value={pasted} onChange={(e) => setPasted(e.target.value)} placeholder={'TOTAL  ฿1,840.00\n25/12/2026'} />
      </Modal>
    </div>
  );
}
