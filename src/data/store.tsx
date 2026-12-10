import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { putRows, readAll, wipeData } from './db'
import { planRepair } from './repair'
import { newId, nowStamp } from './ids'
import { defaultSettings, normalizeSettings, seedSubjects } from './seed'
import { emitLocalChange, onRemoteChange } from './bus'
import { nextFreeSlot } from '../lib/palette'
import { workMinutes } from '../lib/timer'
import { todayKey } from '../lib/date'
import type { SessionLike } from '../lib/stats'
import type {
  ExportBundle,
  LocalSession,
  LocalSettings,
  LocalSubject,
  Session,
  Settings,
  Subject,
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

interface StoreState {
  ready: boolean
  subjects: LocalSubject[]
  sessions: LocalSession[]
  settings: LocalSettings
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

  addSession: (input: SessionInput) => Promise<string>
  updateSession: (id: string, patch: Partial<SessionInput>) => Promise<void>
  deleteSession: (id: string) => Promise<void>

  addSubject: (input: SubjectInput) => Promise<string>
  updateSubject: (id: string, patch: Partial<SubjectInput> & { archived?: boolean; sort_order?: number }) => Promise<void>
  deleteSubject: (id: string) => Promise<void>

  updateSettings: (patch: Partial<Omit<Settings, 'id' | 'updated_at'>>) => Promise<void>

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
  }))
  const load = useCallback(async () => {
    // Ein gemeinsames Versprechen für parallele Aufrufe: im StrictMode läuft
    // der Effekt zweimal, und zwei gleichzeitige Erststarts würden die
    // Startfächer doppelt anlegen.
    if (!loading) {
      loading = (async () => {
        const data = await readAll()

        if (data.subjects.length === 0 && !data.settings) {
          const subjects = seedSubjects()
          const settings = defaultSettings()
          await putRows('subjects', subjects)
          await putRows('settings', [settings])
          return { ready: true, subjects, sessions: [], settings }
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

  /** Schreibt eine Zeile lokal, markiert sie als zu synchronisieren. */
  const commit = useCallback(
    async <K extends 'subjects' | 'sessions'>(
      table: K,
      row: K extends 'subjects' ? LocalSubject : LocalSession,
    ) => {
      await putRows(table, [row])
      setState((prev) => {
        const list = prev[table] as { id: string }[]
        const index = list.findIndex((r) => r.id === row.id)
        const next = index === -1 ? [...list, row] : list.map((r) => (r.id === row.id ? row : r))
        return { ...prev, [table]: next } as StoreState
      })
      emitLocalChange()
    },
    [],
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

    const findSession = (id: string) => state.sessions.find((s) => s.id === id)
    const findSubject = (id: string) => state.subjects.find((s) => s.id === id)

    return {
      ready: state.ready,
      subjects: visibleSubjects.filter((s) => !s.archived),
      allSubjects: visibleSubjects,
      subjectById,
      sessions,
      running,
      settings: state.settings,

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
          version: 1,
          exported_at: nowStamp(),
          subjects: state.subjects.map(stripLocal) as Subject[],
          sessions: state.sessions.map(stripLocal) as Session[],
          settings: stripLocal(state.settings) as Settings,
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
        if (bundle.settings) {
          await putRows('settings', [{ ...normalizeSettings(bundle.settings), dirty: 1 }])
        }
        await load()
        emitLocalChange()
      },

      reload: load,
    }
  }, [state, running, commit, load])

  return <StoreContext.Provider value={api}>{children}</StoreContext.Provider>
}

export function useStore(): StoreApi {
  const ctx = useContext(StoreContext)
  if (!ctx) throw new Error('useStore muss innerhalb von StoreProvider benutzt werden')
  return ctx
}
