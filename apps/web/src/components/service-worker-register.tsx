'use client';
import { useEffect } from 'react';

/**
 * Registers the service worker (PWA installability + offline shell).
 * Production only in practice: Next dev-mode SWs are discouraged; we register
 * whenever the browser supports it and we're not in a Next dev session.
 */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    if (window.location.hostname === 'localhost' && window.location.search.includes('dev-sw=0')) return;
    const register = () => {
      navigator.serviceWorker
        .register('/sw.js', { scope: '/' })
        .then((reg) => {
          // Check for updates on focus — clinical users get fresh shells promptly.
          reg.update?.();
        })
        .catch(() => undefined);
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
    return () => window.removeEventListener('load', register);
  }, []);
  return null;
}
