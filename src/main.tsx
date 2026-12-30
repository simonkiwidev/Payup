import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import '@fontsource-variable/dm-sans';
import '@fontsource-variable/fraunces';
import './index.css';
import { registerSW } from 'virtual:pwa-register';

// Check for a new version whenever the app is opened or brought back to the front, and every
// half hour while it stays open. Phones keep Home Screen apps running in the background for
// days, so without this an installed copy can miss updates; with autoUpdate the new version
// then loads by itself.
// Saving the app for offline use downloads everything again, so wait until the first screen
// is up rather than competing with it (this matters most for someone opening a shared link).
const startServiceWorker = () => registerSW({
  immediate: true,
  onRegisteredSW(_url, reg) {
    if (!reg) return;
    const check = () => {
      if (navigator.onLine) reg.update().catch(() => {});
    };
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') check();
    });
    window.addEventListener('focus', check);
    setInterval(check, 30 * 60 * 1000);
  },
});
window.addEventListener('load', () => setTimeout(startServiceWorker, 6000));
// after an update, an open page may ask for a screen file that no longer exists: reload once
window.addEventListener('vite:preloadError', () => {
  if (!navigator.onLine) return;
  if (Date.now() - Number(sessionStorage.getItem('payup.reloadedAt') ?? 0) < 10000) return;
  sessionStorage.setItem('payup.reloadedAt', String(Date.now()));
  window.location.reload();
});

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
