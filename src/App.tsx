import { useEffect, useLayoutEffect, useMemo, useState } from 'react'
import type { CSSProperties } from 'react'
import { useStore } from './data/store'
import { useWeather } from './data/weather'
import { useGoogleAutoSync } from './data/google/auto'
import { startSync } from './data/sync/sync'
import { Icon } from './components/Icon'
import { SearchBar } from './components/SearchBar'
import { SessionSheet } from './components/SessionSheet'
import { Today } from './views/Today'
import { Log } from './views/Log'
import { Tasks } from './views/Tasks'
import { Stats } from './views/Stats'
import { Calendar } from './views/Calendar'
import { Settings } from './views/Settings'
import { Sheet } from './components/Sheet'
import { GlassFold } from './components/GlassFold'
import { StartFlash } from './components/StartFlash'
import { FocusMode } from './components/FocusMode'
import { CloudSky } from './components/CloudSky'
import { activeTuning, colorsFor } from './lib/background'
import { isDarkTheme, useSystemDark } from './lib/theme'
import { chosenMood } from './lib/weather'
import { startPointerMagnet } from './lib/pointerMagnet'
import { useFocusMode } from './lib/focusMode'
import { setTitlebar } from './lib/titlebar'
import { goalForDate, goalStreak, withRunning } from './lib/stats'
import { todayKey } from './lib/date'
import type { Session } from './data/types'

const ROUTES = [
  { id: 'heute', label: 'Heute', icon: 'home', view: Today },
  { id: 'eintragen', label: 'Eintragen', icon: 'write', view: Log },
  { id: 'aufgaben', label: 'To do', icon: 'tasks', view: Tasks },
  { id: 'kalender', label: 'Kalender', icon: 'calendar', view: Calendar },
  { id: 'statistik', label: 'Statistik', icon: 'chart', view: Stats },
  // Ohne Eintrag in den Menüs: die Einstellungen öffnen sich über den
  // Namen oben (Seitenleiste) bzw. über das Blatt hinter „Mehr“.
  { id: 'einstellungen', label: 'Einstellungen', icon: 'settings', view: Settings, hidden: true },
] as const

/** Überschrift der Seite. */
const TITLE: Record<string, string> = {
  heute: 'Heute',
  eintragen: 'Eintragen',
  aufgaben: 'To do',
  kalender: 'Kalender',
  statistik: 'Statistik',
  einstellungen: 'Einstellungen',
}

/**
 * Sechs Seiten, fünf Plätze in der Leiste unten.
 *
 * Vier davon stehen fest, der fünfte ist ein Knopf, der den Rest in einem
 * Blatt aufklappt. Sieben Symbole nebeneinander wären auf dem Telefon
 * kleiner als eine Fingerkuppe. Die Seitenleiste am großen Bildschirm hat
 * den Platz und zeigt alles.
 */
const BAR: RouteId[] = ['heute', 'eintragen', 'aufgaben', 'kalender']
const BEHIND_MORE: RouteId[] = ['statistik']
/** Seiten, auf denen „Mehr“ unten als aktiv gilt. */
const MORE_ACTIVE: RouteId[] = ['statistik', 'einstellungen']

type RouteId = (typeof ROUTES)[number]['id']

function currentRoute(): RouteId {
  // Was nach einem weiteren Schrägstrich steht, geht nur die Seite selbst an.
  const id = window.location.hash.replace(/^#\/?/, '').split('/')[0]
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

/**
 * Farbe der Titelleiste, wenn die App im Dock liegt, bis das Bild im
 * Hintergrund seine eigene meldet. Ohne Bild ist es die des Untergrunds.
 */
const TITLEBAR = { light: '#dee0e5', dark: '#141923' }
const PLANE = { light: '#dee0e5', dark: '#08090b' }

/** Themewahl auf das Wurzelelement schreiben — das Stylesheet macht den Rest. */
function useTheme(choice: 'system' | 'light' | 'dark', dark: boolean, moving: boolean): void {
  // Die Titelleiste des Fensters fragt sonst das System: Bei hellem macOS
  // stand über der dunklen App ein weißer Balken.
  useEffect(() => {
    setTitlebar((moving ? TITLEBAR : PLANE)[dark ? 'dark' : 'light'])
  }, [dark, moving])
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
 *
 * Die Leiste kommt als Zustand herein, nicht als `ref`: Beim Start zeigt
 * die App erst „Lädt …“, und die Leiste gibt es da noch gar nicht. Ein
 * `ref` hätte niemandem Bescheid gesagt, wenn sie später erscheint — die
 * Messung liefe einmal ins Leere, und die Pille bliebe für den ganzen
 * Besuch weg. Beim aktiven Eintrag in der Schiene fiele das auf: seine
 * Schrift hat die Farbe der Pille und wäre ohne sie unsichtbar.
 */
function useNavPill(route: string): [(node: HTMLElement | null) => void, Pill | null] {
  const [nav, setNav] = useState<HTMLElement | null>(null)
  const [pill, setPill] = useState<Pill | null>(null)

  useLayoutEffect(() => {
    const measure = () => {
      const bar = nav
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
  }, [route, nav])

  return [setNav, pill]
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
  useGoogleAutoSync(store)
  const route = useHashRoute()
  const [sheet, setSheet] = useState<{ session?: Session } | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [navRef, pill] = useNavPill(route)
  // Die Seitenleiste bekommt ihre eigene Messung: dieselbe Mechanik wie
  // unten, aber ein anderer Streifen mit anderen Höhen.
  const [sideNavRef, sidePill] = useNavPill(route)
  // Gleiten erst ab dem zweiten Bild. Beim Laden soll die Pille schon an
  // ihrer Stelle liegen, statt von ganz oben hereinzufahren.
  const [pillMoves, setPillMoves] = useState(false)
  const focus = useFocusMode()
  const systemDark = useSystemDark()
  const isDark = isDarkTheme(store.settings.theme, systemDark)
  useTheme(store.settings.theme, isDark, store.background.on)
  // Das Wetter stellt den Wolkenhimmel ein: das echte am Ort oder eins,
  // das man selbst wählt. Ohne Wetter oder ohne Ort bleibt er, wie er ohne
  // Wetter aussieht.
  const wx = useWeather()
  const skyChoice = store.weather.sky
  const weatherMood = useMemo(() => chosenMood(skyChoice, wx.now), [skyChoice, wx.now])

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

  const View = ROUTES.find((item) => item.id === route)?.view ?? Today
  const openTasks = store.tasks.filter((task) => task.status !== 'done').length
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

  const bg = store.background
  const bgColors = colorsFor(bg, isDark)
  const tune = activeTuning(bg)

  return (
    <div className={focus ? 'app app--focus' : 'app'}>
      {/* Der bewegte Grund liegt hinter allem, auch hinter der Leiste.
          Dass er fest im Fenster steht statt mitzuscrollen, ist Absicht:
          die Scheiben sollen am Bild vorbeiziehen, nicht mit ihm. */}
      <StartFlash />
      <FocusMode />
      {bg.on ? (
        <div
          className={bg.kind === 'clouds' ? 'backdrop backdrop--clouds' : 'backdrop'}
          aria-hidden="true"
          style={{ '--veil': tune.veil } as CSSProperties}
        >
          {bg.kind === 'clouds' ? (
            <CloudSky
              dark={isDark}
              speed={tune.speed}
              scale={tune.scale}
              snowSpeed={bg.snowSpeed}
              mood={weatherMood}
            />
          ) : (
            <GlassFold
              color1={bgColors.color1}
              color2={bgColors.color2}
              color3={bgColors.color3}
              speed={tune.speed}
              scale={tune.scale}
            />
          )}
        </div>
      ) : null}

      {/* Oben läuft der Grund in die Titelleiste des Fensters aus. */}
      <div className="barfade" aria-hidden="true" />

      {/* --- Seitenleiste: Profil, Navigation, Darstellung --- */}
      <aside className="side">
        <a
          className="side__profile"
          href="#/einstellungen"
          aria-current={route === 'einstellungen' ? 'page' : undefined}
        >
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
          {ROUTES.filter((item) => !('hidden' in item)).map((item) => (
            <a
              key={item.id}
              className="side__item"
              href={`#/${item.id}`}
              aria-current={item.id === route ? 'page' : undefined}
            >
              <Icon name={item.icon} size={18} />
              {TITLE[item.id]}
              {item.id === 'aufgaben' && openTasks > 0 ? (
                <span className="side__badge num">{openTasks}</span>
              ) : null}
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
          {/* Im Konzentrationsmodus steht die Seite nicht mehr da: ausgeblendet
              wäre sie noch da und rechnete weiter (Ring, Tropfen). */}
          {focus ? null : <View />}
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
        {ROUTES.filter((item) => BAR.includes(item.id)).map((item) => (
          <a
            key={item.id}
            className="nav__item"
            href={`#/${item.id}`}
            title={item.label}
            aria-current={item.id === route ? 'page' : undefined}
          >
            <span className="nav__icon">
              <Icon name={item.icon} size={21} />
              {item.id === 'aufgaben' && openTasks > 0 ? (
                <span className="nav__badge num" aria-hidden="true">
                  {openTasks}
                </span>
              ) : null}
            </span>
            {item.label}
          </a>
        ))}
        <button
          type="button"
          className="nav__item nav__item--btn"
          aria-haspopup="dialog"
          aria-expanded={moreOpen}
          aria-current={MORE_ACTIVE.includes(route) ? 'page' : undefined}
          onClick={() => setMoreOpen(true)}
        >
          <span className="nav__icon">
            <Icon name="dots" size={21} />
          </span>
          Mehr
        </button>
      </nav>

      {moreOpen ? (
        <Sheet title="Mehr" onClose={() => setMoreOpen(false)}>
          <nav className="morelist" aria-label="Weitere Seiten">
            <a
              className="morelist__item morelist__profile"
              href="#/einstellungen"
              aria-current={route === 'einstellungen' ? 'page' : undefined}
              onClick={() => setMoreOpen(false)}
            >
              <span className="side__avatar" aria-hidden="true">
                {initials(name)}
              </span>
              <span className="side__who">
                <span className="side__name">{name || 'Lern-Tracker'}</span>
                <span className="side__role">Einstellungen</span>
              </span>
              <span className="side__chevron" aria-hidden="true">
                <Icon name="chevron" size={16} />
              </span>
            </a>
            {ROUTES.filter((item) => BEHIND_MORE.includes(item.id)).map((item) => (
              <a
                key={item.id}
                className="morelist__item"
                href={`#/${item.id}`}
                aria-current={item.id === route ? 'page' : undefined}
                onClick={() => setMoreOpen(false)}
              >
                <Icon name={item.icon} size={19} />
                {TITLE[item.id]}
              </a>
            ))}
            <button
              type="button"
              className="morelist__item"
              onClick={() => {
                void store.updateSettings({ theme: isDark ? 'light' : 'dark' })
                setMoreOpen(false)
              }}
            >
              <Icon name={isDark ? 'sun' : 'moon'} size={19} />
              {isDark ? 'Helles Design' : 'Dunkles Design'}
            </button>
          </nav>
        </Sheet>
      ) : null}

      {sheet ? <SessionSheet session={sheet.session} onClose={() => setSheet(null)} /> : null}
    </div>
  )
}
