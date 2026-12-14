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

/** Minuten ab Mitternacht; null bei ganztägig oder unlesbarer Zeit. */
export function minutesOfDay(time: string | null): number | null {
  if (!time) return null
  const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  if (hours > 23 || minutes > 59) return null
  return hours * 60 + minutes
}

/** Wie lang ein Termin ohne Endzeit im Raster steht. */
export const DEFAULT_LENGTH = 60

const DAY = 24 * 60

export interface DaySlot {
  event: CalEvent
  /** Beginn in Minuten ab Mitternacht. */
  from: number
  /** Ende, immer größer als der Beginn und höchstens Mitternacht. */
  to: number
  /** Die wievielte Spalte dieser Termin in seiner Gruppe belegt. */
  column: number
  /** Wie viele Spalten die Gruppe breit ist. */
  columns: number
}

export interface DayLayout {
  /** Ganztägiges, in der Zeile über dem Raster. */
  allDay: CalEvent[]
  /** Alles mit Uhrzeit, fertig in Spalten gelegt. */
  slots: DaySlot[]
}

/**
 * Legt die Termine eines Tages nebeneinander.
 *
 * Termine, die sich überschneiden, teilen sich die Breite. Gerechnet
 * wird in Gruppen: Alles, was sich über eine Kette von Überschneidungen
 * berührt, bekommt dieselbe Spaltenzahl — sonst wäre ein Termin mal
 * halb und mal drittel so breit, je nachdem, wen er gerade trifft, und
 * die Kanten im Raster stünden nicht untereinander.
 *
 * Innerhalb einer Gruppe nimmt jeder Termin die erste Spalte, die zu
 * seinem Beginn wieder frei ist.
 */
export function layoutDay(events: CalEvent[]): DayLayout {
  const allDay: CalEvent[] = []
  const entries: { event: CalEvent; from: number; to: number }[] = []

  for (const event of events) {
    const from = minutesOfDay(event.start_time)
    if (from === null) {
      allDay.push(event)
      continue
    }
    const rawTo = minutesOfDay(event.end_time)
    // Ein Ende vor dem Anfang gehört einem Termin über Mitternacht; der
    // steht hier bis zum Tagesende, nicht rückwärts.
    const to = rawTo !== null && rawTo > from ? rawTo : from + DEFAULT_LENGTH
    entries.push({ event, from, to: Math.min(to, DAY) })
  }

  entries.sort((a, b) => (a.from !== b.from ? a.from - b.from : a.to - b.to))

  const slots: DaySlot[] = []
  /** Die laufende Gruppe: ihre Spalten mit dem jeweils letzten Ende. */
  let columns: number[] = []
  let groupStart = 0
  let groupEnd = -1

  const closeGroup = () => {
    for (let i = groupStart; i < slots.length; i += 1) {
      const slot = slots[i]
      if (slot) slot.columns = columns.length
    }
    columns = []
  }

  for (const entry of entries) {
    // Berührt der Termin die laufende Gruppe nicht mehr, ist sie fertig.
    if (groupEnd <= entry.from && columns.length > 0) {
      closeGroup()
      groupStart = slots.length
      groupEnd = -1
    }

    let column = columns.findIndex((end) => end <= entry.from)
    if (column === -1) {
      column = columns.length
      columns.push(entry.to)
    } else {
      columns[column] = entry.to
    }

    groupEnd = Math.max(groupEnd, entry.to)
    slots.push({ event: entry.event, from: entry.from, to: entry.to, column, columns: 1 })
  }
  closeGroup()

  return { allDay, slots }
}

/** Die sieben Tage der Woche, in der `key` liegt — Montag zuerst. */
export function weekDays(key: ISODate): ISODate[] {
  const from = startOfWeek(key)
  return Array.from({ length: 7 }, (_, i) => addDays(from, i))
}

/** Die zwölf Monatsersten eines Jahres. */
export function monthsOfYear(year: number): ISODate[] {
  return Array.from(
    { length: 12 },
    (_, i) => `${year}-${String(i + 1).padStart(2, '0')}-01` as ISODate,
  )
}
