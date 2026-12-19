import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { useStore } from '../data/store'
import { useWeather } from '../data/weather'
import { Icon } from './Icon'
import {
  formatTemperature,
  geocodeUrl,
  parseGeocoding,
  SKY_KINDS,
  weatherLabel,
  type PlaceHit,
  type SkyChoice,
} from '../lib/weather'

/** Die Wahl für den Himmel: das echte Wetter, keins, oder ein festes. */
const SKY_OPTIONS: { value: SkyChoice; label: string }[] = [
  { value: 'live', label: 'Echtes Wetter' },
  { value: 'off', label: 'Ohne Wetter' },
  ...SKY_KINDS.map((kind) => ({ value: kind, label: weatherLabel(kind, true) })),
]

/** Länger wartet niemand auf eine Ortssuche. */
const SEARCH_TIMEOUT = 10_000

/**
 * Die Karte „Wetter“ in den Einstellungen: für welchen Ort, und welches
 * Wetter der Himmel im Hintergrund zeigt — das echte oder ein gewähltes.
 *
 * Den Ort sagt man ihm auf zwei Wegen: Stadt suchen, oder das Gerät fragen,
 * wo es ist. Beides landet nur auf diesem Gerät, auf einen Kilometer
 * gerundet.
 */
export function WeatherPanel() {
  const store = useStore()
  const wx = useWeather()
  const place = store.weather.place

  const [fine, setFine] = useState(false)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<PlaceHit[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const search = useRef<AbortController | null>(null)

  // Eine Suche, die noch läuft, wenn man die Seite verlässt, soll nichts mehr setzen.
  useEffect(() => () => search.current?.abort(), [])

  const choose = (next: { name: string; latitude: number; longitude: number }) => {
    void store.setWeather({ place: next })
    setHits(null)
    setQuery('')
    setError(null)
  }

  const find = async (event: FormEvent) => {
    event.preventDefault()
    const text = query.trim()
    if (text.length < 2) return
    search.current?.abort()
    const request = new AbortController()
    search.current = request
    const timer = window.setTimeout(() => request.abort(), SEARCH_TIMEOUT)
    setBusy(true)
    setError(null)
    try {
      const response = await fetch(geocodeUrl(text), { signal: request.signal })
      if (!response.ok) throw new Error('Suche fehlgeschlagen')
      const found = parseGeocoding(await response.json())
      setHits(found)
      if (found.length === 0) setError(`Nichts gefunden für „${text}“.`)
    } catch {
      if (request.signal.aborted && search.current !== request) return
      setHits(null)
      setError('Die Suche ging nicht durch. Gibt es Netz?')
    } finally {
      window.clearTimeout(timer)
      if (search.current === request) setBusy(false)
    }
  }

  const locate = () => {
    if (!('geolocation' in navigator)) {
      setError('Dieses Gerät kann seinen Standort nicht angeben. Such eine Stadt.')
      return
    }
    setBusy(true)
    setError(null)
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setBusy(false)
        choose({
          name: 'Mein Standort',
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        })
      },
      (problem) => {
        setBusy(false)
        setError(
          problem.code === problem.PERMISSION_DENIED
            ? 'Der Standort ist nicht freigegeben. Du kannst ihn in den Einstellungen des Geräts erlauben oder eine Stadt suchen.'
            : 'Der Standort ließ sich nicht bestimmen. Such eine Stadt.',
        )
      },
      // Grob reicht: Fürs Wetter zählt der Kilometer nicht, und ein
      // Stand von vor zehn Minuten ebenso wenig.
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 10 * 60 * 1000 },
    )
  }

  const background = store.background
  const skyShown = background.on && background.kind === 'clouds'

  // Wer ein Wetter wählt, will es auch sehen: Dann kommt der Wolkenhimmel.
  const chooseSky = (sky: SkyChoice) => {
    void store.setWeather({ sky })
    if (!skyShown && sky !== 'off') void store.setBackground({ on: true, kind: 'clouds' })
  }

  return (
    <div className="card">
      <div className="card__head">
        <span className="card__title">Wetter</span>
        {place && wx.now ? (
          <span className="stat__hint">
            {formatTemperature(wx.now.temperature)} · {weatherLabel(wx.now.kind, wx.now.isDay)}
          </span>
        ) : null}
        <span className="spacer" />
        <button
          type="button"
          className={fine ? 'btn btn--sm btn--icon btn--primary' : 'btn btn--sm btn--icon'}
          aria-label="Ort wählen und Hinweise"
          aria-expanded={fine}
          onClick={() => setFine((on) => !on)}
        >
          <Icon name="gear" size={17} />
        </button>
      </div>

      <div className="field">
        <span className="field__label" id="wx-sky-label">
          Wetter am Himmel
        </span>
        <div className="row row--wrap" role="group" aria-labelledby="wx-sky-label">
          {SKY_OPTIONS.map((option) => (
            <button
              key={option.value}
              type="button"
              className="chip"
              aria-pressed={store.weather.sky === option.value}
              onClick={() => chooseSky(option.value)}
            >
              {option.label}
            </button>
          ))}
        </div>
        <span className="stat__hint">
          {store.weather.sky === 'live' && !place
            ? 'Für das echte Wetter fehlt noch ein Ort. Über das Zahnrad wählst du einen.'
            : skyShown
              ? 'Der Himmel geht weich ins neue Wetter über.'
              : 'Wirkt beim Hintergrund „Wolken“.'}
        </span>
      </div>


      {fine ? (
        <div className="bgpanel">
        {place ? (
          <div className="row" style={{ marginBottom: 12 }}>
            <div style={{ minWidth: 0 }}>
              <p className="field__label">Ort</p>
              <p style={{ margin: 0, fontWeight: 600 }}>{place.name}</p>
            </div>
            <span className="spacer" />
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => void store.setWeather({ place: null })}
            >
              Entfernen
            </button>
          </div>
        ) : (
          <p className="stat__hint" style={{ marginBottom: 12 }}>
            Mit einem Ort zeigt die Heute-Seite das Wetter, und der Wolkenhimmel zieht mit.
          </p>
        )}

        <form className="row" onSubmit={find} role="search">
          <input
            className="input"
            style={{ flex: 1, minWidth: 0 }}
            placeholder={place ? 'Anderen Ort suchen' : 'Stadt suchen'}
            aria-label="Stadt suchen"
            autoComplete="off"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <button type="submit" className="btn btn--primary" disabled={busy || query.trim().length < 2}>
            Suchen
          </button>
        </form>

        {hits && hits.length > 0 ? (
          <div className="wxhits">
            {hits.map((hit) => (
              <button
                key={`${hit.latitude},${hit.longitude},${hit.name}`}
                type="button"
                className="btn wxhit"
                onClick={() => choose(hit)}
              >
                <span className="wxhit__name">{hit.name}</span>
                {hit.detail ? <span className="wxhit__detail">{hit.detail}</span> : null}
              </button>
            ))}
          </div>
        ) : null}

        <div className="row row--wrap" style={{ marginTop: 10 }}>
          <button type="button" className="btn btn--sm" onClick={locate} disabled={busy}>
            Standort verwenden
          </button>
        </div>

        {error ? (
          <p role="alert" style={{ marginTop: 10, color: 'var(--critical)', fontSize: '0.86rem' }}>
            {error}
          </p>
        ) : null}

        <p className="stat__hint" style={{ marginTop: 14 }}>
          Der Ort bleibt auf diesem Gerät und fährt nicht mit dem Sync. Für das Wetter geht er auf
          etwa einen Kilometer gerundet an Open-Meteo. Wetterdaten von{' '}
          <a href="https://open-meteo.com/" target="_blank" rel="noreferrer">
            Open-Meteo.com
          </a>{' '}
          (CC BY 4.0).
        </p>
        </div>
      ) : null}
    </div>
  )
}
