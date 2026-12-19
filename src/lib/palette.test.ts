import { describe, expect, it } from 'vitest'
import { heatLevel, HEATMAP_STEPS, MAX_SEGMENTS, SUBJECT_COLOR } from './palette'

describe('Fachfarbe', () => {
  it('ist eine einzige Farbe für alle Fächer', () => {
    expect(SUBJECT_COLOR).toBe('var(--series-1)')
    expect(MAX_SEGMENTS).toBe(8)
  })
})

describe('heatLevel', () => {
  it('ordnet Minuten relativ zum Höchstwert ein', () => {
    expect(heatLevel(0, 120)).toBe(0)
    expect(heatLevel(1, 120)).toBe(1)
    expect(heatLevel(120, 120)).toBe(HEATMAP_STEPS)
    expect(heatLevel(60, 120)).toBe(3)
  })

  it('kommt ohne Daten zurecht', () => {
    expect(heatLevel(30, 0)).toBe(0)
  })
})
