import { describe, expect, it } from 'vitest'
import { seedSubjects } from './seed'

describe('seedSubjects', () => {
  it('vergibt bei jedem Lauf dieselben IDs', () => {
    const first = seedSubjects()
    const second = seedSubjects()
    expect(second.map((s) => s.id)).toEqual(first.map((s) => s.id))
  })

  it('erzeugt keine Dubletten, wenn die Erstbelegung zweimal läuft', () => {
    // So, wie die Datenbank sie ablegen würde: put() nach ID.
    const store = new Map<string, { name: string }>()
    for (const row of [...seedSubjects(), ...seedSubjects()]) store.set(row.id, row)

    expect(store.size).toBe(4)
    expect([...store.values()].map((s) => s.name).sort()).toEqual([
      'Bio',
      'Englisch',
      'Erdkunde',
      'Mathe',
    ])
  })

  it('vergibt jedem Startfach eine eigene ID und einen eigenen Farbplatz', () => {
    const rows = seedSubjects()
    expect(new Set(rows.map((s) => s.id)).size).toBe(rows.length)
    expect(new Set(rows.map((s) => s.color_slot)).size).toBe(rows.length)
  })
})
