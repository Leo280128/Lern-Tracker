import { describe, expect, it } from 'vitest'
import { defaultSettings, normalizeSettings, seedSubjects, seedTasks } from './seed'

describe('seedSubjects', () => {
  it('vergibt bei jedem Lauf dieselben IDs', () => {
    const first = seedSubjects()
    const second = seedSubjects()
    expect(second.map((s) => s.id)).toEqual(first.map((s) => s.id))
  })

  it('erzeugt keine Dubletten, wenn die Erstbelegung zweimal läuft', () => {
    // So, wie die Datenbank sie ablegen würde: put() nach ID.
    const store = new Map<string, { name: string }>()
    for (const row of [...seedSubjects(), ...seedSubjects()]) store.set(row.id, row)

    expect(store.size).toBe(4)
    expect([...store.values()].map((s) => s.name).sort()).toEqual([
      'Bio',
      'Englisch',
      'Erdkunde',
      'Mathe',
    ])
  })

  it('vergibt jedem Startfach eine eigene ID und einen eigenen Farbplatz', () => {
    const rows = seedSubjects()
    expect(new Set(rows.map((s) => s.id)).size).toBe(rows.length)
    expect(new Set(rows.map((s) => s.color_slot)).size).toBe(rows.length)
  })
})

describe('normalizeSettings', () => {
  it('überträgt ein früheres einzelnes Tagesziel auf alle sieben Tage', () => {
    const row = normalizeSettings({ id: 'singleton', daily_goal_minutes: 120, theme: 'dark' })
    expect(row.daily_goals).toEqual([120, 120, 120, 120, 120, 120, 120])
    expect(row.theme).toBe('dark')
  })

  it('schleppt das alte Feld nicht weiter mit', () => {
    const row = normalizeSettings({ id: 'singleton', daily_goal_minutes: 120 })
    expect(row).not.toHaveProperty('daily_goal_minutes')
  })

  it('lässt bereits gesetzte Wochentagsziele unangetastet', () => {
    const goals = [60, 90, 90, 90, 120, 0, 0]
    expect(normalizeSettings({ id: 'singleton', daily_goals: goals }).daily_goals).toEqual(goals)
  })

  it('ergänzt eine Zeile ohne jedes Ziel aus den Standardwerten', () => {
    const row = normalizeSettings({ id: 'singleton' })
    expect(row.daily_goals).toHaveLength(7)
    expect(new Set(row.daily_goals).size).toBe(1)
  })

  it('bringt eine zu kurze oder unsinnige Liste wieder auf sieben saubere Werte', () => {
    const row = normalizeSettings({
      id: 'singleton',
      daily_goals: [90, -5, 'viel', null, 30.4],
    })
    expect(row.daily_goals).toEqual([90, 0, 0, 0, 30, 0, 0])
  })

  describe('mit bereits bekanntem Stand', () => {
    const known = {
      ...defaultSettings(),
      daily_goals: [60, 90, 90, 120, 45, 0, 0],
      display_name: 'Leopold',
      theme: 'dark' as const,
    }

    it('lässt eine Zeile ohne Wochentagsziele die gesetzten Ziele stehen', () => {
      // Genau der Fall einer Datenbank ohne die Spalte `daily_goals`: die
      // Zeile bringt nur das alte Einzelziel mit und darf die sieben Werte
      // deshalb nicht überschreiben.
      const row = normalizeSettings(
        { id: 'singleton', daily_goal_minutes: 90, theme: 'light' },
        known,
      )
      expect(row.daily_goals).toEqual([60, 90, 90, 120, 45, 0, 0])
      // Was die Zeile mitbringt, gilt trotzdem.
      expect(row.theme).toBe('light')
      expect(row.display_name).toBe('Leopold')
    })

    it('übernimmt mitgelieferte Wochentagsziele', () => {
      const row = normalizeSettings(
        { id: 'singleton', daily_goals: [30, 30, 30, 30, 30, 30, 30] },
        known,
      )
      expect(row.daily_goals).toEqual([30, 30, 30, 30, 30, 30, 30])
    })

    it('behält einen laufenden Timer, wenn die Zeile das Feld nicht kennt', () => {
      const running = {
        subjectId: 'sub-1',
        targetMinutes: 25,
        running: true,
        segmentStart: 1_000,
        workMs: 0,
      }
      const row = normalizeSettings({ id: 'singleton' }, { ...known, timer: running })
      expect(row.timer).toEqual(running)
    })

    it('legt einen Timer aus der Zeit mit Pausen still, statt die Pause mitzuzählen', () => {
      // Sein `segmentStart` zeigt in die Pause hinein. Liefe er weiter,
      // würde die Pause als Lernzeit gebucht.
      const row = normalizeSettings(
        {
          id: 'singleton',
          timer: {
            subjectId: 'sub-1',
            phase: 'break',
            running: true,
            segmentStart: 1_000,
            workMs: 25 * 60_000,
            phaseMs: 0,
            completedBlocks: 1,
            pomodoro: true,
          },
        },
        known,
      )
      expect(row.timer).toEqual({
        subjectId: 'sub-1',
        targetMinutes: known.pomodoro_work,
        running: false,
        segmentStart: 0,
        workMs: 25 * 60_000,
      })
    })

    it('übernimmt einen Timer aus der Zeit mit Pausen, der gerade im Fokus stand', () => {
      const row = normalizeSettings(
        {
          id: 'singleton',
          timer: {
            subjectId: 'sub-1',
            phase: 'work',
            running: true,
            segmentStart: 1_000,
            workMs: 0,
            phaseMs: 0,
            completedBlocks: 0,
            pomodoro: true,
          },
        },
        known,
      )
      expect(row.timer).toEqual({
        subjectId: 'sub-1',
        // Ein Stand ohne Zielangabe kommt aus der Zeit vor der Stoppuhr:
        // dann gilt die eingestellte Blocklänge, nicht „ohne Ziel“.
        targetMinutes: known.pomodoro_work,
        running: true,
        segmentStart: 1_000,
        workMs: 0,
      })
    })

    it('beendet den Timer, wenn die Zeile ausdrücklich keinen mitbringt', () => {
      const row = normalizeSettings(
        { id: 'singleton', timer: null },
        {
          ...known,
          timer: {
            subjectId: 'sub-1',
            targetMinutes: 25,
            running: true,
            segmentStart: 1_000,
            workMs: 0,
          },
        },
      )
      expect(row.timer).toBeNull()
    })
  })
})

describe('seedTasks', () => {
  it('vergibt bei jedem Lauf dieselben IDs', () => {
    expect(seedTasks().map((t) => t.id)).toEqual(seedTasks().map((t) => t.id))
  })

  it('legt offene Karten ohne Frist an, weit unten in der Spalte', () => {
    for (const task of seedTasks()) {
      expect(task.status).toBe('open')
      expect(task.due).toBeNull()
      expect(task.done_at).toBeNull()
      expect(task.deleted_at).toBeNull()
      expect(task.title.length).toBeGreaterThan(0)
      expect(task.sort_order).toBeGreaterThan(999)
      // Platzhalter, kein Eintrag des Nutzers: wird nie hochgeladen.
      expect(task.dirty).toBe(0)
    }
  })

  it('gibt eine gültige UUID her — die Tabelle in Supabase nimmt nichts anderes', () => {
    for (const task of seedTasks()) {
      expect(task.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    }
  })
})
