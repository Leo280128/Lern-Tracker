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

/* ---------------------------------------------------------------------
   Aufgaben — das Brett mit drei Spalten.
   ------------------------------------------------------------------ */

/** Offen, dran, erledigt. Mehr Zwischenstufen braucht Hausaufgabe nicht. */
export type TaskStatus = 'open' | 'doing' | 'done'
export type TaskPriority = 'low' | 'normal' | 'high'

export interface Task extends Syncable {
  id: string
  title: string
  /** Fach, falls zugeordnet — es gibt der Karte ihre Farbe. */
  subject_id: string | null
  status: TaskStatus
  priority: TaskPriority
  /** Fälliger Tag; null heißt: ohne Frist. */
  due: ISODate | null
  note: string
  /** Platz in der Spalte, kleiner steht weiter oben. */
  sort_order: number
  /** Wann sie erledigt wurde — für spätere Auswertungen. */
  done_at: Timestamp | null
}

/* ---------------------------------------------------------------------
   Termine — der Kalender.
   ------------------------------------------------------------------ */

export type EventKind = 'exam' | 'deadline' | 'lesson' | 'other'

/**
 * Woher ein Termin stammt. 'local' ist selbst eingetragen, alles andere
 * gehört einem fremden Kalender: der darf hier gelesen, aber nicht
 * umgeschrieben werden, sonst streiten beide Seiten über dieselbe Zeile.
 */
export type EventSource = 'local' | 'google'

export interface CalEvent extends Syncable {
  id: string
  title: string
  date: ISODate
  /** 'HH:MM' oder null für einen ganztägigen Termin. */
  start_time: string | null
  end_time: string | null
  kind: EventKind
  subject_id: string | null
  location: string
  note: string
  source: EventSource
  /** Schlüssel beim Anbieter, damit ein Abgleich die Zeile wiederfindet. */
  external_id: string | null
  /** Welcher Kalender dort — ein Konto hat oft mehrere. */
  external_calendar: string | null
}

export type ThemeChoice = 'system' | 'light' | 'dark'

/**
 * Zustand des Timers. Liegt in den Einstellungen und läuft deshalb über den
 * Sync mit — beide Geräte rechnen aus denselben Zeitstempeln dieselbe
 * Restzeit aus, ohne dass jede Sekunde übertragen werden müsste.
 *
 * Früher standen hier auch Phase, Blockzähler und ein Pomodoro-Schalter.
 * Ohne Pausen gibt es nur noch eine Uhr: die gezählte Lernzeit.
 */
export interface TimerSnapshot {
  /** Fach, falls schon gewählt. Null heißt: wird beim Eintragen bestimmt. */
  subjectId: string | null
  /** Blocklänge in Minuten; null heißt Stoppuhr, also ohne Ziel. */
  targetMinutes: number | null
  running: boolean
  /** Zeitpunkt, seit dem der laufende Abschnitt zählt (epoch ms). */
  segmentStart: number
  /** Gezählte Zeit aus bereits beendeten Abschnitten, in Millisekunden. */
  workMs: number
}

export interface Settings {
  id: 'singleton'
  /** Wird in der Begrüßung auf der Heute-Seite angezeigt. */
  display_name: string
  /** Tagesziel je Wochentag in Minuten, sieben Werte, Montag zuerst. */
  daily_goals: number[]
  /** Laufender Timer, auf beiden Geräten derselbe. Null heißt: keiner läuft. */
  timer: TimerSnapshot | null
  /** Länge eines Fokusblocks in Minuten. */
  pomodoro_work: number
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
export type LocalTask = Task & LocalFlags
export type LocalEvent = CalEvent & LocalFlags

/** Tabellen, die der Sync abdeckt. */
export type SyncTable = 'subjects' | 'sessions' | 'settings' | 'tasks' | 'events'

export interface ExportBundle {
  format: 'lern-tracker'
  /** 1 kannte nur Fächer, Einträge und Einstellungen. */
  version: 1 | 2
  exported_at: Timestamp
  subjects: Subject[]
  sessions: Session[]
  settings: Settings
  /** Fehlen in einer Datei der Fassung 1 — dann bleibt es beim Bestand. */
  tasks?: Task[]
  events?: CalEvent[]
}
