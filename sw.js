/* CONTROLE O FIADO — V1.11.5
   Navegação cache-first: a interface abre imediatamente com a cópia local.
   A rede atualiza o cache em segundo plano, sem deixar a tela presa em branco.
*/
const CACHE_PREFIX = 'controle-o-fiado-';
const CACHE_NAME = `${CACHE_PREFIX}v1-11-5`;
const APP_SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];

async function fetchWithTimeout(request, ms = 4500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    return await fetch(request, { cache: 'no-store', signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    await Promise.all(APP_SHELL.map(async path => {
      try {
        const response = await fetchWithTimeout(path, 3500);
        if (response && response.ok && response.type === 'basic') await cache.put(path, response);
      } catch (_) { /* instalação continua; recursos serão buscados depois */ }
    }));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  const navigation = request.mode === 'navigate' || url.pathname.endsWith('/index.html') || url.pathname.endsWith('/');
  if (navigation) {
    const refresh = (async () => {
      const cache = await caches.open(CACHE_NAME);
      const response = await fetchWithTimeout(request, 5000);
      if (response && response.ok && response.type === 'basic') await cache.put('./index.html', response.clone());
      return response;
    })().catch(() => null);
    // Registra a atualização em segundo plano imediatamente, sem bloquear a resposta.
    event.waitUntil(refresh.then(() => undefined));
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request) || await cache.match('./index.html') || await cache.match('./');
      if (cached) return cached;
      const fresh = await refresh;
      return fresh || new Response('Não foi possível carregar o aplicativo. Verifique a conexão e tente novamente.', {
        status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8' }
      });
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cached = await cache.match(request);
    if (cached) return cached;
    try {
      const response = await fetchWithTimeout(request, 5000);
      if (response && response.ok && response.type === 'basic') event.waitUntil(cache.put(request, response.clone()));
      return response;
    } catch (_) {
      return new Response('', { status: 504, statusText: 'Gateway Timeout' });
    }
  })());
});

self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
