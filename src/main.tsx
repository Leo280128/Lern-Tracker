import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './App'
import { StoreProvider } from './data/store'
import './index.css'

const container = document.getElementById('root')
if (!container) throw new Error('Kein #root im Dokument')

// Der Service Worker gehört nur in den gebauten Stand — im Dev-Server würde
// sein Cache die Hot-Reloads überschreiben.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => undefined)
  })
}

createRoot(container).render(
  <StrictMode>
    <StoreProvider>
      <App />
    </StoreProvider>
  </StrictMode>,
)
