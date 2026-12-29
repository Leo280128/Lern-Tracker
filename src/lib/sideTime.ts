import type { ISODate } from '../data/types'
import { addDays, rangeKeys, splitAtMidnight, startOfWeek } from './date'
import type { DayPoint } from './stats'

/**
 * Eine eigene Zeit neben dem Lernen.
 *
 * Sie hat einen änderbaren Namen, eine Stoppuhr und eine Liste. In
 * Lernzeit, Tagesziel, Serie und Statistik zählt sie nicht mit, und sie
 * bleibt auf diesem Gerät: kein Abgleich, kein Export.
 */
export interface SideEntry {
  id: string
  date: ISODate
  minutes: number
}

export interface SideTime {
  /** Leer heißt: nicht umbenannt, es gilt `SIDE_TITLE`. */
  name: string
  /** Seit wann die Stoppuhr läuft (epoch ms), null wenn sie steht. */
  startedAt: number | null
  entries: SideEntry[]
}

export const SIDE_EMPTY: SideTime = { name: '', startedAt: null, entries: [] }
export const SIDE_TITLE = 'Goon Zeit'
export const SIDE_NAME_MAX = 30

/** Was gespeichert war, kann alt oder beschädigt sein; Unlesbares fällt weg. */
export function normalizeSide(value: unknown): SideTime {
  const source = (value ?? {}) as Partial<SideTime>
  const entries = Array.isArray(source.entries) ? source.entries : []
  return {
    name: typeof source.name === 'string' ? source.name.trim().slice(0, SIDE_NAME_MAX) : '',
    startedAt:
      typeof source.startedAt === 'number' && Number.isFinite(source.startedAt)
        ? source.startedAt
        : null,
    entries: entries.filter(
      (e): e is SideEntry =>
        typeof e?.id === 'string' &&
        typeof e.date === 'string' &&
        /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
        typeof e.minutes === 'number' &&
        e.minutes > 0,
    ),
  }
}

/** Läuft sie schon, bleibt der erste Start gültig. */
export function startSide(side: SideTime, now: number): SideTime {
  return side.startedAt === null ? { ...side, startedAt: now } : side
}

export function runningSeconds(side: SideTime, now: number): number {
  return side.startedAt === null ? 0 : Math.max(0, (now - side.startedAt) / 1000)
}

/** Anhalten und eintragen; über Mitternacht bekommt jeder Tag sein Stück. */
export function stopSide(side: SideTime, now: number, newId: () => string): SideTime {
  if (side.startedAt === null) return side
  const minutes = Math.max(1, Math.round(runningSeconds(side, now) / 60))
  const parts = splitAtMidnight(new Date(side.startedAt).toISOString(), minutes)
  return {
    ...side,
    startedAt: null,
    entries: [
      ...side.entries,
      ...parts.map((part) => ({ id: newId(), date: part.date, minutes: part.minutes })),
    ],
  }
}

function sumBetween(side: SideTime, from: ISODate, to: ISODate): number {
  return side.entries
    .filter((e) => e.date >= from && e.date <= to)
    .reduce((sum, e) => sum + e.minutes, 0)
}

/** Die laufende Woche, Montag bis Sonntag, und die Summe der Woche davor. */
export function sideWeek(
  side: SideTime,
  today: ISODate,
): { points: DayPoint[]; total: number; previous: number } {
  const from = startOfWeek(today)
  const to = addDays(from, 6)
  return {
    points: rangeKeys(from, to).map((date) => ({ date, minutes: sumBetween(side, date, date) })),
    total: sumBetween(side, from, to),
    previous: sumBetween(side, addDays(from, -7), addDays(from, -1)),
  }
}
