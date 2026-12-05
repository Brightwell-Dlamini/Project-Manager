import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

/**
 * Clear legacy autoUpdate service workers once, then register a prompt-based SW
 * that never forces location.reload() on tab focus or update.
 */
async function setupServiceWorker() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;

  const CLEAR_KEY = 'sm3-sw-cleared-v5';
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

  registerSW({
    immediate: false,
    onNeedRefresh() {
      // No forced reload. User can refresh manually when ready.
    },
    onOfflineReady() {
      // no-op — OfflineBanner handles messaging
    },
  });
}

void setupServiceWorker();

createRoot(document.getElementById('root')!).render(<App />);
