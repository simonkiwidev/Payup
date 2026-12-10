import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { CheckCircle2, AlertTriangle } from 'lucide-react';

interface ToastItem {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  kind: 'ok' | 'error';
}

const Ctx = createContext<(text: string, action?: { label: string; run: () => void }, kind?: 'ok' | 'error') => void>(() => undefined);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const n = useRef(0);
  const show = useCallback((text: string, action?: { label: string; run: () => void }, kind: 'ok' | 'error' = 'ok') => {
    const id = ++n.current;
    setItems((s) => [...s.slice(-2), { id, text, action, kind }]);
    setTimeout(() => setItems((s) => s.filter((t) => t.id !== id)), action ? 6000 : 3200);
  }, []);
  useEffect(() => {
    const onErr = (e: Event) => show((e as CustomEvent<string>).detail, undefined, 'error');
    window.addEventListener('payup-error', onErr);
    return () => window.removeEventListener('payup-error', onErr);
  }, [show]);
  return (
    <Ctx.Provider value={show}>
      {children}
      <div className="bottom-safe pointer-events-none fixed inset-x-0 z-[60] flex flex-col items-center gap-2 px-4" aria-live="polite">
        {items.map((t) => (
          <div key={t.id} className="anim-toast pointer-events-auto flex w-full max-w-md items-center gap-3 rounded-2xl bg-slate-900 px-4 py-3 text-white shadow-lg dark:bg-slate-100 dark:text-slate-900">
            {t.kind === 'error' ? <AlertTriangle size={18} aria-hidden /> : <CheckCircle2 size={18} aria-hidden />}
            <span className="flex-1 text-[15px] font-medium">{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="min-h-11 rounded-full px-3 font-bold text-blue-300 underline underline-offset-2 dark:text-blue-700"
                onClick={() => {
                  t.action!.run();
                  setItems((s) => s.filter((x) => x.id !== t.id));
                }}
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
    </Ctx.Provider>
  );
}

export function useToast() {
  return useContext(Ctx);
}
