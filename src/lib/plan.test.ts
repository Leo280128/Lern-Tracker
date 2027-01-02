import { describe, expect, it } from 'vitest'
import { leftOver, openOn, planDay, tasksOn } from './plan'
import type { Task } from '../data/types'

function task(id: string, patch: Partial<Task> = {}): Task {
  return {
    id,
    title: id,
    subject_id: null,
    status: 'open',
    priority: 'normal',
    due: null,
    note: '',
    sort_order: 0,
    done_at: null,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
    deleted_at: null,
    ...patch,
  }
}

const today = '2027-01-02'

describe('Lernplan', () => {
  it('listet einen Tag in der Reihenfolge des Aufschreibens', () => {
    const list = [
      task('b', { due: today, created_at: '2026-12-02T10:00:00.000Z' }),
      task('a', { due: today }),
      task('c', { due: '2027-01-03' }),
    ]
    expect(tasksOn(list, today).map((t) => t.id)).toEqual(['a', 'b'])
  })

  it('stellt Erledigtes ohne Tag auf den Tag des Abhakens', () => {
    const done = task('a', { status: 'done', done_at: '2026-12-20T12:00:00.000Z' })
    expect(planDay(done)).toBe('2026-12-20')
    expect(planDay(task('b'))).toBeNull()
  })

  it('sammelt Offenes von früher und ohne Tag', () => {
    const list = [
      task('gestern', { due: '2027-01-01' }),
      task('ohne'),
      task('heute', { due: today }),
      task('fertig', { due: '2027-01-01', status: 'done' }),
    ]
    expect(leftOver(list, today).map((t) => t.id)).toEqual(['ohne', 'gestern'])
  })

  it('zählt nur, was heute offen ist', () => {
    const list = [
      task('a', { due: today }),
      task('b', { due: today, status: 'doing' }),
      task('c', { due: today, status: 'done' }),
      task('d', { due: '2027-01-03' }),
    ]
    expect(openOn(list, today)).toBe(2)
  })
})
