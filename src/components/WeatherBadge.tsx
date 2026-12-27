import { useStore } from '../data/store'
import { useWeather } from '../data/weather'
import { formatTemperature, weatherLabel } from '../lib/weather'
import { WeatherIcon } from './WeatherIcon'

/** Ein Stand, der älter ist, trägt seine Uhrzeit — damit man ihn nicht für jetzt hält. */
const STALE_AFTER = 2 * 60 * 60 * 1000

function clock(ms: number): string {
  const date = new Date(ms)
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/**
 * Das Wetter oben rechts in der Begrüßungskarte: Symbol, Grad und ein Wort.
 *
 * Ohne Ort führt es zur Ortswahl in den Einstellungen, statt leer zu bleiben — sonst
 * fände niemand, wo man ihn einträgt.
 */
export function WeatherBadge() {
  const { weather } = useStore()
  const wx = useWeather()
  const place = weather.place

  if (!place) {
    return (
      <a className="wxbadge wxbadge--quiet" href="#/einstellungen/ort" title="Ort für das Wetter wählen">
        <WeatherIcon kind="partly" size={72} />
        <span className="wxbadge__text">
          <span className="wxbadge__label">Ort wählen</span>
        </span>
      </a>
    )
  }

  if (!wx.now) {
    const failed = wx.status === 'error'
    return (
      <div className="wxbadge wxbadge--quiet" title={place.name}>
        <WeatherIcon kind="cloudy" size={72} />
        <span className="wxbadge__text">
          <span className="wxbadge__label">{failed ? 'Kein Wetter' : '…'}</span>
        </span>
      </div>
    )
  }

  const label = weatherLabel(wx.now.kind, wx.now.isDay)
  const stale = wx.fetchedAt !== null && Date.now() - wx.fetchedAt > STALE_AFTER
  const title = `${place.name}: ${label}${stale && wx.fetchedAt !== null ? `, Stand ${clock(wx.fetchedAt)}` : ''}`

  return (
    <div className="wxbadge" title={title}>
      <WeatherIcon kind={wx.now.kind} isDay={wx.now.isDay} size={72} />
      <span className="wxbadge__text">
        <span className="wxbadge__temp num">{formatTemperature(wx.now.temperature)}</span>
        <span className="wxbadge__label">{label}</span>
      </span>
    </div>
  )
}
