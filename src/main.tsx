import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { StoreProvider } from './data/store'
import { WeatherProvider } from './data/weather'
import './index.css'

const container = document.getElementById('root')
if (!container) throw new Error('Kein #root im Dokument')

// Der Service Worker gehört nur in den gebauten Stand — im Dev-Server würde
// sein Cache die Hot-Reloads überschreiben.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  // Übernimmt ein neuer Worker die Seite, lädt sie sich genau einmal neu.
  // Ohne das zeigt die App nach einem Update beim ersten Start noch den
  // alten Stand — auf dem iPad besonders hartnäckig.
  let reloading = false
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading || !navigator.serviceWorker.controller) return
    reloading = true
    window.location.reload()
  })

  window.addEventListener('load', () => {
    void navigator.serviceWorker
      .register(`${import.meta.env.BASE_URL}sw.js`)
      .then((registration) => {
        // Beim Zurückkehren in die App nach einer neuen Fassung sehen.
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') void registration.update()
        })
      })
      .catch(() => undefined)
  })
}

createRoot(container).render(
  <StrictMode>
    <StoreProvider>
      <WeatherProvider>
        <App />
      </WeatherProvider>
    </StoreProvider>
  </StrictMode>,
)
