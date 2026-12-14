import type { EventKind, ISODate, LocalEvent, Timestamp } from '../data/types'
import { addDays, dateKey } from './date'

/**
 * Die Liste der Kalender lesen. Ohne diese Erlaubnis weiß die App nicht,
 * welche Kalender es überhaupt gibt.
 */
export const READ_SCOPE = 'https://www.googleapis.com/auth/calendar.readonly'

/**
 * Termine anlegen, ändern und löschen — aber nur Termine. Kalender selbst
 * kann die App damit nicht anfassen, und das soll auch so bleiben.
 */
export const WRITE_SCOPE = 'https://www.googleapis.com/auth/calendar.events'

/** Beide zusammen, so wie Google sie erwartet. */
export const GOOGLE_SCOPES = `${READ_SCOPE} ${WRITE_SCOPE}`

/** Darf in diesen Kalender geschrieben werden? */
export function writable(calendar: GoogleCalendar): boolean {
  return calendar.accessRole === 'owner' || calendar.accessRole === 'writer'
}

/** Ein Kalender aus der Liste des Kontos. */
export interface GoogleCalendar {
  id: string
  summary: string
  primary?: boolean
  /** 'owner' | 'writer' | 'reader' | 'freeBusyReader' — nur zur Anzeige. */
  accessRole?: string
}

/** Entweder `date` (ganztägig) oder `dateTime` (mit Uhrzeit). */
export interface GoogleWhen {
  date?: string
  dateTime?: string
}

/** Die Felder eines Termins, die hier gebraucht werden. */
export interface GoogleEvent {
  id: string
  status?: string
  summary?: string
  description?: string
  location?: string
  start?: GoogleWhen
  end?: GoogleWhen
}

/* ---------------------------------------------------------------------
   Feste IDs — damit zwei Geräte denselben Termin meinen.
   ------------------------------------------------------------------ */

function fnv1a(text: string, basis: number): number {
  let hash = basis >>> 0
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash >>> 0
}

/** Vier verschiedene Startwerte für die vier Viertel der UUID. */
const BASIS = [0x811c9dc5, 0x5bf3c1a7, 0x27d4eb2f, 0x165667b1]

/**
 * Die lokale ID eines fremden Termins, aus Kalender und Termin-ID gerechnet.
 *
 * Warum nicht einfach eine Zufalls-ID: iPad und iMac holen denselben Termin
 * unabhängig voneinander. Mit Zufalls-IDs stünde er nach dem Sync zweimal im
 * Kalender. So kommen beide auf dieselbe Zeile und der Abgleich faltet sie
 * zusammen.
 *
 * Die Form ist eine UUID der Version 4, weil `events.id` in Postgres eine
 * `uuid`-Spalte ist. Es ist keine zufällige: sie ist gerechnet und soll nur
 * eindeutig sein, nicht unvorhersehbar.
 */
export function stableEventId(calendarId: string, eventId: string): string {
  const key = `google|${calendarId}|${eventId}`
  const hex = BASIS.map((basis, index) =>
    fnv1a(`${index}:${key}`, basis).toString(16).padStart(8, '0'),
  ).join('')

  // Version (4) und Variante (8–b) an ihre Plätze, sonst ist es keine UUID.
  const variant = ((parseInt(hex.slice(16, 17), 16) & 0x3) | 0x8).toString(16)
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    `4${hex.slice(13, 16)}`,
    `${variant}${hex.slice(17, 20)}`,
    hex.slice(20, 32),
  ].join('-')
}

/* ---------------------------------------------------------------------
   Übersetzung Google → Lern-Tracker.
   ------------------------------------------------------------------ */

const EXAM = /(klausur|schulaufgabe|pr(ü|ue)fung|examen|exam|\bka\b|\btest\b|\babi)/i
const DEADLINE = /(abgabe|deadline|frist|einreichen|f(ä|ae)llig)/i

/**
 * Rät die Art aus dem Titel. Google kennt keine Prüfungen, nur Termine —
 * und eine Klausur soll im Kalender trotzdem rot sein.
 *
 * Geraten wird nur beim ersten Holen. Wer die Art danach selbst ändert,
 * behält sie (siehe `planImport`).
 */
export function guessKind(title: string): EventKind {
  if (EXAM.test(title)) return 'exam'
  if (DEADLINE.test(title)) return 'deadline'
  return 'other'
}

function clock(date: Date): string {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
}

interface When {
  date: ISODate
  start: string | null
  end: string | null
}

/**
 * Tag und Uhrzeit, in der Zeitzone des Geräts.
 *
 * Ein Termin, der über Mitternacht geht, bekommt keine Endzeit: hier hat
 * jeder Termin genau einen Tag, und „bis 02:00“ am selben Tag wäre gelogen.
 */
function readWhen(event: GoogleEvent): When | null {
  const from = event.start
  if (from?.dateTime) {
    const begin = new Date(from.dateTime)
    if (Number.isNaN(begin.getTime())) return null
    const date = dateKey(begin)
    const until = event.end?.dateTime ? new Date(event.end.dateTime) : null
    const end = until && !Number.isNaN(until.getTime()) && dateKey(until) === date ? clock(until) : null
    return { date, start: clock(begin), end }
  }
  // Ganztägig. Googles `end.date` ist der Tag danach und interessiert nicht:
  // mehrtägige Termine stehen hier an ihrem ersten Tag.
  if (from?.date) return { date: from.date, start: null, end: null }
  return null
}

/** Ein Google-Termin als lokale Zeile. `null`, wenn er keinen Tag hat. */
export function mapGoogleEvent(
  event: GoogleEvent,
  calendarId: string,
  now: Timestamp,
): LocalEvent | null {
  const when = readWhen(event)
  if (!when) return null
  const title = (event.summary ?? '').trim()
  return {
    id: stableEventId(calendarId, event.id),
    title: title || '(ohne Titel)',
    date: when.date,
    start_time: when.start,
    end_time: when.end,
    kind: guessKind(title),
    subject_id: null,
    location: (event.location ?? '').trim(),
    // Beschreibungen können lang sein; im Kalender steht ohnehin nur der Anfang.
    note: (event.description ?? '').trim().slice(0, 1000),
    source: 'google',
    external_id: event.id,
    external_calendar: calendarId,
    created_at: now,
    updated_at: now,
    deleted_at: event.status === 'cancelled' ? now : null,
    dirty: 1,
  }
}

/* ---------------------------------------------------------------------
   Abgleich mit dem Bestand.
   ------------------------------------------------------------------ */

export interface ImportWindow {
  from: ISODate
  to: ISODate
}

export interface ImportPlan {
  /** Die Zeilen, die geschrieben werden müssen. Leer heißt: nichts zu tun. */
  rows: LocalEvent[]
  added: number
  changed: number
  removed: number
}

/** Was aus Google kommt. Alles andere gehört dem Nutzer. */
const FROM_GOOGLE = ['title', 'date', 'start_time', 'end_time', 'location', 'note'] as const

function differs(before: LocalEvent, after: LocalEvent): boolean {
  if ((before.deleted_at === null) !== (after.deleted_at === null)) return true
  return FROM_GOOGLE.some((field) => before[field] !== after[field])
}

/**
 * Vergleicht den frisch geholten Stand mit dem, was schon da ist, und sagt,
 * was geschrieben werden muss.
 *
 * Drei Regeln halten den Frieden zwischen beiden Seiten:
 *
 * - Selbst eingetragene Termine (`source: 'local'`) werden nie angefasst.
 * - Art und Fach bleiben, wie sie hier stehen. Wer eine Klausur einem Fach
 *   zuordnet, soll das nicht beim nächsten Holen wieder verlieren.
 * - Ein hier weggeworfener Termin bleibt weg, auch wenn er in Google noch
 *   steht. Löschen heißt „will ich nicht sehen“, nicht „hol ihn nochmal“.
 *
 * Was im Zeitfenster lag und jetzt fehlt, wurde drüben gelöscht und bekommt
 * hier einen Löschstempel.
 */
export function planImport(
  existing: LocalEvent[],
  incoming: LocalEvent[],
  calendars: string[],
  window: ImportWindow,
  now: Timestamp,
): ImportPlan {
  const byId = new Map(existing.map((row) => [row.id, row]))

  // Zweiter Weg zur vorhandenen Zeile: der Schlüssel beim Anbieter. Ein hier
  // angelegter und nach Google geschobener Termin behält seine eigene ID —
  // über sie findet ihn das Holen nicht, über Kalender und Termin-ID schon.
  // Ohne diesen Weg stünde er nach dem nächsten Holen zweimal da.
  const byExternal = new Map(
    existing
      .filter((row) => row.external_id && row.external_calendar)
      .map((row) => [`${row.external_calendar}|${row.external_id}`, row] as const),
  )

  const seen = new Set<string>()
  const rows: LocalEvent[] = []
  let added = 0
  let changed = 0
  let removed = 0

  for (const row of incoming) {
    const before = byExternal.get(`${row.external_calendar}|${row.external_id}`) ?? byId.get(row.id)
    seen.add(before?.id ?? row.id)

    if (!before) {
      // Ein abgesagter Termin, den es hier nie gab, braucht keine Leiche.
      if (row.deleted_at) continue
      rows.push(row)
      added += 1
      continue
    }

    if (before.source === 'local') continue

    const after: LocalEvent = {
      ...row,
      id: before.id,
      kind: before.kind,
      subject_id: before.subject_id,
      created_at: before.created_at,
      deleted_at: before.deleted_at ?? row.deleted_at,
    }
    if (!differs(before, after)) continue
    rows.push({ ...after, updated_at: now, dirty: 1 })
    changed += 1
  }

  for (const row of existing) {
    if (row.source !== 'google' || row.deleted_at) continue
    if (!row.external_calendar || !calendars.includes(row.external_calendar)) continue
    if (row.date < window.from || row.date > window.to) continue
    if (seen.has(row.id)) continue
    rows.push({ ...row, deleted_at: now, updated_at: now, dirty: 1 })
    removed += 1
  }

  return { rows, added, changed, removed }
}

/* ---------------------------------------------------------------------
   Übersetzung Lern-Tracker → Google, für den Weg nach draußen.
   ------------------------------------------------------------------ */

/** Ein Termin so, wie Google ihn annimmt. */
export interface GooglePayload {
  summary: string
  location: string
  description: string
  start: GoogleWhen & { timeZone?: string }
  end: GoogleWhen & { timeZone?: string }
}

/** Wie lange ein Termin ohne Endzeit dauert. */
const DEFAULT_MINUTES = 60

function toMinutes(clock: string): number {
  const [hours, minutes] = clock.split(':')
  return Number(hours) * 60 + Number(minutes)
}

function fromMinutes(date: ISODate, minutes: number): { date: ISODate; clock: string } {
  const days = Math.floor(minutes / (24 * 60))
  const rest = minutes - days * 24 * 60
  const clock = `${String(Math.floor(rest / 60)).padStart(2, '0')}:${String(rest % 60).padStart(2, '0')}`
  return { date: days === 0 ? date : addDays(date, days), clock }
}

/**
 * Ein Termin dieser App als Google-Termin.
 *
 * Google will immer ein Ende. Ohne Endzeit bekommt der Termin eine Stunde;
 * geht er dabei über Mitternacht, wandert das Ende auf den nächsten Tag.
 * Bei einem ganztägigen Termin ist `end.date` der Tag *danach* — so zählt
 * Google, nicht wir.
 */
export function toGooglePayload(event: LocalEvent, timeZone: string): GooglePayload {
  const base = {
    summary: event.title,
    location: event.location,
    description: event.note,
  }

  if (!event.start_time) {
    return { ...base, start: { date: event.date }, end: { date: addDays(event.date, 1) } }
  }

  const begin = toMinutes(event.start_time)
  const finish = event.end_time ? toMinutes(event.end_time) : begin + DEFAULT_MINUTES
  const end = fromMinutes(event.date, finish > begin ? finish : begin + DEFAULT_MINUTES)

  return {
    ...base,
    start: { dateTime: `${event.date}T${event.start_time}:00`, timeZone },
    end: { dateTime: `${end.date}T${end.clock}:00`, timeZone },
  }
}

/* ---------------------------------------------------------------------
   Das Postfach — was noch nach Google muss.
   ------------------------------------------------------------------ */

export type OutboxOp = 'create' | 'update' | 'delete'

export interface OutboxEntry {
  id: string
  op: OutboxOp
}

/**
 * Was aus einem schon wartenden Auftrag wird, wenn derselbe Termin noch
 * einmal angefasst wird. `null` heißt: streichen.
 *
 * Der wichtige Fall ist der letzte: Wer einen Termin anlegt und ihn wieder
 * wegwirft, bevor Google ihn je gesehen hat, soll drüben nichts auslösen.
 */
export function mergeOp(before: OutboxOp | undefined, next: OutboxOp): OutboxOp | null {
  if (!before) return next
  if (before === 'delete') return 'delete'
  if (next === 'delete') return before === 'create' ? null : 'delete'
  return before
}

/** Trägt einen Auftrag ins Postfach ein. Gibt die neue Liste zurück. */
export function enqueue(outbox: OutboxEntry[], id: string, op: OutboxOp): OutboxEntry[] {
  const before = outbox.find((entry) => entry.id === id)?.op
  const merged = mergeOp(before, op)
  const rest = outbox.filter((entry) => entry.id !== id)
  return merged ? [...rest, { id, op: merged }] : rest
}
