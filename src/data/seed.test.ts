import { describe, expect, it } from 'vitest'
import { normalizeSettings, seedSubjects } from './seed'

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

describe('normalizeSettings', () => {
  it('überträgt ein früheres einzelnes Tagesziel auf alle sieben Tage', () => {
    const row = normalizeSettings({ id: 'singleton', daily_goal_minutes: 120, theme: 'dark' })
    expect(row.daily_goals).toEqual([120, 120, 120, 120, 120, 120, 120])
    expect(row.theme).toBe('dark')
  })

  it('schleppt das alte Feld nicht weiter mit', () => {
    const row = normalizeSettings({ id: 'singleton', daily_goal_minutes: 120 })
    expect(row).not.toHaveProperty('daily_goal_minutes')
  })

  it('lässt bereits gesetzte Wochentagsziele unangetastet', () => {
    const goals = [60, 90, 90, 90, 120, 0, 0]
    expect(normalizeSettings({ id: 'singleton', daily_goals: goals }).daily_goals).toEqual(goals)
  })

  it('ergänzt eine Zeile ohne jedes Ziel aus den Standardwerten', () => {
    const row = normalizeSettings({ id: 'singleton' })
    expect(row.daily_goals).toHaveLength(7)
    expect(new Set(row.daily_goals).size).toBe(1)
  })

  it('bringt eine zu kurze oder unsinnige Liste wieder auf sieben saubere Werte', () => {
    const row = normalizeSettings({
      id: 'singleton',
      daily_goals: [90, -5, 'viel', null, 30.4],
    })
    expect(row.daily_goals).toEqual([90, 0, 0, 0, 30, 0, 0])
  })
})
