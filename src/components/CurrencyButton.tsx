import { useEffect, useRef, useState } from 'react';
import { cx } from './ui';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * The button that shows and changes the currency. When a receipt changed it (`changed` is a new
 * object), it comes into view, then pulses twice and shows "SGD → AUD" for a moment.
 */
export function CurrencyButton({ currency, changed, onClick, className }: { currency: string; changed: { from: string } | null; onClick: () => void; className?: string }) {
  const ref = useRef<HTMLButtonElement>(null);
  // the change being shown; an earlier one stops showing as soon as there's a new one
  const [shown, setShown] = useState<{ from: string } | null>(null);
  const from = shown && shown === changed ? shown.from : null;

  useEffect(() => {
    const el = ref.current;
    if (!changed || !el) return;
    let frame = 0;
    let timer = 0;
    // clear of the header at the top and the edge at the bottom
    const inView = () => {
      const r = el.getBoundingClientRect();
      return r.top >= 90 && r.bottom <= window.innerHeight - 24;
    };
    const show = () => {
      setShown(changed);
      timer = window.setTimeout(() => setShown(null), 2600);
    };
    const scroll = (behavior: ScrollBehavior) => el.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : behavior });
    const start = performance.now();
    let last = NaN;
    let still = 0;
    let tries = 0;
    const wait = () => {
      const y = el.getBoundingClientRect().top;
      still = Math.abs(y - last) < 0.5 ? still + 1 : 0;
      last = y;
      // the new items appearing can cancel a smooth scroll: if it has stopped short, go again, then jump
      if (still > 5) {
        if (inView() || tries > 2) return show();
        tries++;
        still = 0;
        scroll(tries > 1 ? 'instant' : 'smooth');
      } else if (performance.now() - start > 3000) {
        if (!inView()) scroll('instant');
        return show();
      }
      frame = requestAnimationFrame(wait);
    };
    frame = requestAnimationFrame(wait);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [changed]);

  return (
    <>
      <button ref={ref} type="button" onClick={onClick} className={cx(className, from && 'anim-pulse2 !bg-accent !text-accent-ink')} aria-label={`Currency ${currency}. Change`}>
        {from ? `${from} → ${currency}` : currency}
      </button>
      <span role="status" className="sr-only">
        {from && `Currency changed to ${currency}`}
      </span>
    </>
  );
}
