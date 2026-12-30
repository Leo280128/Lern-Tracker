import type { ISODate } from '../data/types'

/**
 * Alle Datumsrechnungen laufen über Date-Objekte, die auf 12:00 Ortszeit
 * gesetzt sind. Dadurch kann eine Zeitumstellung (±1 h) den Kalendertag
 * nicht mehr kippen, wenn Tage addiert werden.
 */
const NOON = 12

export function dateKey(d: Date): ISODate {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseKey(key: ISODate): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(y ?? 1970, (m ?? 1) - 1, d ?? 1, NOON, 0, 0, 0)
}

export function todayKey(now: Date = new Date()): ISODate {
  return dateKey(now)
}

export function isValidKey(key: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) return false
  return dateKey(parseKey(key)) === key
}

export function addDays(key: ISODate, days: number): ISODate {
  const d = parseKey(key)
  d.setDate(d.getDate() + days)
  return dateKey(d)
}

export function addMonths(key: ISODate, months: number): ISODate {
  const d = parseKey(key)
  const targetMonth = d.getMonth() + months
  const probe = new Date(d.getFullYear(), targetMonth, 1, NOON)
  const lastDay = new Date(probe.getFullYear(), probe.getMonth() + 1, 0, NOON).getDate()
  probe.setDate(Math.min(d.getDate(), lastDay))
  return dateKey(probe)
}

/** Ganze Tage von `from` bis `to` (positiv, wenn `to` später liegt). */
export function diffDays(from: ISODate, to: ISODate): number {
  const ms = parseKey(to).getTime() - parseKey(from).getTime()
  return Math.round(ms / 86_400_000)
}

/** 0 = Montag … 6 = Sonntag. */
export function weekdayIndex(key: ISODate): number {
  return (parseKey(key).getDay() + 6) % 7
}

export function startOfWeek(key: ISODate): ISODate {
  return addDays(key, -weekdayIndex(key))
}

export function endOfWeek(key: ISODate): ISODate {
  return addDays(startOfWeek(key), 6)
}

export function startOfMonth(key: ISODate): ISODate {
  return `${key.slice(0, 7)}-01`
}

export function endOfMonth(key: ISODate): ISODate {
  const d = parseKey(key)
  return dateKey(new Date(d.getFullYear(), d.getMonth() + 1, 0, NOON))
}

export function startOfYear(key: ISODate): ISODate {
  return `${key.slice(0, 4)}-01-01`
}

export function endOfYear(key: ISODate): ISODate {
  return `${key.slice(0, 4)}-12-31`
}

/** Alle Tagesschlüssel von `from` bis `to` einschließlich. */
export function rangeKeys(from: ISODate, to: ISODate): ISODate[] {
  const out: ISODate[] = []
  const total = diffDays(from, to)
  if (total < 0) return out
  for (let i = 0; i <= total; i++) out.push(addDays(from, i))
  return out
}

/** ISO-8601-Kalenderwoche (Woche 1 enthält den ersten Donnerstag). */
export function isoWeek(key: ISODate): { year: number; week: number } {
  const thursday = parseKey(addDays(startOfWeek(key), 3))
  const year = thursday.getFullYear()
  const firstThursday = parseKey(addDays(startOfWeek(`${year}-01-04`), 3))
  const week = Math.round(diffDays(dateKey(firstThursday), dateKey(thursday)) / 7) + 1
  return { year, week }
}

const WEEKDAYS_SHORT = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'] as const
const MONTHS_SHORT = [
  'Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun',
  'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez',
] as const

export function weekdayShort(key: ISODate): string {
  return WEEKDAYS_SHORT[weekdayIndex(key)] ?? ''
}

/** "Mittwoch" */
export function weekdayLong(key: ISODate): string {
  return parseKey(key).toLocaleDateString('de-DE', { weekday: 'long' })
}

export function monthShort(monthIndex: number): string {
  return MONTHS_SHORT[monthIndex] ?? ''
}

/** "Mo, 7. Dez 2026" */
export function formatDateLong(key: ISODate): string {
  const d = parseKey(key)
  return `${weekdayShort(key)}, ${d.getDate()}. ${monthShort(d.getMonth())} ${d.getFullYear()}`
}

/** "7. Dez" — ohne Jahr, für Achsen und Listen. */
export function formatDateShort(key: ISODate): string {
  const d = parseKey(key)
  return `${d.getDate()}. ${monthShort(d.getMonth())}`
}

/** "Heute", "Gestern" oder das kurze Datum. */
export function formatRelativeDay(key: ISODate, today: ISODate = todayKey()): string {
  const delta = diffDays(today, key)
  if (delta === 0) return 'Heute'
  if (delta === -1) return 'Gestern'
  if (delta === 1) return 'Morgen'
  return formatDateShort(key)
}

/**
 * Uhrzeit aus einem gespeicherten Zeitstempel, in Ortszeit: „14:05“.
 *
 * Gespeichert wird in UTC, damit iPad und iMac denselben Punkt meinen;
 * angezeigt wird, was die Uhr an der Wand sagte.
 */
export function clockAt(stamp: string | null | undefined): string | null {
  if (!stamp) return null
  const date = new Date(stamp)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })
}

/** „14:05 – 15:35“, oder null, wenn eine der beiden Zeiten fehlt. */
export function clockSpan(from: string | null | undefined, to: string | null | undefined): string | null {
  const start = clockAt(from)
  const end = clockAt(to)
  return start && end ? `${start} – ${end}` : start
}

/**
 * Datum und Uhrzeit zu einem Zeitstempel zusammensetzen. Die Eingabe ist
 * Ortszeit — der Nutzer tippt, was auf seiner Uhr stand.
 */
export function stampFrom(key: ISODate, clock: string): string | null {
  if (!/^\d{2}:\d{2}$/.test(clock)) return null
  const date = new Date(`${key}T${clock}:00`)
  if (Number.isNaN(date.getTime())) return null
  return date.toISOString()
}

/** Ortszeit-Uhrzeit eines Zeitstempels im Format, das <input type="time"> will. */
export function clockValue(stamp: string | null | undefined): string {
  if (!stamp) return ''
  const date = new Date(stamp)
  if (Number.isNaN(date.getTime())) return ''
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

/** Zeitstempel um eine Anzahl Minuten weiterschieben. */
export function stampPlus(stamp: string, minutes: number): string {
  return new Date(new Date(stamp).getTime() + minutes * 60_000).toISOString()
}

/** Ein Stück einer Session, das ganz an einem Kalendertag liegt. */
export interface DayPart {
  date: ISODate
  minutes: number
  started_at: string
  ended_at: string
}

/**
 * Eine Session, die über Mitternacht läuft, auf die Kalendertage aufteilen.
 *
 * Jedes Stück gehört dem Tag, an dem es wirklich lag: 23:40 bis 00:20 wird
 * zu 20 Minuten gestern und 20 Minuten heute. Die Aufteilung folgt der
 * Ortszeit; Stücke ohne volle Minute fallen weg.
 */
export function splitAtMidnight(startStamp: string, minutes: number): DayPart[] {
  const start = new Date(startStamp)
  const total = Math.max(0, Math.round(minutes))
  if (Number.isNaN(start.getTime())) return []
  const parts: DayPart[] = []
  let cursor = start
  let left = total
  while (left > 0) {
    const midnight = new Date(cursor.getFullYear(), cursor.getMonth(), cursor.getDate() + 1, 0, 0, 0, 0)
    const untilMidnight = Math.round((midnight.getTime() - cursor.getTime()) / 60_000)
    const take = Math.min(left, untilMidnight)
    if (take > 0) {
      parts.push({
        date: dateKey(cursor),
        minutes: take,
        started_at: cursor.toISOString(),
        ended_at: stampPlus(cursor.toISOString(), take),
      })
    }
    left -= take
    cursor = take === untilMidnight ? midnight : new Date(cursor.getTime() + take * 60_000)
    // Beginnt der Rest in den letzten Sekunden vor Mitternacht, rundet
    // untilMidnight auf 0: dann springt der Cursor über die Grenze.
    if (untilMidnight <= 0) cursor = midnight
  }
  return parts
}

/**
 * Alle Schreibweisen eines Datums in einer Zeichenkette, zum Durchsuchen.
 *
 * Wer nach einem Tag sucht, tippt nicht den Schlüssel, den die Datenbank
 * führt: mal „10.12.“, mal „Dezember“, mal „10. Dez“. Statt zu raten,
 * welche Form gemeint ist, steht hier jede davon nebeneinander — die
 * Suche braucht dann nur noch zu prüfen, ob das Getippte vorkommt.
 */
export function dateHaystack(key: ISODate): string {
  const d = parseKey(key)
  const day = d.getDate()
  const month = d.getMonth() + 1
  const pad = (n: number) => String(n).padStart(2, '0')
  return [
    key,
    `${day}.${month}.${d.getFullYear()}`,
    `${pad(day)}.${pad(month)}.${d.getFullYear()}`,
    `${pad(day)}.${pad(month)}.${String(d.getFullYear()).slice(2)}`,
    formatDateLong(key),
    MONTHS_LONG[d.getMonth()],
    WEEKDAYS_LONG[weekdayIndex(key)],
  ].join(' ')
}

const MONTHS_LONG = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
] as const

const WEEKDAYS_LONG = [
  'Montag',
  'Dienstag',
  'Mittwoch',
  'Donnerstag',
  'Freitag',
  'Samstag',
  'Sonntag',
] as const
