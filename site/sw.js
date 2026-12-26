// Keeps the site, lessons and dictionary available without internet.
// Cache names are prefixed because other sites on the same github.io address share the storage.
const SITE = 'qaztil-site';
const DATA = 'qaztil-data';
const HOME = self.registration.scope;
// Shared learning content only. Accounts, answers and progress are never stored here.
const CONTENT = /\/rest\/v1\/(lessons|lesson_categories|lesson_words|dictionary_entries|word_examples|word_forms)$/;
const SLOW_MS = 2500;

const filesIn = (html) =>
  [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
    .map((m) => new URL(m[1], HOME).href)
    .filter((url) => url.startsWith(HOME));

/** Save the page together with the files it needs, so the offline copy is never half updated. */
async function saveSite(response) {
  const cache = await caches.open(SITE);
  const previous = await cache.match(HOME, { ignoreVary: true });
  const files = filesIn(await response.clone().text());
  for (const url of files) if (!(await cache.match(url, { ignoreVary: true }))) await cache.add(url);
  await cache.put(HOME, response);
  // The previous version may still be on screen, so its files stay until the next update.
  const keep = new Set([HOME, ...files, ...(previous ? filesIn(await previous.text()) : [])]);
  for (const { url } of await cache.keys()) if (!keep.has(url)) await cache.delete(url);
}

async function fetchHome() {
  const response = await fetch(HOME, { cache: 'no-cache' });
  if (!response.ok) throw new Error(`Site returned ${response.status}`);
  return response;
}

/** Use the network, or the saved copy when the network fails or is too slow. */
async function networkFirst(fromNetwork, fromCache) {
  const slow = new Promise((resolve) => setTimeout(resolve, SLOW_MS)).then(fromCache);
  const network = fromNetwork.catch(async (error) => {
    const saved = await fromCache();
    if (saved) return saved;
    throw error;
  });
  return (await Promise.race([network, slow])) ?? network;
}

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(fetchHome().then(saveSite));
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);

  if (request.mode === 'navigate') {
    const page = fetchHome();
    event.waitUntil(page.then((r) => saveSite(r.clone())).catch(() => {}));
    event.respondWith(networkFirst(page.then((r) => r.clone()), () => caches.match(HOME, { cacheName: SITE, ignoreVary: true })));
  } else if (request.url.startsWith(HOME)) {
    event.respondWith(caches.match(request.url, { cacheName: SITE, ignoreVary: true }).then((saved) => saved ?? fetch(request)));
  } else if (CONTENT.test(url.pathname)) {
    const answer = fetch(request);
    event.waitUntil(
      answer
        .then(async (r) => r.ok && (await caches.open(DATA)).put(request.url, r.clone()))
        .catch(() => {})
    );
    event.respondWith(
      networkFirst(answer.then((r) => r.clone()), () => caches.match(request.url, { cacheName: DATA, ignoreVary: true }))
    );
  }
});
