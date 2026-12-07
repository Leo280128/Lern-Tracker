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
