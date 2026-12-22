// Service worker de Cocotte, généré à chaque construction (vite.config.ts) : VERSION et PRECACHE sont
// remplacés par l'empreinte de la version et la liste de ses fichiers.
//
// - Le jeu entier (code, styles, polices, icônes) est gardé en cache à la première visite : on peut
//   ensuite jouer sans connexion. La partie, elle, est enregistrée dans le navigateur (localStorage).
// - La page est toujours demandée au réseau d'abord : une nouvelle version déployée arrive dès qu'on a
//   du réseau, et le cache ne sert que hors connexion (ou si le réseau est trop lent).
// - Les images et la vidéo de l'accueil (/accueil/) ne passent pas par le cache : le jeu n'en a pas besoin.
// - Rien ne sort du site : les appels au serveur en ligne (classement, visites) ne passent jamais par le cache.
// - À chaque nouvelle version, les caches des anciennes sont supprimés.
const VERSION = '__VERSION__';
const CACHE = `cocotte-${VERSION}`;
const PRECACHE = __PRECACHE__;
const PAGE = 'index.html';
/** Au-delà, on sert la page du cache plutôt que de faire attendre le joueur. */
const NETWORK_TIMEOUT = 3500;

/** Réponse bonne à garder : réussie, et jamais une page HTML à la place d'un script ou d'une image (fichier manquant). */
function sane(url, res) {
  if (!res || !res.ok) return false;
  const path = new URL(url, self.location.href).pathname;
  const type = res.headers.get('content-type') || '';
  return path === '/' || path.endsWith('.html') || !type.includes('text/html');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        PRECACHE.map(async (url) => {
          const res = await fetch(new Request(url, { cache: 'reload' }));
          // un fichier qui manque fait échouer l'installation : elle sera retentée à la prochaine visite
          if (!sane(url, res)) throw new Error(`précache impossible : ${url}`);
          await cache.put(url, res);
        }),
      );
    })(),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith('cocotte-') && key !== CACHE) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  // serveur en ligne, polices ou services d'ailleurs : le navigateur s'en charge, sans cache
  if (url.origin !== self.location.origin) return;
  // images et vidéo de l'accueil : le navigateur s'en charge (la vidéo se lit par morceaux)
  if (url.pathname.startsWith('/accueil/')) return;
  if (req.mode === 'navigate') {
    // seule la page du jeu (l'accueil) passe par le cache ; les autres pages et fichiers ouverts
    // directement (guide, pages légales, ads.txt, robots.txt…) : le navigateur s'en charge, sans
    // jamais remplacer la page du jeu gardée pour le hors-ligne
    if (url.pathname !== '/' && url.pathname !== '/index.html') return;
    event.respondWith(page(req));
    return;
  }
  event.respondWith(file(req));
});

/** La page : le réseau d'abord (nouvelle version), le cache si l'on est hors ligne ou si le réseau traîne. */
async function page(req) {
  const cache = await caches.open(CACHE);
  const network = fetch(req).then((res) => {
    if (res.ok && res.type === 'basic') void cache.put(PAGE, res.clone());
    return res;
  });
  const cached = cache.match(PAGE);
  try {
    return await Promise.race([
      network,
      new Promise((resolve, reject) =>
        setTimeout(() => cached.then((r) => (r ? resolve(r) : reject(new Error('lent')))), NETWORK_TIMEOUT),
      ),
    ]);
  } catch {
    const r = (await cached) ?? (await caches.match(PAGE));
    if (r) return r;
    return network;
  }
}

/** Code, styles, polices, images : leurs noms changent avec leur contenu, le cache suffit. */
async function file(req) {
  const cache = await caches.open(CACHE);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) return hit;
  const res = await fetch(req);
  if (res.type === 'basic' && sane(req.url, res)) void cache.put(req, res.clone());
  return res;
}
