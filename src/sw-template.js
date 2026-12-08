/* Service Worker des Lern-Trackers. Wird beim Build aus dieser Vorlage erzeugt. */
const VERSION = '__VERSION__'
const CACHE = `lern-tracker-__VERSION__`
const BASE = '__BASE__'
const PRECACHE = __PRECACHE__

/** Die Startseite heißt bei jedem Build gleich — alles andere trägt einen Hash. */
const SHELL = [BASE, BASE + 'index.html']

self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE)

      // Dateien mit Hash im Namen sind pro Build eindeutig und können
      // direkt geholt werden.
      await cache.addAll(PRECACHE.filter((url) => SHELL.indexOf(url) === -1))

      // Die Startseite dagegen liegt unter derselben Adresse wie die
      // vorige Fassung. Ein CDN liefert dafür minutenlang die alte Seite
      // aus — die verweist auf Dateien, die hier gar nicht im Cache
      // liegen, und offline startet dann nichts mehr. Der Versionsanhang
      // erzwingt eine Adresse, die das CDN noch nie gesehen hat.
      let shell
      try {
        shell = await fetch(BASE + 'index.html?v=' + VERSION, { cache: 'reload' })
      } catch (error) {
        shell = null
      }
      if (shell && shell.ok) {
        for (const url of SHELL) await cache.put(url, shell.clone())
      } else {
        await cache.addAll(SHELL)
      }

      await self.skipWaiting()
    })(),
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
      const fromNetwork = fetch(request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone()
          void caches.open(CACHE).then((cache) => cache.put(request, copy))
        }
        return response
      })

      // Liegt die Datei im Cache, wird sie sofort ausgeliefert und im
      // Hintergrund aufgefrischt. Ein Fehler dabei ist belanglos.
      if (hit) {
        void fromNetwork.catch(() => undefined)
        return hit
      }

      // Sonst bleibt nur das Netz. Ein Fehler darf hier NICHT abgefangen
      // werden: ein aufgelöstes `undefined` gilt dem Browser als harter
      // Netzwerkfehler, und die Datei wird kein zweites Mal angefragt.
      // Durchgereicht wird der Fehler dagegen vom Browser selbst behandelt.
      return fromNetwork
    }),
  )
})

self.addEventListener('message', (event) => {
  if (event.data === 'version') {
    event.source?.postMessage({ version: VERSION })
  }
})
