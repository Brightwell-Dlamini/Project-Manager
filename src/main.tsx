import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

/**
 * Permanently clear any service workers left from older autoUpdate builds.
 * Do NOT re-register a service worker until auto-reload on tab focus is fully
 * verified gone in production. PWA install still works via manifest; only the
 * controlling SW (which was forcing reloads) is removed.
 */
async function clearServiceWorkers() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
    if ('caches' in window) {
      const keys = await caches.keys();
      await Promise.all(keys.map((k) => caches.delete(k)));
    }
  } catch {
    // ignore cleanup failures
  }
}

void clearServiceWorkers();

createRoot(document.getElementById('root')!).render(<App />);
