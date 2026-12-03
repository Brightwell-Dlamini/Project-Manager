import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

async function setupServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  // One-time cleanup: older builds used registerType autoUpdate which reloaded
  // the page when returning to a background tab after a new deploy.
  // Bump the key whenever users still report a full refresh on tab focus.
  const CLEAR_KEY = 'sm3-sw-cleared-v4';
  if (!window.localStorage.getItem(CLEAR_KEY)) {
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
    window.localStorage.setItem(CLEAR_KEY, '1');
  }

  // Register without forcing a page reload when a new version is available.
  registerSW({
    immediate: false,
    onNeedRefresh() {
      // Intentionally empty — no location.reload() on tab focus / SW update.
    },
    onOfflineReady() {
      // no-op
    },
  });
}

void setupServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
