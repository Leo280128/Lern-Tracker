import { useStore } from '../data/store'
import { useWeather } from '../data/weather'
import { clockValue, parseKey, todayKey } from '../lib/date'
import { formatTemperature, upcomingHours, weatherLabel } from '../lib/weather'
import { HourStrip, type HourStation } from './HourStrip'
import { SkyIcon } from './SkyIcon'

const WEEKDAYS = [
  'Sonntag',
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
]

const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
]

/** Ein Stand, der älter ist, trägt seine Uhrzeit — damit man ihn nicht für jetzt hält. */
const STALE_AFTER = 2 * 60 * 60 * 1000
const ICON = 62

const clock = (ms: number) => clockValue(new Date(ms).toISOString())
const hourLabel = (ms: number) => `${clock(ms).slice(0, 2)} Uhr`

/**
 * Der heutige Tag und sein Wetter — die Karte oben rechts auf der
 * Startseite. Darunter stehen die nächsten Stunden.
 */
export function DayPeek() {
  const { weather } = useStore()
  const wx = useWeather()
  const date = parseKey(todayKey())
  const now = Date.now()

  const stale = wx.fetchedAt !== null && now - wx.fetchedAt > STALE_AFTER
  const next = upcomingHours(wx.hours, now)
  const stations: HourStation[] =
    wx.now && next.length > 0
      ? [
          { ...wx.now, label: stale && wx.fetchedAt !== null ? clock(wx.fetchedAt) : 'Jetzt' },
          ...next.map((hour) => ({ ...hour, label: hourLabel(hour.at) })),
        ]
      : []

  return (
    <div className="card card--fill">
      <div className="peek__top">
        <div className="peek__date">
          <p className="peek__label">{WEEKDAYS[date.getDay()]}</p>
          <p className="peek__day num">{date.getDate()}</p>
          <p className="peek__month">{MONTHS[date.getMonth()]}</p>
        </div>

        {/* Ohne Ort führt das Wetter zur Ortswahl, statt leer zu bleiben —
            sonst fände niemand, wo man ihn einträgt. */}
        {!weather.place ? (
          <a className="wxnow wxnow--quiet" href="#/einstellungen/ort">
            <SkyIcon kind="partly" size={ICON} />
            <span className="wxnow__label">Ort wählen</span>
          </a>
        ) : !wx.now ? (
          <div className="wxnow wxnow--quiet" title={weather.place.name}>
            <SkyIcon kind="cloudy" size={ICON} />
            <span className="wxnow__label">{wx.status === 'error' ? 'Kein Wetter' : '…'}</span>
          </div>
        ) : (
          <div
            className="wxnow"
            title={`${weather.place.name}${stale && wx.fetchedAt !== null ? `, Stand ${clock(wx.fetchedAt)}` : ''}`}
          >
            <SkyIcon kind={wx.now.kind} isDay={wx.now.isDay} size={ICON} />
            <span className="wxnow__text">
              <span className="wxnow__temp num">{formatTemperature(wx.now.temperature)}</span>
              <span className="wxnow__label">{weatherLabel(wx.now.kind, wx.now.isDay)}</span>
              {wx.day ? (
                <span className="wxnow__label num">
                  H: {formatTemperature(wx.day.high)}&ensp;T: {formatTemperature(wx.day.low)}
                </span>
              ) : null}
            </span>
          </div>
        )}
      </div>

      {stations.length > 0 ? <HourStrip stations={stations} /> : null}
    </div>
  )
}
