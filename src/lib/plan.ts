import type { ISODate, Task } from '../data/types'
import { dateKey } from './date'

/**
 * Der Lernplan: pro Tag eine Liste von Vorhaben.
 *
 * Gespeichert werden sie als Aufgaben, `due` ist der geplante Tag. So läuft
 * der Plan über dieselbe Tabelle durch den Sync, ohne Änderung am Server.
 */

/**
 * Auf welchem Tag ein Vorhaben steht. Ältere Karten haben keinen: Erledigtes
 * zählt dann zu dem Tag, an dem es abgehakt wurde, Offenes zu keinem.
 */
export function planDay(task: Task): ISODate | null {
  if (task.due) return task.due
  return task.status === 'done' && task.done_at ? dateKey(new Date(task.done_at)) : null
}

/** In der Reihenfolge, in der sie aufgeschrieben wurden. */
function byAge(a: Task, b: Task): number {
  return a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id)
}

export function tasksOn<T extends Task>(tasks: T[], day: ISODate): T[] {
  return tasks.filter((t) => planDay(t) === day).sort(byAge)
}

/** Offenes von früher oder ohne Tag — sonst sähe man es nirgends mehr. */
export function leftOver<T extends Task>(tasks: T[], today: ISODate): T[] {
  return tasks
    .filter((t) => t.status !== 'done' && (t.due === null || t.due < today))
    .sort((a, b) => (a.due ?? '').localeCompare(b.due ?? '') || byAge(a, b))
}

/** Was für heute noch offen ist — die Zahl an der Navigation. */
export function openOn(tasks: Task[], day: ISODate): number {
  return tasks.filter((t) => t.due === day && t.status !== 'done').length
}
