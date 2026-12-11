// Cache do app para abrir offline. Mude a versão a cada atualização dos arquivos.
const CACHE = 'financas-v13';
const ARQS = ['./', 'index.html', 'css/style.css', 'js/app.js', 'js/core.js', 'js/nuvem.js', 'js/config.js', 'js/importar.js', 'js/seed.js', 'icon.svg', 'manifest.webmanifest'];

self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(ARQS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(
  caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
// Rede primeiro (pega versão nova), cache se estiver offline.
// Só arquivos do próprio app: dados (/api do PC e a nuvem do Supabase) nunca vão para o cache.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.includes('/api/')) return;
  e.respondWith(fetch(e.request, { cache: 'no-cache' }).then(r => {
    const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); return r;
  }).catch(() => caches.match(e.request)));
});
