import { CloudOff } from 'lucide-react';
import { useEffect, useState } from 'react';

export function useOnline() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  return online;
}

export function OfflineBanner() {
  const online = useOnline();
  if (online) return null;
  return (
    <div role="status" className="pt-safe sticky top-0 z-40 bg-slate-800 text-white dark:bg-slate-200 dark:text-slate-900">
      <div className="mx-auto flex max-w-xl items-center justify-center gap-2 px-4 py-1.5 text-[13px] font-semibold">
        <CloudOff size={16} aria-hidden />
        Offline – changes will sync
      </div>
    </div>
  );
}
