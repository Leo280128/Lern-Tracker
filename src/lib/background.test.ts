import { describe, expect, it } from 'vitest'
import {
  activeTuning,
  BACKGROUND_DEFAULTS,
  cleanColor,
  colorsFor,
  hexToHsl,
  hslToHex,
  mergeBackground,
  normalizeBackground,
  normalizePresets,
  PRESET_SLOTS,
  samePreset,
  tuningPatch,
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
    const prefs = normalizeBackground({
      tuning: { glass: { speed: 99, scale: -4, noise: 10 }, clouds: { veil: 5 } },
    })
    expect(prefs.tuning.glass.speed).toBe(1.5)
    expect(prefs.tuning.glass.scale).toBe(0.4)
    // Korn gibt es nicht mehr: ein alter Wert fällt still weg.
    expect('noise' in prefs.tuning.glass).toBe(false)
    expect(prefs.tuning.clouds.veil).toBe(0.9)
  })

  it('behält gültige Werte', () => {
    const prefs = normalizeBackground({
      on: false,
      tuning: { glass: { speed: 0 } },
      dark: { color2: '#101010' },
    })
    expect(prefs.on).toBe(false)
    expect(prefs.tuning.glass.speed).toBe(0)
    expect(prefs.dark.color2).toBe('#101010')
    // Nicht genannte Farben bleiben, wie sie waren.
    expect(prefs.dark.color1).toBe(BACKGROUND_DEFAULTS.dark.color1)
  })

  it('kennt das Tempo des Schnees, auch wenn es noch nie gespeichert wurde', () => {
    expect(normalizeBackground({ kind: 'clouds' }).snowSpeed).toBe(BACKGROUND_DEFAULTS.snowSpeed)
    expect(normalizeBackground({ snowSpeed: 1.2 }).snowSpeed).toBe(1.2)
    expect(normalizeBackground({ snowSpeed: 0 }).snowSpeed).toBe(0.1)
    expect(normalizeBackground({ snowSpeed: 9 }).snowSpeed).toBe(1.5)
  })

  it('überlebt Müll', () => {
    const prefs = normalizeBackground({ speed: 'schnell', light: 42, on: 'ja', kind: 'regen' })
    expect(prefs).toEqual(BACKGROUND_DEFAULTS)
  })

  it('kennt die Wolken und nimmt sonst die Scheiben', () => {
    expect(normalizeBackground({}).kind).toBe('glass')
    expect(normalizeBackground({ kind: 'clouds' }).kind).toBe('clouds')
    expect(normalizeBackground({ kind: 7 }).kind).toBe('glass')
  })

  it('übernimmt die alten Regler ganz oben als die der Scheiben', () => {
    const prefs = normalizeBackground({ on: true, speed: 0.8, scale: 2, noise: 0.3, veil: 0.2 })
    expect(prefs.tuning.glass).toEqual({ speed: 0.8, scale: 2, veil: 0.2 })
    expect(prefs.tuning.clouds).toEqual(BACKGROUND_DEFAULTS.tuning.clouds)
  })
})

describe('mergeBackground', () => {
  it('ändert nur, was im Patch steht', () => {
    const next = mergeBackground(BACKGROUND_DEFAULTS, { light: { color1: '#ff0000' } })
    expect(next.light.color1).toBe('#ff0000')
    expect(next.light.color2).toBe(BACKGROUND_DEFAULTS.light.color2)
    expect(next.dark).toEqual(BACKGROUND_DEFAULTS.dark)
    expect(next.tuning).toEqual(BACKGROUND_DEFAULTS.tuning)
  })

  it('stellt den Schnee, ohne die Wolken anzufassen, und behält ihn', () => {
    const next = mergeBackground(BACKGROUND_DEFAULTS, { snowSpeed: 0.2 })
    expect(next.snowSpeed).toBe(0.2)
    expect(next.tuning).toEqual(BACKGROUND_DEFAULTS.tuning)
    expect(mergeBackground(next, tuningPatch('clouds', { speed: 1 })).snowSpeed).toBe(0.2)
  })

  it('prüft auch das Eingearbeitete', () => {
    const next = mergeBackground(BACKGROUND_DEFAULTS, tuningPatch('glass', { scale: 999 }))
    expect(next.tuning.glass.scale).toBe(2.5)
  })

  it('behält die Wahl des Bildes über spätere Änderungen hinweg', () => {
    const clouds = mergeBackground(BACKGROUND_DEFAULTS, { kind: 'clouds' })
    expect(clouds.kind).toBe('clouds')
    expect(mergeBackground(clouds, tuningPatch('clouds', { speed: 1 })).kind).toBe('clouds')
  })

  it('stellt nur die Regler des genannten Bildes', () => {
    const next = mergeBackground(BACKGROUND_DEFAULTS, tuningPatch('clouds', { veil: 0 }))
    expect(next.tuning.clouds.veil).toBe(0)
    expect(next.tuning.clouds.speed).toBe(BACKGROUND_DEFAULTS.tuning.clouds.speed)
    expect(next.tuning.glass).toEqual(BACKGROUND_DEFAULTS.tuning.glass)
  })
})

describe('activeTuning', () => {
  it('liefert die Regler des gewählten Bildes', () => {
    const clouds = mergeBackground(BACKGROUND_DEFAULTS, { kind: 'clouds' })
    expect(activeTuning(clouds)).toEqual(BACKGROUND_DEFAULTS.tuning.clouds)
    expect(activeTuning(BACKGROUND_DEFAULTS)).toEqual(BACKGROUND_DEFAULTS.tuning.glass)
  })
})

describe('colorsFor', () => {
  it('nimmt den Satz zum Modus', () => {
    expect(colorsFor(BACKGROUND_DEFAULTS, true)).toBe(BACKGROUND_DEFAULTS.dark)
    expect(colorsFor(BACKGROUND_DEFAULTS, false)).toBe(BACKGROUND_DEFAULTS.light)
  })
})

describe('hexToHsl und hslToHex', () => {
  it('kennt die Ecken', () => {
    expect(hexToHsl('#000000')).toEqual({ h: 0, s: 0, l: 0 })
    expect(hexToHsl('#ffffff')).toEqual({ h: 0, s: 0, l: 100 })
    expect(hexToHsl('#ff0000')).toEqual({ h: 0, s: 100, l: 50 })
    expect(hexToHsl('#00ff00')).toEqual({ h: 120, s: 100, l: 50 })
    expect(hexToHsl('#0000ff')).toEqual({ h: 240, s: 100, l: 50 })
  })

  it('schreibt sie auch zurück', () => {
    expect(hslToHex({ h: 0, s: 100, l: 50 })).toBe('#ff0000')
    expect(hslToHex({ h: 240, s: 100, l: 50 })).toBe('#0000ff')
    expect(hslToHex({ h: 0, s: 0, l: 100 })).toBe('#ffffff')
  })

  it('kommt hin und zurück bei den Standardfarben', () => {
    // Durch das Runden auf ganze Grad und Prozent darf sich jeder Kanal
    // um höchstens zwei Stufen verschieben.
    for (const hex of [
      ...Object.values(BACKGROUND_DEFAULTS.dark),
      ...Object.values(BACKGROUND_DEFAULTS.light),
    ]) {
      const back = hslToHex(hexToHsl(hex))
      for (let i = 1; i < 7; i += 2) {
        const a = Number.parseInt(hex.slice(i, i + 2), 16)
        const b = Number.parseInt(back.slice(i, i + 2), 16)
        expect(Math.abs(a - b)).toBeLessThanOrEqual(2)
      }
    }
  })

  it('biegt Werte außerhalb der Grenzen zurecht', () => {
    expect(hslToHex({ h: 400, s: 150, l: -20 })).toBe('#000000')
    expect(hslToHex({ h: -60, s: 100, l: 50 })).toBe('#ff00ff')
  })
})

describe('Farbkombis', () => {
  it('liefern immer vier Plätze, leer wenn nichts gespeichert ist', () => {
    expect(normalizePresets(null)).toEqual([null, null, null, null])
    expect(normalizePresets('Unsinn')).toHaveLength(PRESET_SLOTS)
  })

  it('behalten gute Plätze und flicken kaputte Farben', () => {
    const [first, second] = normalizePresets([
      { light: { color1: '#112233' }, dark: BACKGROUND_DEFAULTS.dark },
      null,
    ])
    expect(first?.light.color1).toBe('#112233')
    expect(first?.light.color2).toBe(BACKGROUND_DEFAULTS.light.color2)
    expect(second).toBeNull()
  })

  it('erkennen die Kombi, die gerade gilt', () => {
    const preset = { light: BACKGROUND_DEFAULTS.light, dark: BACKGROUND_DEFAULTS.dark }
    expect(samePreset(preset, BACKGROUND_DEFAULTS)).toBe(true)
    const changed = mergeBackground(BACKGROUND_DEFAULTS, { dark: { color1: '#000000' } })
    expect(samePreset(preset, changed)).toBe(false)
  })
})
