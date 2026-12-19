import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { getMeta, putRows, readAll, readEvents, setMeta, wipeData, type AnyLocalRow } from './db'
import { planRepair } from './repair'
import { newId, nowStamp } from './ids'
import {
  defaultSettings,
  normalizeSettings,
  seedSubjects,
  seedTasks,
  STANDARD_TASKS_VERSION,
} from './seed'
import { emitLocalChange, onRemoteChange } from './bus'
import { nextFreeSlot } from '../lib/palette'
import { workMinutes } from '../lib/timer'
import { todayKey } from '../lib/date'
import { planMove, topOf } from '../lib/tasks'
import { planImport, toGooglePayload, type ImportWindow } from '../lib/google'
import { getGoogleConfig } from './google/config'
import { forget, readOutbox, remember } from './google/outbox'
import { canWrite, createEvent, hasToken, patchEvent, removeEvent, requestToken } from './google/api'
import {
  BACKGROUND_DEFAULTS,
  cleanColor,
  mergeBackground,
  normalizeBackground,
  normalizePresets,
  type BackgroundPreset,
  type BackgroundPatch,
  type BackgroundPrefs,
} from '../lib/background'
import {
  WEATHER_DEFAULTS,
  mergeWeather,
  normalizeWeather,
  type WeatherPrefs,
} from '../lib/weather'
import type { SessionLike } from '../lib/stats'
import type {
  CalEvent,
  EventKind,
  ExportBundle,
  LocalEvent,
  LocalSession,
  LocalSettings,
  LocalSubject,
  LocalTask,
  Session,
  Settings,
  Subject,
  Task,
  TaskPriority,
  TaskStatus,
  TimerSnapshot,
} from './types'

export interface SessionInput {
  subject_id: string
  date: string
  minutes: number
  topic?: string
  note?: string
  focus?: number | null
  source?: Session['source']
  started_at?: string | null
  ended_at?: string | null
}

export interface SubjectInput {
  name: string
  color_slot?: number
  weekly_goal_minutes?: number
}

export interface TaskInput {
  title: string
  subject_id?: string | null
  status?: TaskStatus
  priority?: TaskPriority
  due?: string | null
  note?: string
}

export interface EventInput {
  title: string
  date: string
  start_time?: string | null
  end_time?: string | null
  kind?: EventKind
  subject_id?: string | null
  location?: string
  note?: string
}

interface StoreState {
  ready: boolean
  subjects: LocalSubject[]
  sessions: LocalSession[]
  settings: LocalSettings
  tasks: LocalTask[]
  events: LocalEvent[]
  /** Der bewegte Hintergrund. Gehört dem Gerät, fährt nicht im Sync mit. */
  background: BackgroundPrefs
  /** Die Farbe des Verlaufs auf der Startseite. Ebenfalls Sache des Geräts. */
  graphColor: string
  /** Gemerkte Farbkombis des Hintergrunds, vier Plätze. Ebenfalls Sache des Geräts. */
  backgroundPresets: (BackgroundPreset | null)[]
  /** Der Ort für das Wetter. Gehört dem Gerät, fährt nicht im Sync mit. */
  weather: WeatherPrefs
}

/** Schlüssel im `meta`-Speicher für den Hintergrund dieses Geräts. */
const BACKGROUND_KEY = 'background'

/** Der Ort und die Wetter-Wahl dieses Geräts. */
const WEATHER_KEY = 'weather'

/** Schlüssel und Werksfarbe für die Linie auf der Startseite. */
const GRAPH_KEY = 'graphColor'
const PRESETS_KEY = 'backgroundPresets'
export const GRAPH_DEFAULT = '#2f7dff'

/** Merkt sich, welche Standardaufgaben dieses Gerät schon bekommen hat. */
const STANDARD_TASKS_KEY = 'standardTasks'

/**
 * Legt die Daueraufgaben an — einmal je Gerät, auch auf einem, das längst
 * Daten hat.
 *
 * Was schon da ist, bleibt, wie es ist: Eine weggeworfene Karte steht noch
 * mit Löschstempel in der Tabelle und wird darum nicht neu angelegt.
 */
async function placeStandardTasks(existing: LocalTask[]): Promise<LocalTask[]> {
  if ((await getMeta<number>(STANDARD_TASKS_KEY)) === STANDARD_TASKS_VERSION) return existing

  const missing = seedTasks().filter((task) => !existing.some((row) => row.id === task.id))
  if (missing.length > 0) await putRows('tasks', missing)
  await setMeta(STANDARD_TASKS_KEY, STANDARD_TASKS_VERSION)
  return missing.length > 0 ? [...existing, ...missing] : existing
}

/**
 * Darf dieser Termin nach Google?
 *
 * Nur zwei Fälle: ein hier angelegter Termin, der noch nirgends steht, und
 * ein Termin aus genau dem Kalender, in den diese App schreiben darf. Einen
 * geholten Termin aus einem fremden Kalender rührt sie nicht an.
 */
function outbound(row: LocalEvent): boolean {
  const target = getGoogleConfig().writeCalendar
  if (!target) return false
  if (!row.external_id) return row.source === 'local'
  return row.external_calendar === target
}

export interface StoreApi {
  ready: boolean
  /** Aktive Fächer in Anzeigereihenfolge. */
  subjects: Subject[]
  /** Auch archivierte Fächer — für Statistiken über alte Zeiträume. */
  allSubjects: Subject[]
  subjectById: Map<string, Subject>
  sessions: Session[]
  /**
   * Der laufende Timer als vorläufiger Eintrag — er zählt in allen
   * Auswertungen mit, lange bevor er gespeichert wird. `null`, solange keine
   * volle Minute zusammengekommen ist oder nichts läuft.
   */
  running: SessionLike | null
  settings: Settings
  /** Aufgaben ohne die gelöschten, in Spaltenreihenfolge. */
  tasks: Task[]
  /** Termine ohne die gelöschten, nach Tag und Uhrzeit. */
  events: CalEvent[]

  addSession: (input: SessionInput) => Promise<string>
  updateSession: (id: string, patch: Partial<SessionInput>) => Promise<void>
  deleteSession: (id: string) => Promise<void>

  addSubject: (input: SubjectInput) => Promise<string>
  updateSubject: (id: string, patch: Partial<SubjectInput> & { archived?: boolean; sort_order?: number }) => Promise<void>
  deleteSubject: (id: string) => Promise<void>

  addTask: (input: TaskInput) => Promise<string>
  updateTask: (id: string, patch: Partial<TaskInput>) => Promise<void>
  /** Verschiebt eine Karte in eine Spalte, wahlweise vor eine andere. */
  moveTask: (id: string, status: TaskStatus, before?: string | null) => Promise<void>
  deleteTask: (id: string) => Promise<void>

  addEvent: (input: EventInput) => Promise<string>
  updateEvent: (id: string, patch: Partial<EventInput>) => Promise<void>
  deleteEvent: (id: string) => Promise<void>
  /**
   * Schiebt wartende Termine nach Google. `interactive` erlaubt das
   * Google-Fenster — das geht nur aus einem Klick heraus.
   */
  pushToGoogle: (interactive: boolean) => Promise<{ sent: number; failed: number }>
  /** Wie viele Termine noch auf den Weg nach Google warten. */
  pendingForGoogle: () => number

  /**
   * Übernimmt den frisch geholten Stand eines fremden Kalenders.
   * Gibt zurück, was sich geändert hat.
   */
  importExternalEvents: (
    incoming: LocalEvent[],
    calendars: string[],
    window: ImportWindow,
  ) => Promise<{ added: number; changed: number; removed: number }>

  updateSettings: (patch: Partial<Omit<Settings, 'id' | 'updated_at'>>) => Promise<void>

  /** Der bewegte Hintergrund — nur auf diesem Gerät. */
  background: BackgroundPrefs
  setBackground: (patch: BackgroundPatch) => Promise<void>
  graphColor: string
  setGraphColor: (hex: string) => Promise<void>
  backgroundPresets: (BackgroundPreset | null)[]
  /** Einen Platz belegen oder (mit null) leeren. */
  setBackgroundPreset: (index: number, preset: BackgroundPreset | null) => Promise<void>

  /** Der Ort für das Wetter und ob der Himmel ihm folgt — nur auf diesem Gerät. */
  weather: WeatherPrefs
  setWeather: (patch: Partial<WeatherPrefs>) => Promise<void>

  exportBundle: () => ExportBundle
  importBundle: (bundle: ExportBundle, mode: 'replace' | 'merge') => Promise<void>
  reload: () => Promise<void>
}

const StoreContext = createContext<StoreApi | null>(null)

/** Läuft gerade ein Ladevorgang? Verhindert doppeltes Seeden. */
let loading: Promise<StoreState> | null = null

function stripLocal<T extends { dirty: 0 | 1 }>(row: T): Omit<T, 'dirty'> {
  const { dirty: _dirty, ...rest } = row
  return rest
}

/** Geänderte Zeilen in eine bereits geladene Liste einsetzen. */
function replaceRows<T extends { id: string }>(rows: T[], updates: T[]): T[] {
  if (updates.length === 0) return rows
  const byId = new Map(updates.map((row) => [row.id, row]))
  return rows.map((row) => byId.get(row.id) ?? row)
}

/**
 * Den laufenden Timer als vorläufigen Eintrag führen.
 *
 * Ohne ihn stünde der Tagesstand still, während man lernt, und spränge erst
 * beim Eintragen. Nachgesehen wird sekündlich, neu gezeichnet nur beim
 * Minutenwechsel: ein `setState` mit demselben Wert verwirft React.
 */
function useRunningBlock(timer: TimerSnapshot | null): SessionLike | null {
  const [minutes, setMinutes] = useState(() => workMinutes(timer, Date.now()))

  useEffect(() => {
    setMinutes(workMinutes(timer, Date.now()))
    // Steht der Timer, wächst die Lernzeit nicht weiter — der einmal
    // gelesene Stand bleibt richtig.
    if (!timer?.running) return
    const id = window.setInterval(() => setMinutes(workMinutes(timer, Date.now())), 1000)
    return () => window.clearInterval(id)
  }, [timer])

  return useMemo(() => {
    if (!timer || minutes < 1) return null
    // Ohne gewähltes Fach zählt der laufende Block trotzdem zum Tag; in
    // der Verteilung nach Fächern taucht er erst auf, wenn er eingetragen
    // ist. Ein leeres Fach gehört zu keinem Balken.
    return { subject_id: timer.subjectId ?? '', date: todayKey(), minutes, focus: null }
  }, [timer, minutes])
}

export function StoreProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<StoreState>(() => ({
    ready: false,
    subjects: [],
    sessions: [],
    settings: defaultSettings(),
    tasks: [],
    events: [],
    background: BACKGROUND_DEFAULTS,
    graphColor: GRAPH_DEFAULT,
    backgroundPresets: normalizePresets(null),
    weather: WEATHER_DEFAULTS,
  }))
  const load = useCallback(async () => {
    // Ein gemeinsames Versprechen für parallele Aufrufe: im StrictMode läuft
    // der Effekt zweimal, und zwei gleichzeitige Erststarts würden die
    // Startfächer doppelt anlegen.
    if (!loading) {
      loading = (async () => {
        const data = await readAll()
        const background = normalizeBackground(await getMeta<unknown>(BACKGROUND_KEY))
        const graphColor = cleanColor(await getMeta<unknown>(GRAPH_KEY), GRAPH_DEFAULT)
        const backgroundPresets = normalizePresets(await getMeta<unknown>(PRESETS_KEY))
        const weather = normalizeWeather(await getMeta<unknown>(WEATHER_KEY))

        if (data.subjects.length === 0 && !data.settings) {
          const subjects = seedSubjects()
          const settings = defaultSettings()
          await putRows('subjects', subjects)
          await putRows('settings', [settings])
          return {
            ready: true,
            subjects,
            sessions: [],
            settings,
            tasks: await placeStandardTasks([]),
            events: [],
            background,
            graphColor,
            backgroundPresets,
            weather,
          }
        }

        // Felder, die es beim letzten Start noch nicht gab, aus den
        // Standardwerten ergänzen — sonst fehlen sie in einer alten Zeile.
        let settings = data.settings
        if (!settings) {
          settings = defaultSettings()
          await putRows('settings', [settings])
        } else {
          const merged = normalizeSettings(settings)
          if (JSON.stringify(merged) !== JSON.stringify(settings)) {
            settings = merged
            await putRows('settings', [settings])
          }
        }

        // Fächerliste in Ordnung bringen: gleichnamige Fächer zusammenführen
        // und Einträge, deren Fach dabei weggefallen ist, umhängen. Die
        // Änderungen sind als zu synchronisieren markiert und räumen damit
        // auch auf dem zweiten Gerät auf.
        let subjects = data.subjects
        let sessions = data.sessions
        const plan = planRepair(subjects, sessions, nowStamp())
        if (plan.subjects.length > 0 || plan.sessions.length > 0) {
          await putRows('subjects', plan.subjects)
          await putRows('sessions', plan.sessions)
          subjects = replaceRows(subjects, plan.subjects)
          sessions = replaceRows(sessions, plan.sessions)
          emitLocalChange()
        }

        return {
          ready: true,
          subjects,
          sessions,
          settings,
          tasks: await placeStandardTasks(data.tasks),
          events: data.events,
          background,
          graphColor,
          backgroundPresets,
          weather,
        }
      })().finally(() => {
        loading = null
      })
    }
    setState(await loading)
  }, [])

  useEffect(() => {
    void load()
    return onRemoteChange(() => {
      void load()
    })
  }, [load])

  /** Schreibt Zeilen lokal und markiert sie als zu synchronisieren. */
  const commitMany = useCallback(
    async (table: 'subjects' | 'sessions' | 'tasks' | 'events', rows: AnyLocalRow[]) => {
      if (rows.length === 0) return
      await putRows(table, rows)
      setState((prev) => {
        const list = prev[table] as { id: string }[]
        const byId = new Map(rows.map((row) => [row.id, row]))
        const next = list.map((row) => byId.get(row.id) ?? row)
        for (const row of rows) {
          if (!list.some((existing) => existing.id === row.id)) next.push(row)
        }
        return { ...prev, [table]: next } as StoreState
      })
      emitLocalChange()
    },
    [],
  )

  const commit = useCallback(
    (table: 'subjects' | 'sessions' | 'tasks' | 'events', row: AnyLocalRow) =>
      commitMany(table, [row]),
    [commitMany],
  )

  const running = useRunningBlock(state.settings.timer)

  const api = useMemo<StoreApi>(() => {
    const visibleSubjects = state.subjects
      .filter((s) => !s.deleted_at)
      .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name, 'de'))

    const sessions = state.sessions
      .filter((s) => !s.deleted_at)
      .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : a.created_at < b.created_at ? 1 : -1))


    const subjectById = new Map<string, Subject>(visibleSubjects.map((s) => [s.id, s]))

    const tasks = state.tasks.filter((t) => !t.deleted_at)
    const events = state.events
      .filter((e) => !e.deleted_at)
      .sort((a, b) =>
        a.date !== b.date
          ? a.date < b.date
            ? -1
            : 1
          : (a.start_time ?? '').localeCompare(b.start_time ?? ''),
      )

    const findSession = (id: string) => state.sessions.find((s) => s.id === id)
    const findSubject = (id: string) => state.subjects.find((s) => s.id === id)
    const findTask = (id: string) => state.tasks.find((t) => t.id === id)
    const findEvent = (id: string) => state.events.find((e) => e.id === id)

    return {
      ready: state.ready,
      subjects: visibleSubjects.filter((s) => !s.archived),
      allSubjects: visibleSubjects,
      subjectById,
      sessions,
      running,
      settings: state.settings,
      tasks,
      events,

      async addSession(input) {
        const now = nowStamp()
        const row: LocalSession = {
          id: newId(),
          subject_id: input.subject_id,
          date: input.date,
          minutes: Math.max(0, Math.round(input.minutes)),
          topic: input.topic?.trim() ?? '',
          note: input.note?.trim() ?? '',
          focus: input.focus ?? null,
          source: input.source ?? 'manual',
          started_at: input.started_at ?? null,
          ended_at: input.ended_at ?? null,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          dirty: 1,
        }
        await commit('sessions', row)
        return row.id
      },

      async updateSession(id, patch) {
        const current = findSession(id)
        if (!current) return
        const row: LocalSession = {
          ...current,
          ...patch,
          minutes: patch.minutes === undefined ? current.minutes : Math.max(0, Math.round(patch.minutes)),
          topic: patch.topic === undefined ? current.topic : patch.topic.trim(),
          note: patch.note === undefined ? current.note : patch.note.trim(),
          updated_at: nowStamp(),
          dirty: 1,
        }
        await commit('sessions', row)
      },

      async deleteSession(id) {
        const current = findSession(id)
        if (!current) return
        const stamp = nowStamp()
        await commit('sessions', { ...current, deleted_at: stamp, updated_at: stamp, dirty: 1 })
      },

      async addSubject(input) {
        const now = nowStamp()
        const used = state.subjects.filter((s) => !s.deleted_at).map((s) => s.color_slot)
        const row: LocalSubject = {
          id: newId(),
          name: input.name.trim(),
          color_slot: input.color_slot ?? nextFreeSlot(used),
          weekly_goal_minutes: Math.max(0, Math.round(input.weekly_goal_minutes ?? 180)),
          sort_order: visibleSubjects.length,
          archived: false,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          dirty: 1,
        }
        await commit('subjects', row)
        return row.id
      },

      async updateSubject(id, patch) {
        const current = findSubject(id)
        if (!current) return
        const row: LocalSubject = {
          ...current,
          ...patch,
          name: patch.name === undefined ? current.name : patch.name.trim(),
          weekly_goal_minutes:
            patch.weekly_goal_minutes === undefined
              ? current.weekly_goal_minutes
              : Math.max(0, Math.round(patch.weekly_goal_minutes)),
          updated_at: nowStamp(),
          dirty: 1,
        }
        await commit('subjects', row)
      },

      async deleteSubject(id) {
        const current = findSubject(id)
        if (!current) return
        const stamp = nowStamp()
        await commit('subjects', { ...current, deleted_at: stamp, updated_at: stamp, dirty: 1 })
      },

      async addTask(input) {
        const now = nowStamp()
        const status = input.status ?? 'open'
        const row: LocalTask = {
          id: newId(),
          title: input.title.trim(),
          subject_id: input.subject_id ?? null,
          status,
          priority: input.priority ?? 'normal',
          due: input.due ?? null,
          note: input.note?.trim() ?? '',
          // Neues steht oben: man hat es gerade aufgeschrieben, weil es
          // einem eingefallen ist, nicht weil es das Unwichtigste wäre.
          sort_order: topOf(tasks, status),
          done_at: status === 'done' ? now : null,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          dirty: 1,
        }
        await commit('tasks', row)
        return row.id
      },

      async updateTask(id, patch) {
        const current = findTask(id)
        if (!current) return
        const status = patch.status ?? current.status
        const now = nowStamp()
        const row: LocalTask = {
          ...current,
          ...patch,
          title: patch.title === undefined ? current.title : patch.title.trim(),
          note: patch.note === undefined ? current.note : patch.note.trim(),
          status,
          // Der Zeitpunkt des Erledigens bleibt stehen, solange die Karte
          // erledigt bleibt — und fällt weg, wenn sie zurückwandert.
          done_at: status === 'done' ? (current.done_at ?? now) : null,
          updated_at: now,
          dirty: 1,
        }
        await commit('tasks', row)
      },

      async moveTask(id, status, before = null) {
        const now = nowStamp()
        const moves = planMove(tasks, id, status, before)
        const rows = moves.flatMap((move) => {
          const current = findTask(move.id)
          if (!current) return []
          const done = move.status === 'done'
          return [
            {
              ...current,
              status: move.status,
              sort_order: move.sort_order,
              done_at: done ? (current.done_at ?? now) : null,
              updated_at: now,
              dirty: 1 as const,
            },
          ]
        })
        await commitMany('tasks', rows)
      },

      async deleteTask(id) {
        const current = findTask(id)
        if (!current) return
        const stamp = nowStamp()
        await commit('tasks', { ...current, deleted_at: stamp, updated_at: stamp, dirty: 1 })
      },

      async addEvent(input) {
        const now = nowStamp()
        const row: LocalEvent = {
          id: newId(),
          title: input.title.trim(),
          date: input.date,
          start_time: input.start_time ?? null,
          end_time: input.end_time ?? null,
          kind: input.kind ?? 'other',
          subject_id: input.subject_id ?? null,
          location: input.location?.trim() ?? '',
          note: input.note?.trim() ?? '',
          source: 'local',
          external_id: null,
          external_calendar: null,
          created_at: now,
          updated_at: now,
          deleted_at: null,
          dirty: 1,
        }
        await commit('events', row)
        if (outbound(row)) remember(row.id, 'create')
        return row.id
      },

      async updateEvent(id, patch) {
        const current = findEvent(id)
        if (!current) return
        const row: LocalEvent = {
          ...current,
          ...patch,
          title: patch.title === undefined ? current.title : patch.title.trim(),
          location: patch.location === undefined ? current.location : patch.location.trim(),
          note: patch.note === undefined ? current.note : patch.note.trim(),
          updated_at: nowStamp(),
          dirty: 1,
        }
        await commit('events', row)
        if (outbound(row)) remember(row.id, row.external_id ? 'update' : 'create')
      },

      async deleteEvent(id) {
        const current = findEvent(id)
        if (!current) return
        const stamp = nowStamp()
        await commit('events', { ...current, deleted_at: stamp, updated_at: stamp, dirty: 1 })
        if (outbound(current)) remember(current.id, 'delete')
      },

      pendingForGoogle() {
        return readOutbox().length
      },

      async pushToGoogle(interactive) {
        const config = getGoogleConfig()
        const target = config.writeCalendar
        const entries = readOutbox()
        if (!config.clientId || !target || entries.length === 0) return { sent: 0, failed: 0 }
        // Die Termine kommen aus dem Speicher, nicht aus dem Zustand dieses
        // Objekts: Wer direkt nach dem Anlegen schiebt, hält noch den Stand
        // von davor in der Hand. Dort fehlte der neue Termin, das Postfach
        // strich seinen Auftrag als „Termin gibt es nicht mehr“, und er
        // erreichte Google nie.
        const stored = new Map((await readEvents()).map((event) => [event.id, event]))
        // Ohne Klick kein Google-Fenster: dann wird nur geschoben, wenn das
        // Token ohnehin noch gilt. Der Rest wartet auf den Knopf.
        if (!interactive && !hasToken(config.clientId)) return { sent: 0, failed: entries.length }

        const token = await requestToken(config.clientId)
        if (!canWrite()) {
          throw new Error('Das Anlegen von Terminen wurde nicht erlaubt. Noch einmal verbinden und beide Haken setzen.')
        }

        const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
        const written: LocalEvent[] = []
        let sent = 0
        let trouble: Error | null = null

        for (const entry of entries) {
          const row = stored.get(entry.id)
          if (!row) {
            forget(entry.id)
            continue
          }
          try {
            if (entry.op === 'create') {
              const external = await createEvent(token, target, toGooglePayload(row, zone))
              written.push({
                ...row,
                external_id: external,
                external_calendar: target,
                updated_at: nowStamp(),
                dirty: 1,
              })
            } else if (row.external_id && row.external_calendar) {
              if (entry.op === 'delete') {
                await removeEvent(token, row.external_calendar, row.external_id)
              } else {
                await patchEvent(token, row.external_calendar, row.external_id, toGooglePayload(row, zone))
              }
            }
            forget(entry.id)
            sent += 1
          } catch (problem) {
            // Beim ersten Ärger aufhören: Ist das Token hin, scheitert auch
            // der Rest, und jeder Versuch kostet nur Zeit. Was übrig ist,
            // bleibt im Postfach stehen.
            trouble = problem instanceof Error ? problem : new Error('Unbekannter Fehler.')
            break
          }
        }

        if (written.length > 0) await commitMany('events', written)
        if (trouble) throw trouble
        return { sent, failed: readOutbox().length }
      },

      async importExternalEvents(incoming, calendars, window) {
        // Gegen den vollen Bestand geplant, gelöschte Zeilen eingeschlossen:
        // nur so bleibt ein weggeworfener Termin weggeworfen.
        const plan = planImport(await readEvents(), incoming, calendars, window, nowStamp())
        await commitMany('events', plan.rows)
        return { added: plan.added, changed: plan.changed, removed: plan.removed }
      },

      async updateSettings(patch) {
        const row: LocalSettings = {
          ...state.settings,
          ...patch,
          updated_at: nowStamp(),
          dirty: 1,
        }
        await putRows('settings', [row])
        setState((prev) => ({ ...prev, settings: row }))
        emitLocalChange()
      },

      exportBundle() {
        return {
          format: 'lern-tracker',
          version: 2,
          exported_at: nowStamp(),
          subjects: state.subjects.map(stripLocal) as Subject[],
          sessions: state.sessions.map(stripLocal) as Session[],
          settings: stripLocal(state.settings) as Settings,
          tasks: state.tasks.map(stripLocal) as Task[],
          events: state.events.map(stripLocal) as CalEvent[],
        }
      },

      async importBundle(bundle, mode) {
        if (bundle.format !== 'lern-tracker') {
          throw new Error('Unbekanntes Dateiformat')
        }
        if (mode === 'replace') await wipeData()

        const mark = <T,>(rows: T[]): (T & { dirty: 0 | 1 })[] =>
          rows.map((r) => ({ ...r, dirty: 1 as const }))

        const existing = mode === 'merge' ? await readAll() : null
        const keepNewer = <T extends { id: string; updated_at: string }>(
          incoming: T[],
          current: T[] | undefined,
        ): T[] => {
          if (!current) return incoming
          const byId = new Map(current.map((r) => [r.id, r]))
          return incoming.filter((r) => {
            const prev = byId.get(r.id)
            return !prev || r.updated_at > prev.updated_at
          })
        }

        await putRows('subjects', mark(keepNewer(bundle.subjects, existing?.subjects)))
        await putRows('sessions', mark(keepNewer(bundle.sessions, existing?.sessions)))
        // Eine Datei der Fassung 1 kennt weder Aufgaben noch Termine. Dann
        // bleibt beides, wie es ist — eine fehlende Liste ist keine leere.
        if (bundle.tasks) await putRows('tasks', mark(keepNewer(bundle.tasks, existing?.tasks)))
        if (bundle.events) await putRows('events', mark(keepNewer(bundle.events, existing?.events)))
        if (bundle.settings) {
          await putRows('settings', [{ ...normalizeSettings(bundle.settings), dirty: 1 }])
        }
        await load()
        emitLocalChange()
      },

      background: state.background,
      setBackground: async (patch) => {
        const next = mergeBackground(state.background, patch)
        setState((current) => ({ ...current, background: next }))
        await setMeta(BACKGROUND_KEY, next)
      },

      graphColor: state.graphColor,
      setGraphColor: async (hex) => {
        const next = cleanColor(hex, GRAPH_DEFAULT)
        setState((current) => ({ ...current, graphColor: next }))
        await setMeta(GRAPH_KEY, next)
      },

      backgroundPresets: state.backgroundPresets,
      setBackgroundPreset: async (index, preset) => {
        const next = state.backgroundPresets.map((slot, i) => (i === index ? preset : slot))
        setState((current) => ({ ...current, backgroundPresets: next }))
        await setMeta(PRESETS_KEY, next)
      },

      weather: state.weather,
      setWeather: async (patch) => {
        const next = mergeWeather(state.weather, patch)
        setState((current) => ({ ...current, weather: next }))
        await setMeta(WEATHER_KEY, next)
      },

      reload: load,
    }
  }, [state, running, commit, commitMany, load])

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>
}

export function useStore(): StoreApi {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore muss innerhalb von StoreProvider benutzt werden')
  return ctx
}
