import { describe, expect, it } from 'vitest'
import { meanColor, toHex } from './titlebar'

describe('meanColor', () => {
  it('mittelt die Farben und lässt die Deckkraft aus', () => {
    expect(meanColor(new Uint8Array([0, 100, 200, 255, 100, 200, 0, 0]))).toEqual([50, 150, 100])
  })

  it('kommt mit einem leeren Bild zurecht', () => {
    expect(meanColor(new Uint8Array(0))).toEqual([0, 0, 0])
  })
})

describe('toHex', () => {
  it('rundet und bleibt in den Grenzen', () => {
    expect(toHex([15.6, 0, 255])).toBe('#1000ff')
    expect(toHex([-4, 300, 9])).toBe('#00ff09')
  })
})
