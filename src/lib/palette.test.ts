import { describe, expect, it } from 'vitest'
import { arrangeSlots, heatLevel, nextFreeSlot, seriesColor, HEATMAP_STEPS } from './palette'

const slots = (list: number[]) => arrangeSlots(list, (n) => n)

describe('nextFreeSlot', () => {
  it('vergibt den ersten freien Slot', () => {
    expect(nextFreeSlot([])).toBe(1)
    expect(nextFreeSlot([1, 3])).toBe(2)
    expect(nextFreeSlot([1, 2, 3, 4])).toBe(5)
  })

  it('bleibt im gültigen Bereich, wenn alle belegt sind', () => {
    const slot = nextFreeSlot([1, 2, 3, 4, 5, 6, 7, 8])
    expect(slot).toBeGreaterThanOrEqual(1)
    expect(slot).toBeLessThanOrEqual(8)
  })
})

describe('seriesColor', () => {
  it('bildet auf die CSS-Variablen ab und klemmt Ausreißer', () => {
    expect(seriesColor(1)).toBe('var(--series-1)')
    expect(seriesColor(8)).toBe('var(--series-8)')
    expect(seriesColor(0)).toBe('var(--series-1)')
    expect(seriesColor(99)).toBe('var(--series-8)')
  })
})

describe('arrangeSlots', () => {
  it('sortiert nach Palettenreihenfolge', () => {
    expect(slots([3, 1, 2])).toEqual([1, 2, 3])
  })

  it('trennt Orange und Gelb, wenn ein anderer Block dazwischen passt', () => {
    const result = slots([2, 4, 6])
    expect(result[0]).toBe(2)
    expect(result.indexOf(2)).not.toBe(result.indexOf(4) - 1)
  })

  it('lässt die Reihenfolge, wenn nichts dazwischen passt', () => {
    expect(slots([2, 4])).toEqual([2, 4])
  })

  it('hält Standardfächer unkritisch', () => {
    // Mathe 1, Englisch 2, Bio 3, Erdkunde 4 — Türkis liegt zwischen Orange und Gelb.
    expect(slots([4, 1, 3, 2])).toEqual([1, 2, 3, 4])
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
