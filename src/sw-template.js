/* Service Worker des Lern-Trackers. Wird beim Build aus dieser Vorlage erzeugt. */
const VERSION = '__VERSION__'
const CACHE = `lern-tracker-__VERSION__`
const BASE = '__BASE__'
const PRECACHE = __PRECACHE__

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(PRECACHE))
      .then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  )
})

/**
 * Seitenaufrufe: erst Netz, bei Ausfall die zwischengespeicherte Startseite —
 * so startet die App offline. Eigene Dateien: erst Cache, Aktualisierung im
 * Hintergrund. Alles Fremde (Supabase) läuft ungefiltert durch.
 */
self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return

  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() =>
        caches.match(BASE, { ignoreSearch: true }).then((hit) => hit ?? caches.match(BASE + 'index.html')),
      ),
    )
    return
  }

  if (!url.pathname.startsWith(BASE)) return

  event.respondWith(
    caches.match(request, { ignoreSearch: false }).then((hit) => {
      const network = fetch(request)
        .then((response) => {
          if (response.ok && response.type === 'basic') {
            const copy = response.clone()
            void caches.open(CACHE).then((cache) => cache.put(request, copy))
          }
          return response
        })
        .catch(() => hit)
      return hit ?? network
    }),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'version') {
    event.source?.postMessage({ version: VERSION })
  }
})
