import { describe, expect, it } from 'vitest'
import { normalizeSide, sideWeek, SIDE_EMPTY, startSide, stopSide, type SideTime } from './sideTime'

let count = 0
const id = () => `id-${(count += 1)}`
const at = (day: number, hour: number, minute: number) =>
  new Date(2026, 11, day, hour, minute).getTime()

describe('Eigene Zeit', () => {
  it('trägt beim Stoppen die Minuten ein', () => {
    const running = startSide(SIDE_EMPTY, at(28, 15, 0))
    const done = stopSide(running, at(28, 15, 25), id)
    expect(done.startedAt).toBeNull()
    expect(done.entries.map((e) => [e.date, e.minutes])).toEqual([['2026-12-28', 25]])
  })

  it('teilt über Mitternacht auf beide Tage auf', () => {
    const done = stopSide(startSide(SIDE_EMPTY, at(28, 23, 40)), at(29, 0, 20), id)
    expect(done.entries.map((e) => [e.date, e.minutes])).toEqual([
      ['2026-12-28', 20],
      ['2026-12-29', 20],
    ])
  })

  it('startet nicht neu, solange sie läuft', () => {
    const running = startSide(SIDE_EMPTY, 1000)
    expect(startSide(running, 9000).startedAt).toBe(1000)
    expect(stopSide(SIDE_EMPTY, 9000, id)).toBe(SIDE_EMPTY)
  })

  it('rechnet Woche und Vorwoche zusammen', () => {
    const side: SideTime = {
      ...SIDE_EMPTY,
      entries: [
        { id: 'a', date: '2026-12-27', minutes: 40 },
        { id: 'b', date: '2026-12-28', minutes: 10 },
        { id: 'c', date: '2026-12-28', minutes: 5 },
        { id: 'd', date: '2026-12-30', minutes: 20 },
      ],
    }
    const week = sideWeek(side, '2026-12-30')
    expect(week.points.map((p) => p.minutes)).toEqual([15, 0, 20, 0, 0, 0, 0])
    expect([week.total, week.previous]).toEqual([35, 40])
  })

  it('verträgt fehlende und beschädigte Daten', () => {
    expect(normalizeSide(undefined)).toEqual(SIDE_EMPTY)
    expect(
      normalizeSide({ name: '  Lesen ', startedAt: 'x', entries: [null, { id: 'a', date: 'x', minutes: 3 }] }),
    ).toEqual({ name: 'Lesen', startedAt: null, entries: [] })
  })
})
