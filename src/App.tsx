import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { useStore } from './data/store'
import { startSync } from './data/sync/sync'
import { Icon } from './components/Icon'
import { SearchBar } from './components/SearchBar'
import { SessionSheet } from './components/SessionSheet'
import { Today } from './views/Today'
import { Log } from './views/Log'
import { Stats } from './views/Stats'
import { Calendar } from './views/Calendar'
import { Settings } from './views/Settings'
import { startPointerMagnet } from './lib/pointerMagnet'
import { goalForDate, goalStreak, withRunning } from './lib/stats'
import { todayKey } from './lib/date'
import type { Session } from './data/types'

const ROUTES = [
  { id: 'heute', label: 'Heute', icon: 'home', view: Today },
  { id: 'eintragen', label: 'Eintragen', icon: 'write', view: Log },
  { id: 'statistik', label: 'Statistik', icon: 'chart', view: Stats },
  { id: 'kalender', label: 'Kalender', icon: 'calendar', view: Calendar },
  { id: 'einstellungen', label: 'Mehr', icon: 'settings', view: Settings },
] as const

/** Überschrift der Seite — in der Schiene steht die Kurzform. */
const TITLE: Record<string, string> = {
  heute: 'Heute',
  eintragen: 'Eintragen',
  statistik: 'Statistik',
  kalender: 'Kalender',
  einstellungen: 'Einstellungen',
}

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

type Pill = { left: number; top: number; width: number; height: number }

/**
 * Misst den aktiven Navigationseintrag, damit die Pille dorthin gleiten
 * kann. Gemessen wird nach dem Layout, aber vor dem Zeichnen — sonst
 * blitzt sie für ein Bild an der alten Stelle auf.
 */
function useNavPill(route: string): [RefObject<HTMLElement>, Pill | null] {
  const nav = useRef<HTMLElement>(null)
  const [pill, setPill] = useState<Pill | null>(null)

  useLayoutEffect(() => {
    const measure = () => {
      const bar = nav.current
      const active = bar?.querySelector<HTMLElement>('[aria-current="page"]')
      if (!bar || !active) {
        setPill(null)
        return
      }
      setPill({
        left: active.offsetLeft,
        top: active.offsetTop,
        width: active.offsetWidth,
        height: active.offsetHeight,
      })
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [route])

  return [nav, pill]
}

function systemPrefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
}

/** Zwei Buchstaben für das Profilbild. */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  if (parts.length === 0) return 'LZ'
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase()
  return (parts[0]![0]! + parts[parts.length - 1]![0]!).toUpperCase()
}

export function App() {
  const store = useStore()
  const route = useHashRoute()
  const [sheet, setSheet] = useState<{ session?: Session } | null>(null)
  const [navRef, pill] = useNavPill(route)
  // Die Seitenleiste bekommt ihre eigene Messung: dieselbe Mechanik wie
  // unten, aber ein anderer Streifen mit anderen Höhen.
  const [sideNavRef, sidePill] = useNavPill(route)
  // Gleiten erst ab dem zweiten Bild. Beim Laden soll die Pille schon an
  // ihrer Stelle liegen, statt von ganz oben hereinzufahren.
  const [pillMoves, setPillMoves] = useState(false)
  useTheme(store.settings.theme)

  useEffect(() => {
    if (!sidePill || pillMoves) return
    const frame = requestAnimationFrame(() => setPillMoves(true))
    return () => cancelAnimationFrame(frame)
  }, [sidePill, pillMoves])

  useEffect(() => startSync(), [])

  useEffect(() => startPointerMagnet(), [])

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
  const name = store.settings.display_name.trim()
  const today = todayKey()
  const streak = goalStreak(
    withRunning(store.sessions, store.running),
    (date) => goalForDate(store.settings.daily_goals, date),
    today,
  )

  const themeButton = (
    <button
      type="button"
      className="side__item side__item--btn"
      onClick={() => void store.updateSettings({ theme: isDark ? 'light' : 'dark' })}
    >
      <Icon name={isDark ? 'sun' : 'moon'} size={18} />
      {isDark ? 'Helles Design' : 'Dunkles Design'}
    </button>
  )

  return (
    <div className="app">
      {/* --- Seitenleiste: Profil, Navigation, Darstellung --- */}
      <aside className="side">
        <a className="side__profile" href="#/einstellungen">
          <span className="side__avatar" aria-hidden="true">
            {initials(name)}
          </span>
          <span className="side__who">
            <span className="side__name">{name || 'Lern-Tracker'}</span>
            <span className="side__role">
              {streak.current > 0
                ? `${streak.current} ${streak.current === 1 ? 'Tag' : 'Tage'} in Folge`
                : 'Noch keine Serie'}
            </span>
          </span>
          <span className="side__chevron" aria-hidden="true">
            <Icon name="chevron" size={16} />
          </span>
        </a>

        {/* Fünf Einträge brauchen keine Zwischenüberschriften: die Gruppen
            kosteten nur Platz und sagten nichts, was die Namen nicht schon
            sagen. */}
        <nav className="side__nav" aria-label="Hauptnavigation" ref={sideNavRef}>
          {sidePill ? (
            <span
              className={pillMoves ? 'side__pill side__pill--moves' : 'side__pill'}
              aria-hidden="true"
              style={{ transform: `translateY(${sidePill.top}px)`, height: sidePill.height }}
            />
          ) : null}
          {ROUTES.map((item) => (
            <a
              key={item.id}
              className="side__item"
              href={`#/${item.id}`}
              aria-current={item.id === route ? 'page' : undefined}
            >
              <Icon name={item.icon} size={18} />
              {TITLE[item.id]}
            </a>
          ))}
        </nav>

        {/* Der Umschalter war der einzige Griff, den es nur in der Schiene
            gab — hier steht er mit Namen statt als Symbol ohne Erklärung. */}
        <div className="side__foot">{themeButton}</div>
      </aside>

      <main className="app__main">
        {/* Der Knopf „+ Eintrag“ stand auf jeder Seite oben rechts, obwohl
            jede Seite, auf der man einträgt, den Weg dorthin ohnehin
            anbietet. Und die Suche steht da, wo man einen bestimmten
            Eintrag sucht statt ihn anzulegen. */}
        {route === 'statistik' ? (
          <div className="topbar">
            <SearchBar onPick={(session) => setSheet({ session })} />
          </div>
        ) : null}

        <p className="crumbs">
          <a href="#/heute">Lern-Tracker</a>
          <span className="crumbs__sep" aria-hidden="true">
            ›
          </span>
          <strong>{TITLE[route]}</strong>
        </p>

        {/* Die Route als Schlüssel: React baut den Block bei jedem Wechsel
            neu auf, und nur deshalb läuft die Einblendung erneut. */}
        <div className="view" key={route}>
          <View />
        </div>
      </main>

      {/* --- Unten auf Telefon und iPad --- */}
      <nav className="nav" aria-label="Hauptnavigation" ref={navRef}>
        <span
          className="nav__pill"
          aria-hidden="true"
          style={
            pill
              ? {
                  opacity: 1,
                  width: pill.width,
                  height: pill.height,
                  transform: `translate(${pill.left}px, ${pill.top}px)`,
                }
              : { opacity: 0 }
          }
        />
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
      </nav>

      {sheet ? <SessionSheet session={sheet.session} onClose={() => setSheet(null)} /> : null}
    </div>
  )
}
