import { formatTemperature, rainChance, weatherLabel, type SkyKind } from '../lib/weather'
import { SkyIcon } from './SkyIcon'

export interface HourStation {
  /** „Jetzt“ oder „20 Uhr“. */
  label: string
  temperature: number
  kind: SkyKind
  isDay: boolean
  /** Regenwahrscheinlichkeit in Prozent, wenn es eine gibt. */
  chance?: number
}

/** Die nächsten Stunden nebeneinander, zum Wischen — wie in Apples Wetter-App. */
export function HourStrip({ stations }: { stations: HourStation[] }) {
  return (
    <ul className="hours" tabIndex={0} aria-label="Die nächsten Stunden">
      {stations.map((station) => {
        const chance = rainChance(station.kind, station.chance)
        return (
          <li key={station.label} className="hours__item">
            <span className="hours__time num">{station.label}</span>
            <span className="hours__sky" role="img" aria-label={weatherLabel(station.kind, station.isDay)}>
              <SkyIcon kind={station.kind} isDay={station.isDay} size={24} />
              {chance > 0 ? <span className="hours__chance num">{chance} %</span> : null}
            </span>
            <span className="hours__temp num">{formatTemperature(station.temperature)}</span>
          </li>
        )
      })}
    </ul>
  )
}
