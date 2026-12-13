import type { CalEvent, EventKind, ISODate } from '../data/types'
import { addDays, dateKey, diffDays, endOfWeek, parseKey, startOfMonth, startOfWeek } from './date'

export const KIND_LABEL: Record<EventKind, string> = {
  exam: 'Prüfung',
  deadline: 'Abgabe',
  lesson: 'Unterricht',
  other: 'Termin',
}

/** Reihenfolge in den Auswahlfeldern — die häufigste Art zuerst. */
export const KINDS: EventKind[] = ['exam', 'deadline', 'lesson', 'other']

/**
 * Die Tage, die das Monatsraster zeigt: ganze Wochen von Montag bis
 * Sonntag, vorne und hinten mit den Nachbarmonaten aufgefüllt.
 *
 * Immer sechs Zeilen. Ein Monat braucht mal fünf, mal sechs — springt das
 * Raster zwischen den Monaten in der Höhe, hüpft die halbe Seite mit.
 */
export function monthGrid(anyDayOfMonth: ISODate): ISODate[] {
  const first = startOfMonth(anyDayOfMonth)
  const from = startOfWeek(first)
  return Array.from({ length: 42 }, (_, i) => addDays(from, i))
}

/** Gehört der Tag zu dem Monat, den das Raster meint? */
export function sameMonth(a: ISODate, b: ISODate): boolean {
  return a.slice(0, 7) === b.slice(0, 7)
}

/**
 * Termine nach Tag, jeder Tag nach Uhrzeit sortiert.
 *
 * Ganztägiges steht oben: es gilt für den ganzen Tag und hat damit keine
 * Stelle in einer Zeitleiste, an die es gehörte.
 */
export function eventsByDay(events: CalEvent[]): Map<ISODate, CalEvent[]> {
  const map = new Map<ISODate, CalEvent[]>()
  for (const event of events) {
    const list = map.get(event.date)
    if (list) list.push(event)
    else map.set(event.date, [event])
  }
  for (const list of map.values()) list.sort(compareEvents)
  return map
}

export function compareEvents(a: CalEvent, b: CalEvent): number {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1
  const at = a.start_time ?? ''
  const bt = b.start_time ?? ''
  if (at !== bt) return at < bt ? -1 : 1
  return a.title.localeCompare(b.title, 'de')
}

/** Die nächsten Termine ab heute, höchstens `limit` Stück. */
export function upcoming(events: CalEvent[], today: ISODate, limit = 5): CalEvent[] {
  return events
    .filter((e) => e.date >= today)
    .sort(compareEvents)
    .slice(0, limit)
}

/** „14:00 – 15:30“, „ab 14:00“ oder „Ganztägig“. */
export function timeLabel(event: Pick<CalEvent, 'start_time' | 'end_time'>): string {
  if (!event.start_time) return 'Ganztägig'
  if (!event.end_time) return `ab ${event.start_time}`
  return `${event.start_time} – ${event.end_time}`
}

/** „Heute“, „Morgen“, „Di“ — der Zeitabstand in einem Wort. */
export function dayHint(key: ISODate, today: ISODate): string {
  const days = diffDays(today, key)
  if (days === 0) return 'Heute'
  if (days === 1) return 'Morgen'
  if (days === -1) return 'Gestern'
  const label = parseKey(key).toLocaleDateString('de-DE', { weekday: 'short' })
  if (days > 1 && days < 7) return label
  return parseKey(key).toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })
}

/**
 * Prüft eine Uhrzeit aus einem Eingabefeld. Leer ist erlaubt und heißt
 * ganztägig; alles andere muss 'HH:MM' sein, sonst sortiert der Tag falsch.
 */
export function cleanTime(value: string): string | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`
}

/** Die Woche, in der ein Tag liegt — für die Überschrift der Agenda. */
export function weekLabel(key: ISODate): string {
  const from = parseKey(startOfWeek(key))
  const to = parseKey(endOfWeek(key))
  const fmt = (d: Date) => d.toLocaleDateString('de-DE', { day: 'numeric', month: 'short' })
  return `${fmt(from)} – ${fmt(to)}`
}

/** Heutiger Tag als Schlüssel, aber aus einem gegebenen Datum. */
export function keyOf(date: Date): ISODate {
  return dateKey(date)
}
