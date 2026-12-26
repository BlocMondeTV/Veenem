// sw.js - Service Worker officiel UNIQUE pour VEENEM — BlocMonde TV 26 (PWA, Synchro Auto & Web Push)
const SW_APP_VERSION = '__VEENEM_VERSION__';
const SW_BUILD_ID = '__VEENEM_BUILD_ID__';
const RAW_CACHE_TAG = '__VEENEM_CACHE_TAG__';
const EFFECTIVE_CACHE_TAG =
  RAW_CACHE_TAG.startsWith('__') ? '2.7.0-veenem-dev' : RAW_CACHE_TAG;
const CACHE_NAME = `veenem-shell-${EFFECTIVE_CACHE_TAG}`;

const LEGACY_CACHE_PREFIXES = [
  'veenem-cache-',
  'veenem-shell-',
  'veenem-static-assets-cache',
  'bmt-cache-',
  'bmt26-cache',
  'bmt26-offline-api-cache',
  'bloc-mind-fast-',
  'medo-cache-',
  'workbox-',
];

const STATIC_IMMUTABLE_ASSETS = [
  '/logo-bmt26.png',
  '/icon.svg',
  '/pwa-192x192.png',
  '/pwa-512x512.png',
  '/icons/veenem-192.png',
  '/icons/veenem-512.png',
  '/icons/veenem-512-maskable.png',
  '/favicon.ico',
  '/apple-touch-icon.png',
];

function isObsoleteCacheKey(key) {
  if (key === CACHE_NAME) return false;
  return LEGACY_CACHE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

async function purgeAppShellCachesOnly() {
  const keys = await caches.keys();
  const deleted = [];
  await Promise.all(
    keys.map(async (key) => {
      // Ne supprime que les caches d'enveloppe/assets obsolètes (jamais localStorage, IndexedDB, Auth ou données utilisateur)
      if (isObsoleteCacheKey(key) || key === CACHE_NAME) {
        await caches.delete(key);
        deleted.push(key);
      }
    })
  );
  return deleted;
}

function isNetworkOnlyPath(pathname) {
  return (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/socket.io') ||
    pathname.startsWith('/ws') ||
    pathname === '/version.json' ||
    pathname === '/sw.js' ||
    pathname === '/registerSW.js'
  );
}

function isAlwaysFreshShellPath(pathname, request) {
  return (
    request.mode === 'navigate' ||
    pathname === '/' ||
    pathname.endsWith('.html') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/manifest.json'
  );
}

function isVersionedBundlePath(pathname) {
  return (
    pathname.startsWith('/assets/') &&
    /\.(js|mjs|css)$/i.test(pathname)
  );
}

// Messages de contrôle depuis l'application VEENEM
self.addEventListener('message', (event) => {
  if (!event.data) return;

  if (event.data.type === 'SKIP_WAITING' || event.data === 'skipWaiting') {
    self.skipWaiting();
    return;
  }

  if (event.data.type === 'GET_VERSION') {
    const payload = {
      type: 'VEENEM_SW_VERSION',
      version: SW_APP_VERSION.startsWith('__') ? '2.7.0-veenem' : SW_APP_VERSION,
      buildId: SW_BUILD_ID.startsWith('__') ? 'dev' : SW_BUILD_ID,
      cacheName: CACHE_NAME,
    };
    if (event.ports && event.ports[0]) {
      event.ports[0].postMessage(payload);
    } else if (event.source && typeof event.source.postMessage === 'function') {
      event.source.postMessage(payload);
    }
    return;
  }

  if (event.data.type === 'PURGE_APP_SHELL_CACHE') {
    event.waitUntil(
      purgeAppShellCachesOnly()
        .then(() => caches.open(CACHE_NAME))
        .then((cache) =>
          Promise.allSettled(
            STATIC_IMMUTABLE_ASSETS.map((url) => cache.add(new Request(url, { cache: 'reload' })))
          )
        )
        .then(() => self.skipWaiting())
        .then(() => (self.clients && self.clients.claim ? self.clients.claim() : undefined))
    );
  }
});

// Installation : pré-cache minimal des icônes stables et activation immédiate sans conflit
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        STATIC_IMMUTABLE_ASSETS.map((url) => cache.add(url).catch(() => {}))
      )
    )
  );
  self.skipWaiting();
});

// Activation : nettoyage propre de TOUS les anciens caches (y compris Workbox et veenem-cache-v1/v2/v3)
// sans jamais toucher à localStorage, IndexedDB, Firebase Auth ni aux données utilisateur.
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (isObsoleteCacheKey(key)) {
              return caches.delete(key);
            }
            return Promise.resolve(false);
          })
        )
      )
      .then(() => {
        if (self.clients && self.clients.claim) {
          return self.clients.claim();
        }
        return undefined;
      })
      .then(() =>
        self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
          clients.forEach((client) => {
            client.postMessage({
              type: 'VEENEM_SW_ACTIVATED',
              version: SW_APP_VERSION.startsWith('__') ? '2.7.0-veenem' : SW_APP_VERSION,
              buildId: SW_BUILD_ID.startsWith('__') ? 'dev' : SW_BUILD_ID,
              cacheName: CACHE_NAME,
            });
          });
        })
      )
  );
});

// Interception fetch : fraîcheur prioritaire sur le shell HTML et les bundles JS/CSS, zéro cache sur API/version.json/sw.js
self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (!request.url.startsWith('http')) return;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  // Ne JAMAIS intercepter les requêtes cross-origin (Firebase, Firestore, polices CDN, flux radio/vidéo, cartes SIG)
  if (url.origin !== self.location.origin) return;

  // Ne JAMAIS intercepter ni cacher les API, WebSockets, version.json, sw.js
  if (isNetworkOnlyPath(url.pathname)) return;

  // 1. Pages HTML / navigation / manifestes : NetworkFirst strict avec cache: 'no-store'
  if (isAlwaysFreshShellPath(url.pathname, request)) {
    event.respondWith(
      fetch(new Request(request, { cache: 'no-store' }))
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, clone).catch(() => {});
            });
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then((cached) => {
            if (cached) return cached;
            if (request.mode === 'navigate') {
              return caches.match('/index.html').then(
                (fallback) =>
                  fallback ||
                  new Response(
                    '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>VEENEM — Hors ligne</title></head><body style="background:#0c0a09;color:#f5f5f4;font-family:system-ui,sans-serif;padding:2rem;text-align:center;"><h1>VEENEM — BlocMonde TV 26</h1><p>Connexion momentanément indisponible. Réessayez dès le retour du réseau.</p></body></html>',
                    { status: 503, headers: { 'Content-Type': 'text/html; charset=utf-8' } }
                  )
              );
            }
            return new Response('', { status: 503, statusText: 'Offline' });
          })
        )
    );
    return;
  }

  // 2. Bundles JS/CSS : NetworkFirst pour empêcher tout blocage sur un ancien fichier en cache
  if (isVersionedBundlePath(url.pathname)) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.status === 200 && response.type === 'basic') {
            const clone = response.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(request, clone).catch(() => {});
            });
          }
          return response;
        })
        .catch(() =>
          caches.match(request).then(
            (cached) => cached || new Response('', { status: 503, statusText: 'Offline' })
          )
        )
    );
    return;
  }

  // 3. Icônes et ressources statiques stables : CacheFirst avec mise à jour si absent
  if (STATIC_IMMUTABLE_ASSETS.includes(url.pathname)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request)
          .then((response) => {
            if (response && response.status === 200 && response.type === 'basic') {
              const clone = response.clone();
              caches.open(CACHE_NAME).then((cache) => {
                cache.put(request, clone).catch(() => {});
              });
            }
            return response;
          })
          .catch(() => new Response('', { status: 503, statusText: 'Offline' }));
      })
    );
    return;
  }

  // 4. Autres GET same-origin : NetworkFirst simple
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, clone).catch(() => {});
          });
        }
        return response;
      })
      .catch(() =>
        caches.match(request).then(
          (cached) => cached || new Response('', { status: 503, statusText: 'Offline' })
        )
      )
  );
});

// Réception des alertes Web Push (BlocMonde TV 26 / VEENEM)
self.addEventListener('push', (event) => {
  let data = {
    title: '🔴 ALERTE VEENEM — BlocMonde TV 26',
    body: 'Une nouvelle dépêche prioritaire est disponible sur BlocMonde TV 26.',
    level: 'URGENT',
    alert_id: 'alert-' + Date.now(),
    url: '/?tab=alerts',
    source: 'Rédaction Centrale BlocMonde TV 26',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch (e) {
      data.body = event.data.text() || data.body;
    }
  }

  const isUrgent = data.level === 'URGENT' || data.level === 'DERNIERE_MINUTE';

  const options = {
    body: `${data.body}\nSource : ${data.source || 'BlocMonde TV 26'} [${data.timestamp || 'Direct'}]`,
    icon: '/pwa-192x192.png',
    badge: '/logo-bmt26.png',
    tag: data.alert_id || 'veenem-alert',
    renotify: true,
    requireInteraction: isUrgent,
    vibrate: isUrgent ? [300, 100, 300, 100, 400] : [200, 100, 200],
    data: {
      alert_id: data.alert_id,
      url: data.url || '/?tab=alerts',
      level: data.level,
      timestamp: data.timestamp,
    },
    actions: [
      { action: 'open', title: "Ouvrir l'alerte" },
      { action: 'stop', title: "Arrêter l'alarme" },
    ],
  };

  event.waitUntil(self.registration.showNotification(data.title, options));
});

// Clic sur une notification Web Push
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  const action = event.action;
  const alertData = event.notification.data || {};
  const targetUrl = alertData.url || '/?tab=alerts';

  if (alertData.alert_id) {
    fetch(`/api/user/alerts/${encodeURIComponent(alertData.alert_id)}/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: action || 'click' }),
    }).catch(() => {});
  }

  if (action === 'stop') {
    return;
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if ('focus' in client) {
          client.postMessage({
            type: 'OPEN_ALERT',
            alert_id: alertData.alert_id,
            url: targetUrl,
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
