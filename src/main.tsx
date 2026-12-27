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
registerSW({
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

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <App />
    </BrowserRouter>
  </StrictMode>,
);
