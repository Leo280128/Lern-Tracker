import { describe, expect, it } from 'vitest'
import { columnTasks, dueByTomorrow, dueLabel, openCount, planMove, topOf } from './tasks'
import type { Task, TaskStatus } from '../data/types'

function task(id: string, status: TaskStatus, sort_order: number): Task {
  return {
    id,
    title: id,
    subject_id: null,
    status,
    priority: 'normal',
    due: null,
    note: '',
    sort_order,
    done_at: null,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
    deleted_at: null,
  }
}

describe('Spalten', () => {
  it('sortiert nach Platz, bei Gleichstand nach Alter', () => {
    const a = { ...task('a', 'open', 0), created_at: '2026-12-02T10:00:00.000Z' }
    const b = { ...task('b', 'open', 0), created_at: '2026-12-01T10:00:00.000Z' }
    const c = task('c', 'open', -1)
    expect(columnTasks([a, b, c], 'open').map((t) => t.id)).toEqual(['c', 'b', 'a'])
  })

  it('zählt nur, was nicht erledigt ist', () => {
    expect(openCount([task('a', 'open', 0), task('b', 'doing', 0), task('c', 'done', 0)])).toBe(2)
  })

  it('setzt eine neue Karte über die oberste', () => {
    expect(topOf([task('a', 'open', 3), task('b', 'open', 7)], 'open')).toBe(2)
    expect(topOf([], 'open')).toBe(0)
  })
})

describe('Verschieben', () => {
  const list = [task('a', 'open', 0), task('b', 'open', 1), task('c', 'doing', 0)]

  it('hängt ans Ende, wenn keine Karte genannt ist', () => {
    expect(planMove(list, 'a', 'doing', null)).toEqual([{ id: 'a', status: 'doing', sort_order: 1 }])
  })

  it('schiebt die Karte darunter nach unten', () => {
    expect(planMove(list, 'a', 'doing', 'c')).toEqual([
      { id: 'a', status: 'doing', sort_order: 0 },
      { id: 'c', status: 'doing', sort_order: 1 },
    ])
  })

  it('meldet nichts, wenn die Karte schon dort liegt', () => {
    expect(planMove(list, 'b', 'open', null)).toEqual([])
  })

  it('nummeriert die Zielspalte lückenlos durch', () => {
    const messy = [task('a', 'open', 4), task('b', 'open', 9), task('c', 'doing', 0)]
    expect(planMove(messy, 'c', 'open', 'b')).toEqual([
      { id: 'a', status: 'open', sort_order: 0 },
      { id: 'c', status: 'open', sort_order: 1 },
      { id: 'b', status: 'open', sort_order: 2 },
    ])
  })

  it('lässt eine unbekannte Karte in Ruhe', () => {
    expect(planMove(list, 'weg', 'done', null)).toEqual([])
  })
})

describe('Frist', () => {
  const today = '2026-12-13'

  it('nennt überfällige Tage beim Namen', () => {
    expect(dueLabel('2026-12-10', today)).toEqual({ text: '3 Tage überfällig', tone: 'late' })
    expect(dueLabel('2026-12-12', today)).toEqual({ text: 'Gestern fällig', tone: 'late' })
  })

  it('unterscheidet heute, morgen und die Woche', () => {
    expect(dueLabel('2026-12-13', today)).toEqual({ text: 'Heute fällig', tone: 'late' })
    expect(dueLabel('2026-12-14', today)).toEqual({ text: 'Morgen', tone: 'soon' })
    expect(dueLabel('2026-12-18', today)).toEqual({ text: 'In 5 Tagen', tone: 'calm' })
  })

  it('zeigt bei Erledigtem nur noch den Tag', () => {
    expect(dueLabel('2026-12-10', today, true)).toEqual({ text: '10.12.', tone: 'calm' })
  })

  it('kommt ohne Frist aus', () => {
    expect(dueLabel(null, today)).toBeNull()
  })
})

describe('Bis morgen fällig', () => {
  const today = '2026-12-13'

  it('nimmt Überfälliges, heute und morgen, das Älteste zuerst', () => {
    const list = [
      { ...task('morgen', 'open', 0), due: '2026-12-14' },
      { ...task('alt', 'doing', 1), due: '2026-12-10' },
      { ...task('heute', 'open', 2), due: today },
      { ...task('später', 'open', 3), due: '2026-12-15' },
      { ...task('fertig', 'done', 4), due: today },
      task('ohne', 'open', 5),
    ]
    expect(dueByTomorrow(list, today).map((t) => t.id)).toEqual(['alt', 'heute', 'morgen'])
  })
})
