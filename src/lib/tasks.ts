import type { ISODate, Task, TaskPriority, TaskStatus } from '../data/types'
import { addDays, diffDays } from './date'

/**
 * Die drei Spalten des Bretts.
 *
 * Im Brett stehen nur die ersten beiden (`BOARD_COLUMNS`); Erledigtes liegt
 * im Archiv. Drei statt vier: eine Aufgabe ist offen, man ist dran, oder sie ist weg.
 * Die vierte Spalte einer Vorlage („in Prüfung“) gehört einem Team, das
 * einander zuarbeitet — hier gibt es niemanden, der gegenliest.
 */
export const TASK_COLUMNS: { id: TaskStatus; label: string }[] = [
  { id: 'open', label: 'To be done' },
  { id: 'doing', label: 'In progress' },
  { id: 'done', label: 'Erledigt' },
]

/** Die Spalten, die im Brett zu sehen sind — Erledigtes wandert ins Archiv. */
export const BOARD_COLUMNS = TASK_COLUMNS.filter((column) => column.id !== 'done')

export const PRIORITY_LABEL: Record<TaskPriority, string> = {
  high: 'Wichtig',
  normal: 'Normal',
  low: 'Kann warten',
}

/** Reihenfolge innerhalb einer Spalte: gesetzter Platz, dann Alter. */
export function sortTasks<T extends Pick<Task, 'sort_order' | 'created_at' | 'id'>>(tasks: T[]): T[] {
  return [...tasks].sort(
    (a, b) =>
      a.sort_order - b.sort_order ||
      (a.created_at < b.created_at ? -1 : a.created_at > b.created_at ? 1 : 0) ||
      a.id.localeCompare(b.id),
  )
}

/** Die Aufgaben einer Spalte, in Anzeigereihenfolge. */
export function columnTasks<T extends Task>(tasks: T[], status: TaskStatus): T[] {
  return sortTasks(tasks.filter((t) => t.status === status))
}

export interface TaskMove {
  id: string
  status: TaskStatus
  sort_order: number
}

/**
 * Verschiebt eine Aufgabe in eine Spalte, wahlweise vor eine bestimmte
 * andere, und gibt zurück, welche Zeilen sich dadurch ändern.
 *
 * Die Zielspalte wird danach durchnummeriert, nicht nur die bewegte Karte:
 * zwei Karten mit derselben Nummer hätten sonst eine willkürliche
 * Reihenfolge, die beim nächsten Laden anders aussieht. Zurück kommen nur
 * die Zeilen, bei denen sich wirklich etwas ändert — alles andere wäre ein
 * Schreibvorgang, den der Abgleich mitschleppen müsste.
 *
 * `before` ist die Karte, über der die bewegte landen soll; null heißt ans
 * Ende der Spalte.
 */
export function planMove(
  tasks: Task[],
  id: string,
  status: TaskStatus,
  before: string | null,
): TaskMove[] {
  const moved = tasks.find((t) => t.id === id)
  if (!moved) return []

  const target = columnTasks(tasks, status).filter((t) => t.id !== id)
  const at = before === null ? -1 : target.findIndex((t) => t.id === before)
  const ordered = at < 0 ? [...target, moved] : [...target.slice(0, at), moved, ...target.slice(at)]

  const moves: TaskMove[] = []
  ordered.forEach((task, index) => {
    if (task.status === status && task.sort_order === index) return
    moves.push({ id: task.id, status, sort_order: index })
  })
  return moves
}

/** Platz für eine neue Karte: ganz oben in ihrer Spalte. */
export function topOf(tasks: Task[], status: TaskStatus): number {
  const column = columnTasks(tasks, status)
  return column.length === 0 ? 0 : column[0]!.sort_order - 1
}

export interface DueLabel {
  text: string
  /** 'late' ist überfällig, 'soon' ist heute oder morgen. */
  tone: 'late' | 'soon' | 'calm'
}

/**
 * Die Frist in Worten. Erledigtes nennt nur noch den Tag — ob es knapp war,
 * interessiert hinterher niemanden mehr.
 */
export function dueLabel(due: ISODate | null, today: ISODate, done = false): DueLabel | null {
  if (!due) return null
  const days = diffDays(today, due)
  if (done) return { text: formatDay(due), tone: 'calm' }
  if (days < -1) return { text: `${-days} Tage überfällig`, tone: 'late' }
  if (days === -1) return { text: 'Gestern fällig', tone: 'late' }
  if (days === 0) return { text: 'Heute fällig', tone: 'late' }
  if (days === 1) return { text: 'Morgen', tone: 'soon' }
  if (days <= 7) return { text: `In ${days} Tagen`, tone: 'calm' }
  return { text: formatDay(due), tone: 'calm' }
}

function formatDay(key: ISODate): string {
  const [, month, day] = key.split('-')
  return `${Number(day)}.${Number(month)}.`
}

/** Wie viele Aufgaben noch offen sind — die Zahl an der Navigation. */
export function openCount(tasks: Task[]): number {
  return tasks.filter((t) => t.status !== 'done').length
}

/**
 * Was bis morgen fertig sein muss, Überfälliges zuerst — für die Karte
 * neben der Begrüßung.
 */
export function dueByTomorrow<T extends Task>(tasks: T[], today: ISODate): T[] {
  const tomorrow = addDays(today, 1)
  return sortTasks(
    tasks.filter((t) => t.status !== 'done' && t.due !== null && t.due <= tomorrow),
  ).sort((a, b) => (a.due! < b.due! ? -1 : a.due! > b.due! ? 1 : 0))
}
