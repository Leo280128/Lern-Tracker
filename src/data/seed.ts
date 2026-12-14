import type {
  LocalSession,
  LocalSettings,
  LocalSubject,
  LocalTask,
  Settings,
  TimerSnapshot,
} from './types'
import { EPOCH } from './ids'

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

/** Die IDs der Startfächer — der Abgleich erkennt daran die Erstbelegung. */
export const SEED_SUBJECT_IDS: ReadonlySet<string> = new Set(START_SUBJECTS.map((s) => s.id))

/**
 * Aufgaben, die auf jedem Gerät von selbst auf dem Brett stehen.
 *
 * Anders als die Startfächer kommen sie nicht nur bei einer frischen
 * Installation: Der Store legt sie einmal je Gerät nach, auch wenn dort
 * schon Daten liegen. Feste IDs, damit beide Geräte dieselbe Karte
 * meinen und nicht zwei daraus werden.
 *
 * Wer eine davon wegwirft, behält sie los: Gelöschtes bleibt als Zeile
 * mit Löschstempel stehen, und was schon da ist, wird nicht noch einmal
 * angelegt.
 */
const STANDARD_TASKS: { id: string; title: string }[] = [
  { id: 'b1000000-0000-4000-8000-000000000001', title: 'Hypergamie bekämpfen!' },
]

/**
 * Hochzählen, wenn eine Aufgabe dazukommt — dann legt der nächste Start
 * die neuen nach. Schon Gelöschtes bleibt gelöscht.
 */
export const STANDARD_TASKS_VERSION = 1

/** Platz weit unten: Die Daueraufgabe soll den Tagesstoff nicht verdecken. */
const STANDARD_SORT = 10_000

export function seedTasks(): LocalTask[] {
  return STANDARD_TASKS.map((task, index) => ({
    id: task.id,
    title: task.title,
    subject_id: null,
    status: 'open' as const,
    priority: 'normal' as const,
    due: null,
    note: '',
    sort_order: STANDARD_SORT + index,
    done_at: null,
    created_at: EPOCH,
    updated_at: EPOCH,
    deleted_at: null,
    // Wie die Startfächer: ein Platzhalter, kein Eintrag des Nutzers. Sie
    // wird nie hochgeladen und verliert beim Abgleich gegen alles, was
    // wirklich jemand angefasst hat.
    dirty: 0 as const,
  }))
}

export const DEFAULT_DAILY_GOAL = 90
export const DAYS_PER_WEEK = 7
export const DEFAULT_WEEKLY_GOAL = 180

/**
 * Die Erstbelegung ist keine Eingabe des Nutzers, sondern ein Platzhalter.
 * Deshalb trägt sie den Zeitstempel EPOCH und gilt nicht als geändert:
 * Sie wird nie hochgeladen und verliert beim Abgleich gegen jede Zeile,
 * die wirklich jemand gesetzt hat. Vorher überschrieb ein Gerät mit leerer
 * Datenbank — nach einer Neuinstallation etwa — damit den echten Stand.
 */
export function seedSubjects(): LocalSubject[] {
  return START_SUBJECTS.map((s, index) => ({
    id: s.id,
    name: s.name,
    color_slot: s.color_slot,
    weekly_goal_minutes: DEFAULT_WEEKLY_GOAL,
    sort_order: index,
    archived: false,
    created_at: EPOCH,
    updated_at: EPOCH,
    deleted_at: null,
    dirty: 0,
  }))
}

/** Siehe `seedSubjects`: Platzhalter, kein eingestellter Wert. */
export function defaultSettings(): LocalSettings {
  return {
    id: 'singleton',
    display_name: '',
    daily_goals: Array.from({ length: DAYS_PER_WEEK }, () => DEFAULT_DAILY_GOAL),
    timer: null,
    pomodoro_work: 25,
    theme: 'system',
    updated_at: EPOCH,
    dirty: 0,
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
export function normalizeSettings(input: object, known?: Settings): LocalSettings {
  // Schnittstellentypen haben keine Indexsignatur — deshalb hier einmal
  // breit annehmen und drinnen Feld für Feld prüfen.
  const row = input as Record<string, unknown>
  // Was die Zeile nicht mitbringt, kommt aus dem bereits bekannten Stand —
  // und nur, wenn auch der fehlt, aus den Standardwerten. Sonst setzt eine
  // Zeile aus einer älteren Fassung überall wieder die Vorgabe ein.
  const base: LocalSettings = known
    ? { ...defaultSettings(), ...(known as Partial<LocalSettings>) }
    : defaultSettings()

  const incoming: number[] | null = Array.isArray(row.daily_goals)
    ? (row.daily_goals as unknown[]).map(clampGoal)
    : null

  // Ein bereits bekanntes Ziel je Wochentag wiegt schwerer als der alte
  // Einzelwert: eine Zeile ohne die Spalte `daily_goals` kann die sieben
  // Werte gar nicht ausdrücken und darf sie deshalb nicht überschreiben.
  const kept = known && Array.isArray(known.daily_goals) ? known.daily_goals.map(clampGoal) : null

  // Frühere Fassungen kannten nur ein Ziel für alle Tage.
  const legacy =
    typeof row.daily_goal_minutes === 'number'
      ? Array.from({ length: DAYS_PER_WEEK }, () => clampGoal(row.daily_goal_minutes))
      : null

  const source = incoming ?? kept ?? legacy ?? base.daily_goals
  const { daily_goal_minutes: _legacy, ...rest } = row

  return {
    ...base,
    ...(rest as Partial<LocalSettings>),
    id: 'singleton',
    daily_goals: Array.from({ length: DAYS_PER_WEEK }, (_, index) => clampGoal(source[index])),
    // `timer: null` heißt „gerade läuft keiner“. Fehlt das Feld ganz, weiß
    // die Zeile nichts über Timer — dann bleibt der bekannte stehen.
    timer: 'timer' in row ? asTimer(row.timer, base.pomodoro_work) : base.timer,
  }
}

/**
 * Der Timer kommt als freies JSON vom Server. Eine halb gefüllte Zeile wäre
 * schlimmer als gar keine — sie zeigte eine Restzeit, die es nicht gibt.
 */
function asTimer(value: unknown, fallbackTarget: number): TimerSnapshot | null {
  if (!value || typeof value !== 'object') return null
  const t = value as Record<string, unknown>
  if (typeof t.segmentStart !== 'number' || typeof t.workMs !== 'number') return null

  // Ein Stand aus der Zeit mit Pausen kann mitten in einer Pause stehen.
  // Dessen `segmentStart` zeigt dann in die Pause hinein — liefe er weiter,
  // zählte die Pause als Lernzeit. Also kommt er angehalten an: die
  // gezählte Zeit stimmt, weitergehen muss man selbst.
  const wasPausing = 'phase' in t && t.phase !== 'work'

  return {
    subjectId: typeof t.subjectId === 'string' && t.subjectId ? t.subjectId : null,
    // Ein Stand ohne Zielangabe stammt aus der Zeit, als es nur den
    // Countdown gab — dann gilt die eingestellte Blocklänge.
    targetMinutes:
      t.targetMinutes === null
        ? null
        : typeof t.targetMinutes === 'number'
          ? Math.max(1, Math.round(t.targetMinutes))
          : fallbackTarget,
    running: !wasPausing && t.running === true,
    segmentStart: wasPausing ? 0 : t.segmentStart,
    workMs: Math.max(0, t.workMs),
  }
}

function clampGoal(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 0
  return Math.round(value)
}

export const NO_SESSIONS: LocalSession[] = []
