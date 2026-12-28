const CACHE_PREFIX = 'antojitos-shell-';
const CACHE_NAME = CACHE_PREFIX + 'v6-retro';

const APP_SHELL = [
  '/retroactive/',
  '/retroactive/retroactive.css?v=1',
  '/retroactive/retroactive.js?v=1',
  '/brand/theme.css?v=1.1',
  '/brand/simbolo.svg',
  '/brand/logo_transparente.svg',
  '/brand/lato-400.woff2',
  '/brand/lato-700.woff2',
  '/brand/lato-900.woff2',
  '/brand/noto.woff2',
  '/',
  '/index.html',
  '/admin/index.html',
  '/admin/admin.css',
  '/admin/proteccion-negocio.css?v=1',
  '/admin/historial-pedidos.css?v=1',
  '/admin/cambios-cocina.css?v=1',
  '/admin/cocina-admin.css?v=1',
  '/admin/cocina-estados.css?v=insignia-fija-v2',
  '/brand/welcome.css?v=panel-1',
  '/admin/dashboard.css?v=panel-1',
  '/admin/dashboard.js?v=panel-1',
  '/admin/admin.js?v=retro-1',
  '/admin/catalog-admin.js?v=imagenes-v3',
  '/admin/meseros-admin.js?v=personal-v1',
  '/admin/proteccion-negocio.js?v=1',
  '/admin/historial-pedidos.js?v=1',
  '/admin/cambios-cocina.js?v=estado-entregado-v3',
  '/admin/cocina-admin.js?v=1',
  '/admin/cocina-estados.js?v=insignia-fija-v2',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/pwa.js?v=shell-v3'
];

self.addEventListener('install', event => {
  // Si falla la descarga, conservar el worker anterior y su caché completa.
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await cache.addAll(APP_SHELL.map(path => new Request(path, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

async function networkFirst(request, url) {
  let response;
  try {
    response = await fetch(request, { cache: 'no-cache' });
  } catch {
    // Sin red, intentar la misma versión solicitada.
  }

  if (response && response.status < 500) {
    if (response.ok && response.type === 'basic' && !response.redirected &&
        !response.headers.get('Cache-Control')?.includes('no-store')) {
      try {
        const cache = await caches.open(CACHE_NAME);
        await cache.put(request, response.clone());
      } catch {
        // Una cuota agotada no debe impedir usar la respuesta del servidor.
      }
    }
    return response;
  }

  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request);
  if (cached) return cached;
  if (request.mode === 'navigate') {
    const fallback = url.pathname.startsWith('/admin/') ? '/admin/index.html' : '/index.html';
    const page = await cache.match(fallback);
    if (page) return page;
  }
  return response || Response.error();
}

self.addEventListener('fetch', event => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin ||
      url.pathname.startsWith('/api/')) return;

  event.respondWith(networkFirst(request, url));
});

// NEW_ORDER_ALERTS_NOTIFICATION_CLICK_V1
self.addEventListener(
  'notificationclick',
  event => {
    event.notification.close();

    const targetUrl =
      event.notification?.data?.url ||
      '/admin/index.html';

    event.waitUntil(
      (async () => {
        const windows =
          await self.clients.matchAll({
            type: 'window',
            includeUncontrolled: true
          });

        for (const client of windows) {
          if (
            typeof client.navigate ===
            'function'
          ) {
            await client
              .navigate(targetUrl)
              .catch(() => {});
          }

          if (
            typeof client.focus ===
            'function'
          ) {
            return client.focus();
          }
        }

        if (
          self.clients.openWindow
        ) {
          return self.clients.openWindow(
            targetUrl
          );
        }

        return undefined;
      })()
    );
  }
);
