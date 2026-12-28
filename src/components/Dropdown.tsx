import { Check, ChevronDown } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cx } from './ui';

export interface DropdownOption {
  value: string;
  label: string;
  hint?: string;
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
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const wrap = useRef<HTMLDivElement>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const id = useId();
  const selected = options.find((o) => o.value === value);

  const openList = () => {
    setActive(Math.max(0, options.findIndex((o) => o.value === value)));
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
    } else if (e.key === 'Tab' && open) {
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
        className={cx('flex items-center border border-line bg-surface text-left font-semibold', compact ? 'min-h-11 gap-1 rounded-full pr-2 pl-3 text-[14px]' : 'min-h-12 w-full gap-2 rounded-2xl px-4')}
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
            compact ? 'absolute right-0 w-64' : 'relative',
            'anim-fade z-10 mt-1 max-h-72 overflow-y-auto overscroll-contain rounded-2xl border border-line bg-surface p-1 shadow-xl outline-none',
          )}
        >
          {options.map((o, i) => (
            <li
              key={o.value}
              id={`${id}-${i}`}
              data-i={i}
              role="option"
              aria-selected={o.value === value}
              onPointerEnter={() => setActive(i)}
              onClick={() => choose(i)}
              className={cx('flex min-h-12 cursor-pointer items-center gap-3 rounded-xl px-3 py-2', i === active && 'bg-surface2')}
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{o.label}</span>
                {o.hint && <span className="block text-[12px] text-ink2">{o.hint}</span>}
              </span>
              {o.value === value && <Check size={18} className="shrink-0 text-primary-text" aria-hidden />}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
