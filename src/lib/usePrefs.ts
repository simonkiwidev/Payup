import { useEffect, useState } from 'react';
import { prefs } from './prefs';

function read() {
  return {
    name: prefs.getName(),
    theme: prefs.getTheme(),
    defaultCurrency: prefs.getDefaultCurrency(),
    activitySeen: prefs.getActivitySeen(),
    meFilter: prefs.getMeFilter(),
  };
}

/** Reactive view of device preferences. */
export function usePrefs() {
  const [p, setP] = useState(read);
  useEffect(() => {
    const on = () => setP(read());
    window.addEventListener('payup-prefs', on);
    window.addEventListener('storage', on);
    return () => {
      window.removeEventListener('payup-prefs', on);
      window.removeEventListener('storage', on);
    };
  }, []);
  return p;
}
