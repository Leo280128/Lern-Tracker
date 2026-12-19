import type { CSSProperties } from 'react'
import type { SkyKind } from '../lib/weather'

/*
 * From Uiverse.io by zanina-yassine - https://uiverse.io/zanina-yassine/weak-bobcat-68
 * MIT License, Copyright (c) zanina-yassine (Yassine Zanina)
 *
 * Sonne und zwei Wolken aus dem Lader von Uiverse, übernommen und mit dem
 * Präfix `wx-` versehen, damit die Klassen nichts in der App treffen. Bei
 * Sonne und leichter Bewölkung sieht es genauso aus wie in der Vorlage.
 * Dazu kommt, was das Wetter braucht: bei Nacht ein Mond statt der Sonne,
 * bei Regen, Schnee, Nebel und Gewitter Tropfen, Flocken, Schleier und ein
 * Blitz unter den Wolken, und bei Grau am Himmel graue Wolken.
 *
 * Die Vorlage ist 250 Pixel groß. Hier wird sie über `transform: scale()`
 * verkleinert, damit jede Regel der Vorlage unverändert stehen bleibt; der
 * Rahmen außen hat die Größe, die das Bild danach braucht. Die Regeln dazu
 * stehen in `index.css` unter „Wetter-Symbol“.
 */

/**
 * Wo das Bild in der Vorlage liegt, ohne den leeren Rand: gemessen an den
 * 280 Pixeln der Vorlage, von der linken Wolke bis zur rechten (mit dem
 * Weg, den sie treibt) und von der Sonne bis unter die Tropfen.
 */
const BOX = { x: 24, y: 68, w: 224, h: 170 }

export interface WeatherIconProps {
  kind: SkyKind
  /** Nachts steht ein Mond da, wo tagsüber die Sonne ist. */
  isDay?: boolean
  /** Breite des Symbols in Pixeln. */
  size?: number
  className?: string
}

const DROPS = [0, 1, 2, 3, 4]
const FLAKES = [0, 1, 2, 3, 4]

export function WeatherIcon({ kind, isDay = true, size = 64, className }: WeatherIconProps) {
  const night = !isDay
  const scale = size / BOX.w
  const sun = kind === 'clear' || kind === 'partly'
  const clouds = kind !== 'clear'

  const style = {
    '--wx-s': scale,
    '--wx-x': `${-BOX.x}px`,
    '--wx-y': `${-BOX.y}px`,
    width: size,
    height: BOX.h * scale,
  } as CSSProperties

  const frame = ['wx-frame', `wx-frame--${kind}`, night ? 'wx-frame--night' : '', className ?? '']
    .filter(Boolean)
    .join(' ')

  return (
    <span className={frame} style={style} aria-hidden="true">
      <div className="wx">
        {clouds ? (
          <div className="wx-cloud wx-front">
            <span className="wx-left-front" />
            <span className="wx-right-front" />
          </div>
        ) : null}
        {sun ? (
          night ? (
            <>
              <span className="wx-moon wx-sunshine" />
              <span className="wx-moon" />
            </>
          ) : (
            <>
              <span className="wx-sun wx-sunshine" />
              <span className="wx-sun" />
            </>
          )
        ) : null}
        {clouds ? (
          <div className="wx-cloud wx-back">
            <span className="wx-left-back" />
            <span className="wx-right-back" />
          </div>
        ) : null}

        {kind === 'drizzle' || kind === 'rain' || kind === 'storm'
          ? DROPS.slice(0, kind === 'drizzle' ? 3 : 5).map((index) => (
              <span key={index} className={`wx-drop wx-drop--${index}`} />
            ))
          : null}
        {kind === 'storm' ? <span className="wx-bolt" /> : null}
        {kind === 'snow'
          ? FLAKES.map((index) => <span key={index} className={`wx-flake wx-flake--${index}`} />)
          : null}
        {kind === 'fog'
          ? [0, 1, 2].map((index) => <span key={index} className={`wx-mist wx-mist--${index}`} />)
          : null}
      </div>
    </span>
  )
}
