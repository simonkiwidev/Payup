import { Loader2, Trash2 } from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';

/** Swipe left to reveal / trigger delete. Keyboard and screen-reader users get the delete in the detail view. */
export function SwipeRow({ children, onDelete, disabled, className = '' }: { children: ReactNode; onDelete: () => void; disabled?: boolean; className?: string }) {
  const [dx, setDx] = useState(0);
  const start = useRef<{ x: number; y: number; locked: 'h' | 'v' | null } | null>(null);
  const moved = useRef(false);
  const W = 96;

  return (
    <div className={`relative overflow-hidden ${className}`}>
      {dx < 0 && (
        <button
          type="button"
          onClick={onDelete}
          className="absolute inset-y-0 right-0 flex items-center gap-1 bg-owe px-5 font-bold text-white dark:text-slate-900"
          style={{ width: Math.max(W, -dx) }}
          aria-label="Delete"
        >
          <Trash2 size={18} aria-hidden /> Delete
        </button>
      )}
      <div
        // pan-y: the page still scrolls up and down, but sideways movement is ours
        style={{ transform: `translateX(${dx}px)`, transition: start.current ? 'none' : 'transform 0.2s', touchAction: disabled ? undefined : 'pan-y' }}
        className="relative bg-surface"
        onPointerDown={(e) => {
          if (disabled || e.pointerType === 'mouse') return;
          start.current = { x: e.clientX - dx, y: e.clientY, locked: null };
          moved.current = false;
        }}
        onPointerMove={(e) => {
          const s = start.current;
          if (!s) return;
          const ddx = e.clientX - s.x;
          const ddy = e.clientY - s.y;
          if (!s.locked) {
            if (Math.abs(ddx) > 8 && Math.abs(ddx) > Math.abs(ddy)) s.locked = 'h';
            else if (Math.abs(ddy) > 8) s.locked = 'v';
          }
          if (s.locked === 'h') {
            moved.current = true;
            setDx(Math.min(0, Math.max(-260, ddx)));
          }
        }}
        onPointerUp={() => {
          if (!start.current) return;
          start.current = null;
          if (dx < -200) {
            setDx(0);
            onDelete();
          } else setDx(dx < -W / 2 ? -W : 0);
        }}
        onPointerCancel={() => {
          start.current = null;
          setDx(0);
        }}
        onClickCapture={(e) => {
          if (moved.current || dx !== 0) {
            e.preventDefault();
            e.stopPropagation();
            moved.current = false;
            if (dx !== 0) setDx(0);
          }
        }}
      >
        {children}
      </div>
    </div>
  );
}

/** Pull down at the top of the page to refresh. */
export function PullToRefresh({ onRefresh, children }: { onRefresh: () => Promise<unknown>; children: ReactNode }) {
  const [pull, setPull] = useState(0);
  const [busy, setBusy] = useState(false);
  const startY = useRef<number | null>(null);
  const TH = 70;
  return (
    <div
      onTouchStart={(e) => {
        if (window.scrollY <= 0 && !busy) startY.current = e.touches[0].clientY;
      }}
      onTouchMove={(e) => {
        if (startY.current === null) return;
        const d = e.touches[0].clientY - startY.current;
        setPull(d > 0 ? Math.min(110, d * 0.5) : 0);
      }}
      onTouchEnd={async () => {
        startY.current = null;
        if (pull >= TH) {
          setBusy(true);
          setPull(TH);
          try {
            await Promise.all([onRefresh(), new Promise((r) => setTimeout(r, 500))]);
          } finally {
            setBusy(false);
            setPull(0);
          }
        } else setPull(0);
      }}
    >
      <div className="flex items-end justify-center overflow-hidden text-ink2 transition-[height]" style={{ height: pull }} aria-hidden={!busy}>
        <span className="mb-3 flex items-center gap-2 text-[13px] font-semibold">
          <Loader2 size={18} className={busy ? 'animate-spin' : ''} style={{ transform: busy ? undefined : `rotate(${pull * 3}deg)` }} />
          {busy ? 'Refreshing…' : pull >= TH ? 'Release to refresh' : 'Pull to refresh'}
        </span>
      </div>
      {children}
    </div>
  );
}
