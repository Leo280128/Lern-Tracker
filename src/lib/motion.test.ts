import { describe, expect, it } from 'vitest'
import { stagger } from './motion'

describe('stagger', () => {
  it('verteilt die Staffel über die volle Breite', () => {
    expect(stagger(0, 7)).toBe('0ms')
    expect(stagger(6, 7)).toBe('420ms')
    expect(stagger(3, 7)).toBe('210ms')
  })

  it('bleibt bei vielen Elementen genauso lang', () => {
    // Der entscheidende Punkt: ein Jahr Tagesbalken darf nicht länger
    // staffeln als eine Woche.
    expect(stagger(364, 365)).toBe('420ms')
    expect(stagger(182, 365)).toBe('210ms')
  })

  it('kommt mit einem einzelnen Element zurecht', () => {
    expect(stagger(0, 1)).toBe('0ms')
    expect(stagger(0, 0)).toBe('0ms')
  })

  it('lässt sich nicht über das Ende hinausschieben', () => {
    expect(stagger(99, 7)).toBe('420ms')
  })
})
