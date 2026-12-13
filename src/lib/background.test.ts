import { describe, expect, it } from 'vitest'
import {
  BACKGROUND_DEFAULTS,
  cleanColor,
  colorsFor,
  mergeBackground,
  normalizeBackground,
} from './background'

describe('cleanColor', () => {
  it('nimmt sechsstellige Farben und macht sie klein', () => {
    expect(cleanColor('#AABBCC', '#000000')).toBe('#aabbcc')
  })

  it('schreibt die Kurzform aus', () => {
    expect(cleanColor('#abc', '#000000')).toBe('#aabbcc')
  })

  it('verwirft alles andere', () => {
    expect(cleanColor('rot', '#112233')).toBe('#112233')
    expect(cleanColor('#12345', '#112233')).toBe('#112233')
    expect(cleanColor(undefined, '#112233')).toBe('#112233')
  })
})

describe('normalizeBackground', () => {
  it('liefert die Standardwerte, wenn nichts gespeichert ist', () => {
    expect(normalizeBackground(undefined)).toEqual(BACKGROUND_DEFAULTS)
  })

  it('zwingt Zahlen in ihre Grenzen', () => {
    const prefs = normalizeBackground({ speed: 99, scale: -4, noise: 10 })
    expect(prefs.speed).toBe(1.5)
    expect(prefs.scale).toBe(0.4)
    expect(prefs.noise).toBe(0.5)
  })

  it('behält gültige Werte', () => {
    const prefs = normalizeBackground({ on: false, speed: 0, dark: { color2: '#101010' } })
    expect(prefs.on).toBe(false)
    expect(prefs.speed).toBe(0)
    expect(prefs.dark.color2).toBe('#101010')
    // Nicht genannte Farben bleiben, wie sie waren.
    expect(prefs.dark.color1).toBe(BACKGROUND_DEFAULTS.dark.color1)
  })

  it('überlebt Müll', () => {
    const prefs = normalizeBackground({ speed: 'schnell', light: 42, on: 'ja' })
    expect(prefs).toEqual(BACKGROUND_DEFAULTS)
  })
})

describe('mergeBackground', () => {
  it('ändert nur, was im Patch steht', () => {
    const next = mergeBackground(BACKGROUND_DEFAULTS, { light: { color1: '#ff0000' } })
    expect(next.light.color1).toBe('#ff0000')
    expect(next.light.color2).toBe(BACKGROUND_DEFAULTS.light.color2)
    expect(next.dark).toEqual(BACKGROUND_DEFAULTS.dark)
    expect(next.speed).toBe(BACKGROUND_DEFAULTS.speed)
  })

  it('prüft auch das Eingearbeitete', () => {
    const next = mergeBackground(BACKGROUND_DEFAULTS, { scale: 999 })
    expect(next.scale).toBe(2.5)
  })
})

describe('colorsFor', () => {
  it('nimmt den Satz zum Modus', () => {
    expect(colorsFor(BACKGROUND_DEFAULTS, true)).toBe(BACKGROUND_DEFAULTS.dark)
    expect(colorsFor(BACKGROUND_DEFAULTS, false)).toBe(BACKGROUND_DEFAULTS.light)
  })
})
