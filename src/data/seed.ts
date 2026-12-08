import type { LocalSession, LocalSettings, LocalSubject, TimerSnapshot } from './types'
import { nowStamp } from './ids'

/**
 * Vorbelegung beim allerersten Start — in den Einstellungen frei änderbar.
 *
 * Die IDs sind fest verdrahtet und nicht zufällig. Sollte die Erstbelegung
 * je ein zweites Mal laufen — etwa weil die Datenbank für einen Moment leer
 * aussah —, schreibt sie dann dieselben vier Zeilen erneut und überschreibt
 * sie, statt vier Dubletten anzulegen. Die Zufalls-ID von früher hat genau
 * das zugelassen.
 */
const START_SUBJECTS: { id: string; name: string; color_slot: number }[] = [
  { id: 'a1000000-0000-4000-8000-000000000001', name: 'Mathe', color_slot: 1 },
  { id: 'a1000000-0000-4000-8000-000000000002', name: 'Bio', color_slot: 3 },
  { id: 'a1000000-0000-4000-8000-000000000003', name: 'Englisch', color_slot: 2 },
  { id: 'a1000000-0000-4000-8000-000000000004', name: 'Erdkunde', color_slot: 4 },
]

export const DEFAULT_DAILY_GOAL = 90
export const DAYS_PER_WEEK = 7
export const DEFAULT_WEEKLY_GOAL = 180

export function seedSubjects(): LocalSubject[] {
  const now = nowStamp()
  return START_SUBJECTS.map((s, index) => ({
    id: s.id,
    name: s.name,
    color_slot: s.color_slot,
    weekly_goal_minutes: DEFAULT_WEEKLY_GOAL,
    sort_order: index,
    archived: false,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  }))
}

export function defaultSettings(): LocalSettings {
  return {
    id: 'singleton',
    display_name: '',
    daily_goals: Array.from({ length: DAYS_PER_WEEK }, () => DEFAULT_DAILY_GOAL),
    timer: null,
    pomodoro_work: 25,
    pomodoro_break: 5,
    pomodoro_long_break: 15,
    pomodoro_cycle: 4,
    theme: 'system',
    updated_at: nowStamp(),
    dirty: 1,
  }
}

/**
 * Eine gespeicherte Einstellungszeile auf den heutigen Stand bringen: fehlende
 * Felder aus den Standardwerten ergänzen und das frühere einzelne Tagesziel
 * auf die sieben Wochentage übertragen. Ohne diesen Schritt stünde nach dem
 * Update plötzlich der Standardwert da statt des selbst gesetzten Ziels.
 *
 * Die Zeile kommt aus der lokalen Datenbank, aus einer Importdatei oder vom
 * Server — in keinem der drei Fälle ist ihre Form garantiert, deshalb der
 * lose Eingabetyp.
 */
export function normalizeSettings(input: object): LocalSettings {
  // Schnittstellentypen haben keine Indexsignatur — deshalb hier einmal
  // breit annehmen und drinnen Feld für Feld prüfen.
  const row = input as Record<string, unknown>
  const base = defaultSettings()

  let goals: number[] | null = Array.isArray(row.daily_goals)
    ? (row.daily_goals as unknown[]).map(clampGoal)
    : null

  // Frühere Fassungen kannten nur ein Ziel für alle Tage.
  if (!goals && typeof row.daily_goal_minutes === 'number') {
    const legacy = clampGoal(row.daily_goal_minutes)
    goals = Array.from({ length: DAYS_PER_WEEK }, () => legacy)
  }

  const source = goals ?? base.daily_goals
  const { daily_goal_minutes: _legacy, ...rest } = row

  return {
    ...base,
    ...(rest as Partial<LocalSettings>),
    id: 'singleton',
    daily_goals: Array.from({ length: DAYS_PER_WEEK }, (_, index) => clampGoal(source[index])),
    timer: asTimer(row.timer),
  }
}

/**
 * Der Timer kommt als freies JSON vom Server. Eine halb gefüllte Zeile wäre
 * schlimmer als gar keine — sie zeigte eine Restzeit, die es nicht gibt.
 */
function asTimer(value: unknown): TimerSnapshot | null {
  if (!value || typeof value !== 'object') return null
  const t = value as Record<string, unknown>
  if (typeof t.subjectId !== 'string') return null
  if (t.phase !== 'work' && t.phase !== 'break' && t.phase !== 'long') return null
  if (typeof t.segmentStart !== 'number' || typeof t.workMs !== 'number') return null
  if (typeof t.phaseMs !== 'number') return null

  return {
    subjectId: t.subjectId,
    phase: t.phase,
    running: t.running === true,
    segmentStart: t.segmentStart,
    workMs: Math.max(0, t.workMs),
    phaseMs: Math.max(0, t.phaseMs),
    completedBlocks: typeof t.completedBlocks === 'number' ? Math.max(0, t.completedBlocks) : 0,
    pomodoro: t.pomodoro !== false,
  }
}

function clampGoal(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.round(value)
}

export const NO_SESSIONS: LocalSession[] = []
