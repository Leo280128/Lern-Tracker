/** Lokaler Kalendertag im Format YYYY-MM-DD. */
export type ISODate = string
/** Zeitstempel als ISO-8601-String in UTC. */
export type Timestamp = string

/** Felder, die jede synchronisierbare Zeile trägt. */
export interface Syncable {
  created_at: Timestamp
  updated_at: Timestamp
  /** Soft Delete: gesetzt heißt gelöscht, damit die Löschung syncen kann. */
  deleted_at: Timestamp | null
}

export interface Subject extends Syncable {
  id: string
  name: string
  /** Slot 1–8 aus der geprüften Palette (siehe lib/palette.ts). */
  color_slot: number
  weekly_goal_minutes: number
  sort_order: number
  archived: boolean
}

export type SessionSource = 'manual' | 'timer'

export interface Session extends Syncable {
  id: string
  subject_id: string
  date: ISODate
  minutes: number
  topic: string
  note: string
  /** Selbsteinschätzung 1–5, null wenn nicht bewertet. */
  focus: number | null
  source: SessionSource
  /** Nur bei Timer-Sessions gesetzt — Reserve für spätere Tageszeit-Analysen. */
  started_at: Timestamp | null
  ended_at: Timestamp | null
}

export type ThemeChoice = 'system' | 'light' | 'dark'

export type TimerPhase = 'work' | 'break' | 'long'

export interface PomodoroConfig {
  work: number
  break: number
  longBreak: number
  cycle: number
}

/**
 * Zustand des Timers. Liegt in den Einstellungen und läuft deshalb über den
 * Sync mit — beide Geräte rechnen aus denselben Zeitstempeln dieselbe
 * Restzeit aus, ohne dass jede Sekunde übertragen werden müsste.
 */
export interface TimerSnapshot {
  subjectId: string
  phase: TimerPhase
  running: boolean
  /** Zeitpunkt, seit dem die laufende Phase zählt (epoch ms). */
  segmentStart: number
  /** Bereits gezählte Arbeitszeit in Millisekunden. */
  workMs: number
  /** In der laufenden Phase bereits verstrichene Zeit, wenn pausiert. */
  phaseMs: number
  completedBlocks: number
  /** Mit Pomodoro-Phasen oder als durchlaufende Stoppuhr. */
  pomodoro: boolean
}

export interface Settings {
  id: 'singleton'
  /** Wird in der Begrüßung auf der Heute-Seite angezeigt. */
  display_name: string
  /** Tagesziel je Wochentag in Minuten, sieben Werte, Montag zuerst. */
  daily_goals: number[]
  /** Laufender Timer, auf beiden Geräten derselbe. Null heißt: keiner läuft. */
  timer: TimerSnapshot | null
  pomodoro_work: number
  pomodoro_break: number
  pomodoro_long_break: number
  /** Nach wie vielen Arbeitsblöcken die lange Pause kommt. */
  pomodoro_cycle: number
  theme: ThemeChoice
  updated_at: Timestamp
}

/** Lokale Zusatzfelder, die nie zum Server gehen. */
export interface LocalFlags {
  /** 1 = lokal geändert und noch nicht gepusht. */
  dirty: 0 | 1
}

export type LocalSubject = Subject & LocalFlags
export type LocalSession = Session & LocalFlags
export type LocalSettings = Settings & LocalFlags

/** Tabellen, die der Sync abdeckt. */
export type SyncTable = 'subjects' | 'sessions' | 'settings'

export interface ExportBundle {
  format: 'lern-tracker'
  version: 1
  exported_at: Timestamp
  subjects: Subject[]
  sessions: Session[]
  settings: Settings
}
