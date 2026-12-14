import { describe, expect, it } from 'vitest'
import {
  hexToHsv,
  hslToHsv,
  hsvToHex,
  hsvToHsl,
  hsvToRgb,
  isLight,
  parseHex,
  rgbToHex,
  rgbToHsv,
} from './color'

describe('parseHex', () => {
  it('liest sechs und drei Stellen, mit und ohne Doppelkreuz', () => {
    expect(parseHex('#2b7fff')).toEqual({ r: 43, g: 127, b: 255 })
    expect(parseHex('2b7fff')).toEqual({ r: 43, g: 127, b: 255 })
    expect(parseHex('#abc')).toEqual({ r: 170, g: 187, b: 204 })
    expect(parseHex('  #FFF  ')).toEqual({ r: 255, g: 255, b: 255 })
  })

  it('weist alles andere ab', () => {
    expect(parseHex('')).toBeNull()
    expect(parseHex('#12')).toBeNull()
    expect(parseHex('#12345')).toBeNull()
    expect(parseHex('kaffee')).toBeNull()
    // Alpha gehört nicht hierher: die Farben decken.
    expect(parseHex('#2b7fff80')).toBeNull()
  })
})

describe('rgbToHex', () => {
  it('schreibt zwei Stellen je Kanal', () => {
    expect(rgbToHex({ r: 0, g: 0, b: 0 })).toBe('#000000')
    expect(rgbToHex({ r: 255, g: 255, b: 255 })).toBe('#ffffff')
    expect(rgbToHex({ r: 43, g: 127, b: 255 })).toBe('#2b7fff')
  })

  it('klemmt Werte außerhalb von 0 bis 255', () => {
    expect(rgbToHex({ r: -20, g: 300, b: 12.4 })).toBe('#00ff0c')
  })
})

describe('rgbToHsv und hsvToRgb', () => {
  it('kennt die Grundfarben', () => {
    expect(rgbToHsv({ r: 255, g: 0, b: 0 })).toEqual({ h: 0, s: 100, v: 100 })
    expect(rgbToHsv({ r: 0, g: 255, b: 0 })).toEqual({ h: 120, s: 100, v: 100 })
    expect(rgbToHsv({ r: 0, g: 0, b: 255 })).toEqual({ h: 240, s: 100, v: 100 })
    expect(rgbToHsv({ r: 255, g: 255, b: 255 })).toEqual({ h: 0, s: 0, v: 100 })
    expect(rgbToHsv({ r: 0, g: 0, b: 0 })).toEqual({ h: 0, s: 0, v: 0 })
  })

  it('kommt hin und zurück bei sich selbst an', () => {
    const colors = ['#2b7fff', '#9c43fe', '#4cc2e9', '#101060', '#7f7f7f', '#ffbb00']
    for (const hex of colors) {
      expect(hsvToHex(hexToHsv(hex))).toBe(hex)
    }
  })

  it('klemmt Werte außerhalb des Bereichs', () => {
    expect(hsvToRgb({ h: 360, s: 100, v: 100 })).toEqual({ r: 255, g: 0, b: 0 })
    expect(hsvToRgb({ h: -60, s: 100, v: 100 })).toEqual({ r: 255, g: 0, b: 255 })
    expect(hsvToRgb({ h: 0, s: 200, v: -10 })).toEqual({ r: 0, g: 0, b: 0 })
  })
})

describe('hsvToHsl und hslToHsv', () => {
  it('rechnet die Grundfarben um', () => {
    expect(hsvToHsl({ h: 0, s: 100, v: 100 })).toEqual({ h: 0, s: 100, l: 50 })
    expect(hsvToHsl({ h: 210, s: 0, v: 100 })).toEqual({ h: 210, s: 0, l: 100 })
    expect(hsvToHsl({ h: 210, s: 50, v: 0 })).toEqual({ h: 210, s: 0, l: 0 })
  })

  it('kommt hin und zurück bei derselben Farbe an', () => {
    for (const hex of ['#2b7fff', '#1f7a4b', '#efefef', '#220033']) {
      const hsv = hexToHsv(hex)
      expect(hsvToHex(hslToHsv(hsvToHsl(hsv)))).toBe(hex)
    }
  })
})

describe('isLight', () => {
  it('trennt helle von dunklen Flächen', () => {
    expect(isLight({ r: 255, g: 255, b: 255 })).toBe(true)
    expect(isLight({ r: 0, g: 0, b: 0 })).toBe(false)
    // Reines Grün ist hell, reines Blau nicht — darauf gehört ein
    // dunkles beziehungsweise ein weißes Häkchen.
    expect(isLight({ r: 0, g: 255, b: 0 })).toBe(true)
    expect(isLight({ r: 0, g: 0, b: 255 })).toBe(false)
  })
})
