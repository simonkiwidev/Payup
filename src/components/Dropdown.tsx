import { Check, ChevronDown, Info } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from './ui';

export interface DropdownOption {
  value: string;
  label: string;
  hint?: string;
  /** a longer explanation, shown by an "i" button beside the option */
  info?: string;
}

/**
 * A dropdown that opens directly under (or above, if there's no room) its button,
 * with a scrollable list. Keyboard: arrows, Home/End, Enter, Escape; type to jump.
 */
export function Dropdown({
  value,
  options,
  onChange,
  label,
  placeholder = 'Choose…',
  trigger,
  className,
  compact,
  active: highlighted,
}: {
  value?: string;
  options: DropdownOption[];
  onChange: (v: string) => void;
  /** accessible name */
  label: string;
  placeholder?: string;
  /** custom trigger content (defaults to the selected label) */
  trigger?: ReactNode;
  className?: string;
  /** a small pill; the list opens right-aligned under it */
  compact?: boolean;
  /** outline the button to show something is chosen */
  active?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [info, setInfo] = useState<string | null>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  // stable, so it scrolls once when the explanation appears and not on every re-render
  const reveal = useCallback((el: HTMLElement | null) => el?.scrollIntoView({ block: 'nearest' }), []);
  const selected = options.find((o) => o.value === value);

  const openList = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
    setInfo(null);
    setOpen(true);
  };
  const choose = (i: number) => {
    const o = options[i];
    if (!o) return;
    onChange(o.value);
    setOpen(false);
    btn.current?.focus();
  };

  // close on outside tap
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!wrap.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [open]);

  // always drop down from the box; scroll the page so the whole list is visible
  useLayoutEffect(() => {
    if (!open) return;
    list.current?.focus({ preventScroll: true });
    list.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [open]);

  // keep the highlighted option in view
  useEffect(() => {
    if (!open) return;
    const l = list.current;
    const el = l?.querySelector<HTMLElement>(`[data-i="${active}"]`);
    if (!l || !el) return;
    // scroll inside the list only (scrollIntoView would also move the page)
    if (el.offsetTop < l.scrollTop) l.scrollTop = el.offsetTop - 4;
    else if (el.offsetTop + el.offsetHeight > l.scrollTop + l.clientHeight) l.scrollTop = el.offsetTop + el.offsetHeight - l.clientHeight + 4;
  }, [active, open]);

  const onKey = (e: React.KeyboardEvent) => {
    // the "i" buttons handle their own Enter and Space
    if ((e.target as HTMLElement).dataset.info && e.key !== 'Escape') return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!open) openList();
      else setActive((a) => Math.min(options.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!open) openList();
      else setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Home' && open) {
      e.preventDefault();
      setActive(0);
    } else if (e.key === 'End' && open) {
      e.preventDefault();
      setActive(options.length - 1);
    } else if ((e.key === 'Enter' || e.key === ' ') && open) {
      e.preventDefault();
      choose(active);
    } else if (e.key === 'Escape' && open) {
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
      btn.current?.focus();
    } else if (e.key === 'Tab' && open && !options.some((o) => o.info)) {
      setOpen(false);
    } else if (open && e.key.length === 1 && /\S/.test(e.key)) {
      const i = options.findIndex((o, k) => k > active && o.label.toLowerCase().startsWith(e.key.toLowerCase()));
      const j = i >= 0 ? i : options.findIndex((o) => o.label.toLowerCase().startsWith(e.key.toLowerCase()));
      if (j >= 0) setActive(j);
    }
  };

  return (
    <div ref={wrap} className={cx('relative', className)} onKeyDown={onKey}>
      <button
        ref={btn}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={id}
        aria-label={label}
        onClick={() => (open ? setOpen(false) : openList())}
        className={cx('flex items-center border text-left font-semibold', highlighted ? 'border-primary bg-sel ring-1 ring-primary' : 'border-line bg-surface', compact ? 'min-h-11 gap-1 rounded-full pr-2 pl-3 text-[14px]' : 'min-h-12 w-full gap-2 rounded-2xl px-4')}
      >
        <span className="min-w-0 flex-1 truncate">{trigger ?? selected?.label ?? <span className="font-normal text-ink2">{placeholder}</span>}</span>
        <ChevronDown size={compact ? 16 : 20} aria-hidden className={cx('shrink-0 text-ink2 transition-transform', open && 'rotate-180')} />
      </button>
      {open && (
        <ul
          ref={list}
          id={id}
          role="listbox"
          tabIndex={-1}
          aria-label={label}
          aria-activedescendant={`${id}-${active}`}
          className={cx(
            compact ? 'absolute right-0 w-64 max-h-96' : 'relative max-h-72',
            'anim-fade z-10 mt-1 overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-1 shadow-xl outline-none',
          )}
        >
          {options.map((o, i) => (
            <li key={o.value} role="presentation">
              <div role="presentation" className={cx('flex items-center rounded-xl', i === active && 'bg-surface2')}>
                <div
                  id={`${id}-${i}`}
                  data-i={i}
                  role="option"
                  aria-selected={o.value === value}
                  onPointerEnter={() => setActive(i)}
                  onClick={() => choose(i)}
                  className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3 px-3 py-2"
                >
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{o.label}</span>
                    {o.hint && <span className="block text-[12px] text-ink2">{o.hint}</span>}
                  </span>
                  {o.value === value && <Check size={18} className="shrink-0 text-primary-text" aria-hidden />}
                </div>
                {o.info && (
                  <button type="button" data-info="1" aria-label={`How ${o.label} works`} aria-expanded={info === o.value} onClick={() => setInfo((v) => (v === o.value ? null : o.value))} className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-primary-text">
                    <Info size={20} aria-hidden />
                  </button>
                )}
              </div>
              {o.info && info === o.value && (
                <p ref={reveal} className="mx-1 mb-1 rounded-xl border border-line p-3 text-[13px]">
                  {o.info}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
