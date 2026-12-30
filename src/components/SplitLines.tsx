import { Minus, Plus, Rows2 } from 'lucide-react';
import { useState } from 'react';
import { allocate, formatMoney } from '../lib/money';
import { Button, Modal, cx } from './ui';

export const MAX_LINES = 20;

/** "2 beers" read as one line: turn it into one line each, so different people can tick one. */
export function SplitLines({ name, amount, currency, onSplit, className }: { name: string; amount: number; currency: string; onSplit: (n: number) => void; className?: string }) {
  const [open, setOpen] = useState(false);
  const [n, setN] = useState(2);
  if (amount < 2) return null;
  const parts = allocate(amount, Array.from({ length: n }, () => 1));
  const round = 'inline-flex h-14 w-14 items-center justify-center rounded-full bg-surface2 disabled:opacity-40';
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setN(2);
          setOpen(true);
        }}
        aria-label={`Split ${name} into lines`}
        className={cx('inline-flex min-h-11 items-center gap-1.5 rounded-full text-[13px] font-semibold', className)}
      >
        <Rows2 size={16} aria-hidden /> Split into lines
      </button>
      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title={`How many ${name}?`}
        footer={
          <Button
            block
            onClick={() => {
              setOpen(false);
              onSplit(n);
            }}
          >
            Split into {n} lines
          </Button>
        }
      >
        <div className="flex items-center justify-center gap-6 py-2 text-ink">
          <button type="button" className={round} aria-label="Fewer" disabled={n <= 2} onClick={() => setN(n - 1)}>
            <Minus size={22} aria-hidden />
          </button>
          <span className="money w-14 text-center text-[44px] leading-none font-bold" aria-live="polite">{n}</span>
          <button type="button" className={round} aria-label="More" disabled={n >= Math.min(MAX_LINES, amount)} onClick={() => setN(n + 1)}>
            <Plus size={22} aria-hidden />
          </button>
        </div>
        <p className="pt-2 text-center text-[15px] text-ink2">
          {n} lines of {formatMoney(parts[n - 1], currency)}{parts[0] !== parts[n - 1] ? ' or so' : ''}, so each person can tick their own.
        </p>
      </Modal>
    </>
  );
}
