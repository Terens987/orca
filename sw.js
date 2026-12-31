// ORCA — cache de l'appli pour fonctionner hors ligne (réseau d'abord, cache si pas de réseau)
const CACHE = 'orca-v154';
const SHELL = ['./', 'index.html', 'sync.js', 'engine.js', 'lic.js', 'app.js', 'xport.js', 'pvxl.js', 'volsprog.js', 'ext.js', 'iles.js', 'design.css', 'lib/pdf.min.mjs', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return; // la base Supabase n'est jamais mise en cache
  // fichier d'une version précise (?v=…) : on attend le réseau, sans délai, pour ne jamais mélanger deux versions
  const net = u.searchParams.has('v') ? fetch(e.request, { cache: 'no-cache' }) : Promise.race([fetch(e.request, { cache: 'no-cache' }), new Promise((_, rej) => setTimeout(() => rej(new Error('lent')), 4000))]);
  e.respondWith(net.then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || caches.match('index.html'))));
});
