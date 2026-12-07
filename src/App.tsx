import { useEffect, useState } from 'react'
import { useStore } from './data/store'
import { startSync } from './data/sync/sync'
import { Icon } from './components/Icon'
import { Today } from './views/Today'
import { Log } from './views/Log'
import { Stats } from './views/Stats'
import { Calendar } from './views/Calendar'
import { Exams } from './views/Exams'
import { Settings } from './views/Settings'

const ROUTES = [
  { id: 'heute', label: 'Heute', icon: 'home', view: Today },
  { id: 'eintragen', label: 'Eintragen', icon: 'write', view: Log },
  { id: 'statistik', label: 'Statistik', icon: 'chart', view: Stats },
  { id: 'kalender', label: 'Kalender', icon: 'calendar', view: Calendar },
  { id: 'pruefungen', label: 'Prüfungen', icon: 'flag', view: Exams },
  { id: 'einstellungen', label: 'Mehr', icon: 'settings', view: Settings },
] as const

type RouteId = (typeof ROUTES)[number]['id']

function currentRoute(): RouteId {
  const id = window.location.hash.replace(/^#\/?/, '')
  return (ROUTES.find((route) => route.id === id)?.id ?? 'heute') as RouteId
}

function useHashRoute(): RouteId {
  const [route, setRoute] = useState<RouteId>(currentRoute)
  useEffect(() => {
    const onChange = () => setRoute(currentRoute())
    window.addEventListener('hashchange', onChange)
    return () => window.removeEventListener('hashchange', onChange)
  }, [])
  return route
}

/** Themewahl auf das Wurzelelement schreiben — das Stylesheet macht den Rest. */
function useTheme(choice: 'system' | 'light' | 'dark'): void {
  useEffect(() => {
    const root = document.documentElement
    if (choice === 'system') root.removeAttribute('data-theme')
    else root.setAttribute('data-theme', choice)
  }, [choice])
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
}

export function App() {
  const store = useStore()
  const route = useHashRoute()
  useTheme(store.settings.theme)

  useEffect(() => startSync(), [])

  // Dauerhaften Speicher anfragen, damit iOS die Daten nicht wegräumt.
  useEffect(() => {
    void navigator.storage?.persist?.().catch(() => undefined)
  }, [])

  if (!store.ready) {
    return (
      <div className="app">
        <main className="app__main">
          <p className="empty">Lädt …</p>
        </main>
      </div>
    )
  }

  const isDark =
    store.settings.theme === 'dark' ||
    (store.settings.theme === 'system' && systemPrefersDark())

  const View = ROUTES.find((item) => item.id === route)?.view ?? Today

  return (
    <div className="app">
      <nav className="nav" aria-label="Hauptnavigation">
        <span className="nav__brand" aria-hidden="true">
          LZ
        </span>

        {ROUTES.map((item) => (
          <a
            key={item.id}
            className="nav__item"
            href={`#/${item.id}`}
            title={item.label}
            aria-current={item.id === route ? 'page' : undefined}
          >
            <Icon name={item.icon} size={21} />
            {item.label}
          </a>
        ))}

        <div className="nav__rail-end">
          <button
            type="button"
            className="nav__theme"
            title={isDark ? 'Helles Design' : 'Dunkles Design'}
            aria-label={isDark ? 'Zu hellem Design wechseln' : 'Zu dunklem Design wechseln'}
            onClick={() => void store.updateSettings({ theme: isDark ? 'light' : 'dark' })}
          >
            <Icon name={isDark ? 'sun' : 'moon'} size={19} />
          </button>
        </div>
      </nav>

      <main className="app__main">
        <View />
      </main>
    </div>
  )
}
