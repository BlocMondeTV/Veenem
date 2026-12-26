// pwaUpdate.ts — Enregistrement unique du Service Worker officiel VEENEM (/sw.js)
// Compatible Android, Chrome, iOS et PWA installée, sans écraser les notifications Web Push.

export const PWA_UPDATE_EVENT = 'veenem-pwa-need-refresh';
export const PWA_ACTIVATED_EVENT = 'veenem-pwa-activated';
const SW_CHECK_INTERVAL_MS = 5 * 60 * 1000;
const CHUNK_RELOAD_GUARD_KEY = 'veenem_chunk_reload_done';

let activeRegistration: ServiceWorkerRegistration | null = null;
let initialized = false;

function dispatchPwaRefresh(registration: ServiceWorkerRegistration) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(
    new CustomEvent(PWA_UPDATE_EVENT, {
      detail: { registration },
    })
  );
}

export async function checkServiceWorkerUpdateNow(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const reg =
      activeRegistration || (await navigator.serviceWorker.getRegistration('/'));
    if (!reg) return false;
    activeRegistration = reg;
    await reg.update();
    if (reg.waiting) {
      dispatchPwaRefresh(reg);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function activateWaitingServiceWorker(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const reg =
      activeRegistration || (await navigator.serviceWorker.getRegistration('/'));
    if (!reg) return false;
    if (reg.waiting) {
      reg.waiting.postMessage({ type: 'SKIP_WAITING' });
      return true;
    }
    await reg.update();
    const freshReg = await navigator.serviceWorker.getRegistration('/');
    if (freshReg?.waiting) {
      freshReg.waiting.postMessage({ type: 'SKIP_WAITING' });
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export const updateSW = async (reloadPage = false) => {
  await activateWaitingServiceWorker();
  if (reloadPage && typeof window !== 'undefined') {
    window.location.reload();
  }
};

function installChunkLoadErrorRecovery() {
  if (typeof window === 'undefined') return;

  const tryRecover = (reason?: string) => {
    try {
      const msg = String(reason || '');
      const isChunkError =
        /Failed to fetch dynamically imported module|Loading chunk|ChunkLoadError|Importing a module script failed/i.test(
          msg
        );
      if (!isChunkError) return;
      if (sessionStorage.getItem(CHUNK_RELOAD_GUARD_KEY) === '1') return;
      sessionStorage.setItem(CHUNK_RELOAD_GUARD_KEY, '1');

      const cleanup =
        'caches' in window
          ? caches
              .keys()
              .then((keys) =>
                Promise.all(
                  keys
                    .filter((k) =>
                      /^(veenem-|bmt|workbox-|bloc-mind-fast-|medo-)/i.test(k)
                    )
                    .map((k) => caches.delete(k))
                )
              )
              .catch(() => {})
          : Promise.resolve();

      cleanup.finally(() => {
        window.location.reload();
      });
    } catch {}
  };

  window.addEventListener('error', (event) => {
    tryRecover(event?.message);
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event?.reason;
    tryRecover(typeof reason === 'string' ? reason : reason?.message);
  });
}

function initVeenemServiceWorker() {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  installChunkLoadErrorRecovery();

  if (!('serviceWorker' in navigator)) return;

  const register = async () => {
    try {
      const registration = await navigator.serviceWorker.register('/sw.js', {
        scope: '/',
        updateViaCache: 'none',
      });
      activeRegistration = registration;

      // Si une nouvelle version du SW attend déjà, notifier immédiatement l'interface
      if (registration.waiting) {
        dispatchPwaRefresh(registration);
      }

      registration.addEventListener('updatefound', () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (
            installing.state === 'installed' &&
            navigator.serviceWorker.controller
          ) {
            dispatchPwaRefresh(registration);
          }
        });
      });

      // Vérification proactive à chaque retour au premier plan (Android, Chrome, PWA)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          void checkServiceWorkerUpdateNow();
        }
      });
      window.addEventListener('focus', () => {
        void checkServiceWorkerUpdateNow();
      });
      window.addEventListener('online', () => {
        void checkServiceWorkerUpdateNow();
      });

      // Vérification périodique silencieuse
      window.setInterval(() => {
        if (document.visibilityState === 'visible') {
          void checkServiceWorkerUpdateNow();
        }
      }, SW_CHECK_INTERVAL_MS);

      // Écoute des confirmations d'activation envoyées par /sw.js
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'VEENEM_SW_ACTIVATED') {
          window.dispatchEvent(
            new CustomEvent(PWA_ACTIVATED_EVENT, { detail: event.data })
          );
        }
      });

      // Déclencher une vérification immédiate (non bloquante) après le chargement
      void registration.update().catch(() => {});
    } catch (err) {
      console.warn('[Veenem PWA] Enregistrement Service Worker différé:', err);
    }
  };

  if (document.readyState === 'complete') {
    void register();
  } else {
    window.addEventListener('load', () => void register(), { once: true });
  }
}

initVeenemServiceWorker();
