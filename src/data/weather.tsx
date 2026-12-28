import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { getMeta, setMeta } from './db'
import { useStore } from './store'
import {
  cacheFresh,
  cacheMatches,
  forecastUrl,
  parseDay,
  parseForecast,
  parseHours,
  readCache,
  type WeatherCache,
  type WeatherDay,
  type WeatherHour,
  type WeatherNow,
} from '../lib/weather'

/** Schlüssel im `meta`-Speicher für den zuletzt geholten Stand. */
const CACHE_KEY = 'weatherCache'

/** Wie oft nachgesehen wird, ob der Stand veraltet ist. Geholt wird erst, wenn er es ist. */
const CHECK_EVERY = 5 * 60 * 1000
/** Länger wartet niemand auf eine Antwort. */
const TIMEOUT = 10_000

export type WeatherStatus =
  /** Kein Ort eingestellt. */
  | 'off'
  /** Noch kein Stand da, die erste Antwort läuft. */
  | 'loading'
  | 'ok'
  /** Es gibt keinen Stand und das Holen ist gescheitert. */
  | 'error'

export interface WeatherState {
  status: WeatherStatus
  now: WeatherNow | null
  /** Die Stunden danach, leer wenn es keine gibt. */
  hours: WeatherHour[]
  /** Höchst- und Tiefstwert von heute. */
  day: WeatherDay | null
  /** Wann der Stand geholt wurde, in Millisekunden. */
  fetchedAt: number | null
}

const OFF: WeatherState = { status: 'off', now: null, hours: [], day: null, fetchedAt: null }

const WeatherContext = createContext<WeatherState>(OFF)

/**
 * Holt das Wetter am eingestellten Ort — einmal für die ganze App, denn die
 * Karte auf der Startseite und der Himmel dahinter brauchen dasselbe.
 *
 * Ohne Ort passiert nichts, auch kein Netzaufruf. Mit Ort steht sofort der
 * letzte gemerkte Stand da (auch offline), und im Hintergrund wird
 * nachgeholt, sobald er älter als eine halbe Stunde ist.
 */
export function WeatherProvider({ children }: { children: ReactNode }) {
  const { weather } = useStore()
  const latitude = weather.place?.latitude
  const longitude = weather.place?.longitude

  const [state, setState] = useState<WeatherState>(OFF)

  useEffect(() => {
    if (latitude === undefined || longitude === undefined) {
      setState(OFF)
      return
    }
    const place = { name: '', latitude, longitude }

    let cancelled = false
    let controller: AbortController | null = null
    let shown = false

    const show = (cache: WeatherCache) => {
      shown = true
      setState({
        status: 'ok',
        now: cache.now,
        hours: cache.hours ?? [],
        day: cache.day,
        fetchedAt: cache.fetchedAt,
      })
    }

    // Ein neuer Ort beginnt ohne den Stand des alten.
    setState({ status: 'loading', now: null, hours: [], day: null, fetchedAt: null })

    const refresh = async () => {
      if (document.hidden) return
      const stored = readCache(await getMeta<unknown>(CACHE_KEY))
      if (cancelled) return
      const mine = stored && cacheMatches(stored, place) ? stored : null
      if (mine && !shown) show(mine)
      if (mine && cacheFresh(mine, Date.now())) return

      controller?.abort()
      const request = new AbortController()
      controller = request
      const timer = window.setTimeout(() => request.abort(), TIMEOUT)
      try {
        const response = await fetch(forecastUrl(latitude, longitude), { signal: request.signal })
        if (!response.ok) throw new Error(`Wetter: ${response.status}`)
        const answer: unknown = await response.json()
        const now = parseForecast(answer)
        if (!now) throw new Error('Wetter: Antwort nicht lesbar')
        const fresh: WeatherCache = {
          latitude,
          longitude,
          fetchedAt: Date.now(),
          now,
          hours: parseHours(answer),
          day: parseDay(answer),
        }
        // Zuerst zeigen, dann sichern: ein volles oder gesperrtes Speichern
        // soll die Anzeige nicht aufhalten.
        if (!cancelled) show(fresh)
        await setMeta(CACHE_KEY, fresh).catch(() => undefined)
      } catch {
        // Kein Netz oder Open-Meteo antwortet nicht: Der letzte Stand bleibt
        // stehen. Gibt es keinen, sagt die Karte das.
        if (!cancelled && !shown) {
          setState({ status: 'error', now: null, hours: [], day: null, fetchedAt: null })
        }
      } finally {
        window.clearTimeout(timer)
      }
    }

    void refresh()
    const interval = window.setInterval(() => void refresh(), CHECK_EVERY)
    const wake = () => void refresh()
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)

    return () => {
      cancelled = true
      controller?.abort()
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
    }
  }, [latitude, longitude])

  return <WeatherContext.Provider value={state}>{children}</WeatherContext.Provider>
}

export function useWeather(): WeatherState {
  return useContext(WeatherContext)
}
