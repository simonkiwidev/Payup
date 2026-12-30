import { ArrowDownLeft, ArrowUpRight, ChevronLeft, Minus, X } from 'lucide-react';
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { getCategory } from '../lib/categories';
import { formatMoney } from '../lib/money';
import type { Member } from '../lib/types';

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ');
}

/* ---------- Avatars ---------- */
const AVATAR_BG = ['#3F6B4A', '#3B5B8C', '#A4492A', '#0F766E', '#6D4C9F', '#8A6100', '#9D3D63', '#4B5563'];

export function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return Array.from(parts[0]).slice(0, 2).join('').toUpperCase();
  return (Array.from(parts[0])[0] + Array.from(parts[parts.length - 1])[0]).toUpperCase();
}

export function Avatar({ member, name, size = 36, className }: { member?: Pick<Member, 'name' | 'emoji' | 'colorIndex'> | null; name?: string; size?: number; className?: string }) {
  const n = member?.name ?? name ?? '?';
  const bg = AVATAR_BG[(member?.colorIndex ?? hash(n)) % AVATAR_BG.length];
  const label = member?.emoji || initials(n);
  const isEmoji = Boolean(member?.emoji) && /\p{Extended_Pictographic}/u.test(member!.emoji);
  return (
    <span
      aria-hidden
      className={cx('inline-flex shrink-0 select-none items-center justify-center rounded-full font-bold text-white', className)}
      style={{ width: size, height: size, background: isEmoji ? 'var(--c-surface2)' : bg, fontSize: isEmoji ? size * 0.55 : size * 0.38 }}
    >
      {label}
    </span>
  );
}

function hash(s: string) {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h;
}

/* ---------- Money with meaning (never colour only) ---------- */
export function balanceTone(amount: number) {
  return amount > 0 ? 'text-owed' : amount < 0 ? 'text-owe' : 'text-muted';
}

export function BalanceWords({ amount, currency, size = 'md', subject = 'you' }: { amount: number; currency: string; size?: 'sm' | 'md' | 'lg' | 'hero'; subject?: 'you' | string }) {
  const you = subject === 'you';
  const words = amount > 0 ? (you ? "you're owed" : 'is owed') : amount < 0 ? (you ? 'you owe' : 'owes') : 'settled up';
  const Icon = amount > 0 ? ArrowDownLeft : amount < 0 ? ArrowUpRight : Minus;
  const sz = {
    sm: { amt: 'text-[15px] font-semibold', word: 'text-[12px]', icon: 14 },
    md: { amt: 'text-[17px] font-bold', word: 'text-[13px]', icon: 16 },
    lg: { amt: 'money text-[28px] font-bold', word: 'text-[14px]', icon: 20 },
    hero: { amt: 'money text-[44px] leading-none font-bold', word: 'text-[15px]', icon: 24 },
  }[size];
  return (
    <span className={cx('inline-flex flex-col', balanceTone(amount))}>
      <span className={cx('inline-flex items-center gap-1 font-semibold', sz.word)}>
        <Icon size={sz.icon} aria-hidden strokeWidth={2.5} />
        {words}
      </span>
      {amount !== 0 && <span className={cx('tabular', sz.amt)}>{formatMoney(amount, currency, { sign: true })}</span>}
    </span>
  );
}

/* ---------- Layout ---------- */
export function Screen({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx('mx-auto min-h-full w-full max-w-xl pb-32', className)}>{children}</div>;
}

export function Header({ title, back, actions, subtitle, onBack, tint }: { title?: ReactNode; back?: string | true; actions?: ReactNode; subtitle?: ReactNode; onBack?: () => void; tint?: boolean }) {
  const nav = useNavigate();
  return (
    <header className={cx('pt-safe sticky top-0 z-20 backdrop-blur-md', tint ? 'bg-sage/90' : 'bg-bg/90')}>
      <div className="flex min-h-14 items-center gap-1 px-2">
        {back && (
          <IconButton
            label="Back"
            onClick={() => {
              if (onBack) onBack();
              else if (typeof back === 'string') nav(back);
              else if (window.history.length > 1) nav(-1);
              else nav('/');
            }}
          >
            <ChevronLeft size={26} />
          </IconButton>
        )}
        <div className={cx('min-w-0 flex-1', !back && 'pl-3')}>
          {title && <h1 className="truncate text-[22px] font-bold">{title}</h1>}
          {subtitle && <p className="truncate text-[13px] text-ink2">{subtitle}</p>}
        </div>
        {actions && <div className="flex items-center gap-1 pr-1">{actions}</div>}
      </div>
    </header>
  );
}

export function IconButton({ label, children, className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className={cx('inline-flex h-11 min-w-11 items-center justify-center rounded-full text-ink hover:bg-surface2 active:scale-95 disabled:opacity-40', className)} {...rest}>
      {children}
    </button>
  );
}

type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger';
export function Button({ variant = 'primary', className, children, block, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: BtnVariant; block?: boolean }) {
  const v = {
    primary: 'bg-primary text-white hover:brightness-110 shadow-sm',
    secondary: 'bg-surface2 text-ink hover:brightness-95 dark:hover:brightness-125',
    ghost: 'text-primary-text hover:bg-surface2',
    danger: 'bg-owe-bg text-owe border-2 border-owe/40',
  }[variant];
  return (
    <button
      type="button"
      className={cx('inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-[15px] font-semibold transition active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-40', v, block && 'w-full', className)}
      {...rest}
    >
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, label, full }: { value: T; options: { value: T; label: ReactNode }[]; onChange: (v: T) => void; label: string; full?: boolean }) {
  return (
    <div role="radiogroup" aria-label={label} className={cx('rounded-full bg-surface2 p-1', full ? 'flex flex-1' : 'inline-flex')}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cx(
            'min-h-9 rounded-full px-4 text-[14px] font-semibold transition',
            full && 'flex-1',
            value === o.value ? 'bg-surface text-ink shadow-sm ring-1 ring-line' : 'text-ink2',
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Modal (bottom sheet) ---------- */
export function Modal({ open, onClose, title, children, footer, full }: { open: boolean; onClose: () => void; title: ReactNode; children: ReactNode; footer?: ReactNode; full?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current();
    window.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open]);
  if (!open) return null;
  return (
    <div className="anim-fade fixed inset-0 z-50 flex items-end justify-center bg-black/45 sm:items-center" onClick={onClose}>
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal
        aria-label={typeof title === 'string' ? title : undefined}
        onClick={(e) => e.stopPropagation()}
        className={cx('anim-sheet pb-safe flex w-full max-w-xl flex-col bg-surface text-left text-ink outline-none sm:rounded-[20px]', full ? 'h-[100dvh] sm:h-[85vh]' : 'max-h-[88dvh] rounded-t-[24px]')}
      >
        <div className={cx('flex items-center gap-2 border-b border-line px-4 py-2', full && 'pt-safe')}>
          <h2 className="flex-1 text-[17px] font-semibold">{title}</h2>
          <IconButton label="Close" onClick={onClose}>
            <X size={22} />
          </IconButton>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
        {footer && <div className="border-t border-line p-3">{footer}</div>}
      </div>
    </div>
  );
}

export function Confirm({ open, title, body, confirmLabel, onConfirm, onClose, danger }: { open: boolean; title: string; body: ReactNode; confirmLabel: string; onConfirm: () => void; onClose: () => void; danger?: boolean }) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" block onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} block onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </div>
      }
    >
      <div className="text-[15px] text-ink2">{body}</div>
    </Modal>
  );
}

/* ---------- Bits ---------- */
/** icon tiles alternate warm mustard and sage, like the app icon */
const WARM = new Set(['food', 'drinks', 'groceries', 'accommodation', 'rent', 'shopping', 'clothing', 'gift', 'fuel', 'utilities', 'household', 'baby', 'pets']);

export function CategoryIcon({ category, size = 44, payment }: { category: string; size?: number; payment?: boolean }) {
  const c = getCategory(payment ? 'payment' : category);
  const Icon = c.icon;
  return (
    <span
      className={cx('inline-flex shrink-0 items-center justify-center rounded-[16px] text-ink', payment ? 'bg-sel text-primary-text' : WARM.has(c.id) ? 'bg-mustard-soft' : 'bg-sage')}
      style={{ width: size, height: size }}
      aria-hidden
    >
      <Icon size={size * 0.5} strokeWidth={2} />
    </span>
  );
}

export function EmptyState({ emoji, title, body, action }: { emoji: string; title: string; body?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-8 py-14 text-center">
      <div className="mb-3 text-[56px]" aria-hidden>
        {emoji}
      </div>
      <p className="text-[17px] font-semibold">{title}</p>
      {body && <p className="mt-1 text-ink2">{body}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function SkeletonList({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3 px-4 py-2" aria-busy aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3">
          <div className="skeleton h-11 w-11" />
          <div className="flex-1 space-y-2">
            <div className="skeleton h-4 w-2/3" />
            <div className="skeleton h-3 w-1/3" />
          </div>
          <div className="skeleton h-4 w-16" />
        </div>
      ))}
    </div>
  );
}

export function SectionTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-center justify-between px-5 pb-2 pt-5">
      <h2 className="font-sans text-[13px] font-bold tracking-wider text-ink2 uppercase">{children}</h2>
      {action}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[13px] font-semibold text-ink2">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[13px] text-ink2">{hint}</span>}
    </label>
  );
}

export const inputCls = 'w-full rounded-2xl border border-line bg-surface px-4 py-3 text-[16px] outline-none focus:border-primary focus:ring-2 focus:ring-primary/30';

export function Toggle({ checked, onChange, label, description }: { checked: boolean; onChange: (v: boolean) => void; label: string; description?: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} onClick={() => onChange(!checked)} className="flex w-full items-center gap-3 py-2 text-left">
      <span className="flex-1">
        <span className="block font-semibold">{label}</span>
        {description && <span className="block text-[13px] text-ink2">{description}</span>}
      </span>
      <span className={cx('relative inline-flex h-8 w-14 shrink-0 items-center rounded-full transition', checked ? 'bg-primary' : 'bg-line')}>
        <span className={cx('absolute h-6 w-6 rounded-full bg-white shadow transition-all', checked ? 'left-7' : 'left-1')} />
        <span className="sr-only">{checked ? 'On' : 'Off'}</span>
      </span>
      <span className="w-7 text-[12px] font-bold text-ink2" aria-hidden>
        {checked ? 'ON' : 'OFF'}
      </span>
    </button>
  );
}
