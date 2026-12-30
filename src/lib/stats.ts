import type { ISODate, Session, Subject } from '../data/types'
import {
  addDays,
  diffDays,
  isoWeek,
  rangeKeys,
  startOfMonth,
  startOfWeek,
  todayKey,
  weekdayIndex,
} from './date'

/** Minimalform, mit der alle Auswertungen arbeiten. */
export interface SessionLike {
  subject_id: string
  date: ISODate
  minutes: number
  focus: number | null
}

export interface DayPoint {
  date: ISODate
  minutes: number
}

export interface Bucket {
  /** Schlüssel des ersten Tages im Eimer. */
  key: ISODate
  label: string
  minutes: number
  days: number
}

export type Granularity = 'day' | 'week' | 'month'

export interface SubjectStat {
  subject: Subject
  minutes: number
  sessions: number
  /** Anteil an der Gesamtzeit des Zeitraums, 0–1. */
  share: number
  /** Soll für den Zeitraum, aus dem Wochenziel hochgerechnet. */
  goalMinutes: number
  focusAverage: number | null
  lastDate: ISODate | null
  /** Tage seit der letzten Session; null, wenn noch nie gelernt. */
  daysSince: number | null
}

export interface StreakInfo {
  /** Aktuelle Serie erreichter Tagesziele. */
  current: number
  longest: number
  todayReached: boolean
  /** Tage im Zeitraum, die für die Serie zählen — ausgeglichene eingerechnet. */
  reachedInRange: number
  /** Davon solche, die erst durch Vor- oder Nacharbeit gerettet wurden. */
  rescuedInRange: number
  /**
   * Minuten, die gestern fehlen und sich heute noch nachholen lassen —
   * zusätzlich zum heutigen Ziel. Null, wenn gestern zählt oder nichts mehr
   * zu retten ist.
   */
  makeUpMinutes: number | null
}

export interface Projection {
  minutes: number
  goalMinutes: number
  remainingMinutes: number
  daysElapsed: number
  daysRemaining: number
  /** Minuten pro verbleibendem Tag, um das Ziel noch zu schaffen. */
  perRemainingDay: number
  /** Hochrechnung auf das Periodenende beim bisherigen Schnitt. */
  projected: number
  onTrack: boolean
}

export interface Records {
  bestDay: DayPoint | null
  bestWeek: { key: ISODate; minutes: number } | null
  longestSession: number
  bestStreak: number
}

/* ------------------------------------------------------------------ */

export function inRange(session: SessionLike, from: ISODate, to: ISODate): boolean {
  return session.date >= from && session.date <= to
}

export function filterRange<T extends SessionLike>(sessions: T[], from: ISODate, to: ISODate): T[] {
  return sessions.filter((s) => inRange(s, from, to))
}

/** Summiert alles, was Minuten trägt — Sessions wie aggregierte Tagespunkte. */
/**
 * Die Einträge plus den laufenden Timer-Block.
 *
 * Alles, was einen Stand zeigt — Tagesziel, Wochensumme, Serie, Diagramme —,
 * rechnet damit; wer einzelne Einträge auflistet oder bearbeitet, nimmt die
 * gespeicherten. Läuft nichts, kommt die Liste unverändert zurück, damit
 * Memos nicht grundlos neu rechnen.
 */
export function withRunning(sessions: SessionLike[], running: SessionLike | null): SessionLike[] {
  return running ? [...sessions, running] : sessions
}

export function sumMinutes(items: { minutes: number }[]): number {
  let total = 0
  for (const item of items) total += item.minutes
  return total
}

/** Tagesreihe ohne Lücken — fehlende Tage stehen als 0 drin. */
export function dailySeries(sessions: SessionLike[], from: ISODate, to: ISODate): DayPoint[] {
  const totals = new Map<ISODate, number>()
  for (const s of sessions) {
    if (!inRange(s, from, to)) continue
    totals.set(s.date, (totals.get(s.date) ?? 0) + s.minutes)
  }
  return rangeKeys(from, to).map((date) => ({ date, minutes: totals.get(date) ?? 0 }))
}

/**
 * Diese Woche bis heute gegen die Vorwoche bis zum selben Wochentag. Gegen
 * die ganze Vorwoche läge man montags immer weit hinten.
 */
export function weekPace(
  sessions: SessionLike[],
  today: ISODate,
): { current: number; previous: number; delta: number } {
  const from = startOfWeek(today)
  const current = sumMinutes(filterRange(sessions, from, today))
  const previous = sumMinutes(filterRange(sessions, addDays(from, -7), addDays(today, -7)))
  return { current, previous, delta: current - previous }
}

/** Wählt die Auflösung, bei der die Balken noch lesbar bleiben. */
export function pickGranularity(from: ISODate, to: ISODate): Granularity {
  const days = diffDays(from, to) + 1
  if (days <= 62) return 'day'
  if (days <= 400) return 'week'
  return 'month'
}

export function bucketSeries(points: DayPoint[], granularity: Granularity): Bucket[] {
  if (granularity === 'day') {
    return points.map((p) => ({ key: p.date, label: p.date.slice(8), minutes: p.minutes, days: 1 }))
  }

  const buckets = new Map<ISODate, Bucket>()
  for (const point of points) {
    const key = granularity === 'week' ? startOfWeek(point.date) : startOfMonth(point.date)
    const existing = buckets.get(key)
    if (existing) {
      existing.minutes += point.minutes
      existing.days += 1
    } else {
      buckets.set(key, {
        key,
        label: granularity === 'week' ? `KW ${isoWeek(key).week}` : key.slice(0, 7),
        minutes: point.minutes,
        days: 1,
      })
    }
  }
  return [...buckets.values()].sort((a, b) => a.key.localeCompare(b.key))
}

/**
 * Gleitender Durchschnitt über `window` Tage. Die ersten Tage bleiben null,
 * solange das Fenster noch nicht voll ist — sonst täuscht die Kurve am Anfang
 * einen Einbruch vor.
 */
export function movingAverage(points: DayPoint[], window = 7): (number | null)[] {
  const out: (number | null)[] = []
  let sum = 0
  for (let i = 0; i < points.length; i++) {
    sum += points[i]?.minutes ?? 0
    if (i >= window) sum -= points[i - window]?.minutes ?? 0
    out.push(i >= window - 1 ? sum / window : null)
  }
  return out
}

export function activeDays(points: DayPoint[]): number {
  return points.filter((p) => p.minutes > 0).length
}

/* ------------------------------------------------------------------ */

export function subjectBreakdown(
  sessions: SessionLike[],
  subjects: Subject[],
  from: ISODate,
  to: ISODate,
  today: ISODate = todayKey(),
): SubjectStat[] {
  const days = Math.max(1, diffDays(from, to) + 1)
  const agg = new Map<string, { minutes: number; sessions: number; focusSum: number; focusCount: number }>()
  let total = 0

  for (const s of sessions) {
    if (!inRange(s, from, to)) continue
    const entry = agg.get(s.subject_id) ?? { minutes: 0, sessions: 0, focusSum: 0, focusCount: 0 }
    entry.minutes += s.minutes
    entry.sessions += 1
    if (s.focus != null) {
      entry.focusSum += s.focus
      entry.focusCount += 1
    }
    agg.set(s.subject_id, entry)
    total += s.minutes
  }

  // Letzte Session je Fach über den gesamten Datenbestand, nicht nur im Zeitraum.
  const lastDate = new Map<string, ISODate>()
  for (const s of sessions) {
    if (s.minutes <= 0) continue
    const prev = lastDate.get(s.subject_id)
    if (!prev || s.date > prev) lastDate.set(s.subject_id, s.date)
  }

  return subjects
    .map((subject) => {
      const entry = agg.get(subject.id)
      const last = lastDate.get(subject.id) ?? null
      return {
        subject,
        minutes: entry?.minutes ?? 0,
        sessions: entry?.sessions ?? 0,
        share: total > 0 ? (entry?.minutes ?? 0) / total : 0,
        goalMinutes: Math.round((subject.weekly_goal_minutes / 7) * days),
        focusAverage: entry && entry.focusCount > 0 ? entry.focusSum / entry.focusCount : null,
        lastDate: last,
        daysSince: last ? diffDays(last, today) : null,
      }
    })
    .sort((a, b) => b.minutes - a.minutes || a.subject.name.localeCompare(b.subject.name, 'de'))
}

/* ------------------------------------------------------------------ */

/**
 * Serie erreichter Tagesziele.
 *
 * Grundregel: Ein Tag zählt, wenn die Summe seiner Sessions das Tagesziel
 * erreicht. Der heutige Tag bricht die Serie nicht ab, solange er noch läuft.
 *
 * Ausgleichsregel: Ein verfehlter Tag ist gerettet, wenn der Tag unmittelbar
 * davor oder danach den Fehlbetrag **zusätzlich zum eigenen Ziel** geschafft
 * hat. Fehlen am Montag 30 Minuten, muss der Dienstag sein eigenes Ziel plus
 * diese 30 Minuten erreichen.
 *
 * Ein Überschuss wird dabei nur einmal ausgegeben: Ein einzelner starker Tag
 * kann nicht gleichzeitig den Tag davor und den danach retten, sonst ließe
 * sich eine beliebig lange Serie aus einem einzigen langen Nachmittag bauen.
 * Vergeben wird in zeitlicher Reihenfolge, und der frühere Nachbar zuerst.
 *
 * Ein Tag ohne Ziel (0 Minuten) zählt wie bisher nicht und lässt sich auch
 * nicht ausgleichen — es gibt nichts auszugleichen.
 */
export function goalStreak(
  sessions: SessionLike[],
  goalFor: (date: ISODate) => number,
  today: ISODate = todayKey(),
  range?: { from: ISODate; to: ISODate },
): StreakInfo {
  const totals = new Map<ISODate, number>()
  let earliest: ISODate | null = null
  for (const s of sessions) {
    totals.set(s.date, (totals.get(s.date) ?? 0) + s.minutes)
    if (!earliest || s.date < earliest) earliest = s.date
  }

  const first = earliest && earliest < today ? earliest : today
  const days = rangeKeys(first, today)

  const met = new Map<ISODate, boolean>()
  const spare = new Map<ISODate, number>()
  const missing = new Map<ISODate, number>()
  for (const date of days) {
    const goal = goalFor(date)
    const total = totals.get(date) ?? 0
    const ok = goal > 0 && total >= goal
    met.set(date, ok)
    spare.set(date, ok ? total - goal : 0)
    missing.set(date, goal > 0 && !ok ? goal - total : 0)
  }

  // Fehlbeträge aus den Nachbartagen decken, chronologisch und ohne
  // Doppelverwendung: Was hier abgezogen wird, steht später nicht mehr bereit.
  const rescued = new Set<ISODate>()
  for (const date of days) {
    const need = missing.get(date) ?? 0
    if (need <= 0) continue
    for (const neighbour of [addDays(date, -1), addDays(date, 1)]) {
      const available = spare.get(neighbour) ?? 0
      if (available >= need) {
        spare.set(neighbour, available - need)
        rescued.add(date)
        break
      }
    }
  }

  const counts = (date: ISODate) => (met.get(date) ?? false) || rescued.has(date)
  const todayReached = met.get(today) ?? false

  // Was gestern fehlt, lässt sich heute noch aufholen — solange der Tag läuft.
  const yesterday = addDays(today, -1)
  const openYesterday = missing.get(yesterday) ?? 0
  const makeUpMinutes = openYesterday > 0 && !counts(yesterday) ? openYesterday : null

  let current = 0
  let cursor = counts(today) ? today : addDays(today, -1)
  while (counts(cursor)) {
    current += 1
    cursor = addDays(cursor, -1)
  }

  let longest = 0
  let run = 0
  for (const date of days) {
    if (counts(date)) {
      run += 1
      longest = Math.max(longest, run)
    } else {
      run = 0
    }
  }

  let reachedInRange = 0
  let rescuedInRange = 0
  if (range) {
    for (const date of rangeKeys(range.from, range.to)) {
      if (!counts(date)) continue
      reachedInRange += 1
      if (rescued.has(date)) rescuedInRange += 1
    }
  }

  return {
    current,
    longest: Math.max(longest, current),
    todayReached,
    reachedInRange,
    rescuedInRange,
    makeUpMinutes,
  }
}

/* ------------------------------------------------------------------ */

/** Soll-Ist-Hochrechnung für einen laufenden Zeitraum. */
export function projection(
  points: DayPoint[],
  goalMinutes: number,
  today: ISODate = todayKey(),
): Projection {
  const minutes = points.reduce((sum, p) => sum + p.minutes, 0)
  const total = points.length
  const first = points[0]?.date
  const last = points[total - 1]?.date

  let daysElapsed = total
  if (first && last) {
    if (today < first) daysElapsed = 0
    else if (today < last) daysElapsed = diffDays(first, today) + 1
  }
  daysElapsed = Math.min(Math.max(daysElapsed, 0), total)
  const daysRemaining = Math.max(0, total - daysElapsed)

  const remainingMinutes = Math.max(0, goalMinutes - minutes)
  const perDaySoFar = daysElapsed > 0 ? minutes / daysElapsed : 0

  return {
    minutes,
    goalMinutes,
    remainingMinutes,
    daysElapsed,
    daysRemaining,
    perRemainingDay: daysRemaining > 0 ? Math.ceil(remainingMinutes / daysRemaining) : remainingMinutes,
    projected: Math.round(minutes + perDaySoFar * daysRemaining),
    onTrack: goalMinutes <= 0 ? true : minutes + perDaySoFar * daysRemaining >= goalMinutes,
  }
}

/* ------------------------------------------------------------------ */

export function records(
  sessions: Session[],
  goalFor: (date: ISODate) => number,
  today: ISODate = todayKey(),
): Records {
  const totals = new Map<ISODate, number>()
  const weeks = new Map<ISODate, number>()
  let longestSession = 0

  for (const s of sessions) {
    totals.set(s.date, (totals.get(s.date) ?? 0) + s.minutes)
    const week = startOfWeek(s.date)
    weeks.set(week, (weeks.get(week) ?? 0) + s.minutes)
    longestSession = Math.max(longestSession, s.minutes)
  }

  let bestDay: DayPoint | null = null
  for (const [date, minutes] of totals) {
    if (!bestDay || minutes > bestDay.minutes) bestDay = { date, minutes }
  }

  let bestWeek: { key: ISODate; minutes: number } | null = null
  for (const [key, minutes] of weeks) {
    if (!bestWeek || minutes > bestWeek.minutes) bestWeek = { key, minutes }
  }

  return {
    bestDay,
    bestWeek,
    longestSession,
    bestStreak: goalStreak(sessions, goalFor, today).longest,
  }
}

/* ------------------------------------------------------------------ */

/**
 * Das Tagesziel für ein Datum. Die sieben Werte stehen in Wochenreihenfolge,
 * Montag zuerst — genau wie weekdayIndex zählt.
 */
export function goalForDate(goals: number[], date: ISODate): number {
  return goals[weekdayIndex(date)] ?? 0
}

/** Summe der sieben Tagesziele: das Wochenziel. */
export function weekGoal(goals: number[]): number {
  return goals.reduce((sum, value) => sum + value, 0)
}

/** Sind alle sieben Tage gleich? Dann darf ein Diagramm eine feste Ziellinie zeigen. */
export function hasUniformGoal(goals: number[]): boolean {
  return goals.every((value) => value === goals[0])
}
