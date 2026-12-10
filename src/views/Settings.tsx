import { useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useStore } from '../data/store'
import { SubjectEditor } from '../components/SubjectEditor'
import { SyncPanel } from '../components/SyncPanel'
import { CountUp } from '../components/CountUp'
import { DurationWheel } from '../components/DurationWheel'
import { formatMinutes, formatClock } from '../lib/format'
import { stagger } from '../lib/motion'
import { todayKey, weekdayIndex } from '../lib/date'
import type { ExportBundle, ThemeChoice } from '../data/types'

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
]

function download(filename: string, content: string, type: string): void {
  const blob = new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  // Etwas Luft lassen, damit Safari den Download noch starten kann.
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
}

function toCsv(bundle: ExportBundle): string {
  const names = new Map(bundle.subjects.map((s) => [s.id, s.name]))
  const escape = (value: string) => `"${value.replace(/"/g, '""')}"`
  const rows = [['Datum', 'Fach', 'Minuten', 'Thema', 'Fokus', 'Notiz', 'Quelle'].join(';')]
  for (const session of [...bundle.sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    if (session.deleted_at) continue
    rows.push(
      [
        session.date,
        escape(names.get(session.subject_id) ?? 'unbekannt'),
        String(session.minutes),
        escape(session.topic),
        session.focus == null ? '' : String(session.focus),
        escape(session.note),
        session.source,
      ].join(';'),
    )
  }
  return rows.join('\n')
}

const WEEKDAYS = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag']

/** Knapp genug für eine 46 px breite Säule: "4 h", "1:30", "45 min". */
function shortGoal(minutes: number): string {
  if (minutes <= 0) return 'frei'
  if (minutes < 60) return `${minutes} min`
  if (minutes % 60 === 0) return `${minutes / 60} h`
  return formatClock(minutes)
}

export function Settings() {
  const store = useStore()
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')

  const goals = store.settings.daily_goals
  const todayIndex = weekdayIndex(todayKey())
  // Gedreht wird immer an genau einem Tag. Beim Öffnen ist das der heutige —
  // der Tag, dessen Ziel man am ehesten nachjustieren will.
  const [day, setDay] = useState(todayIndex)
  const [editing, setEditing] = useState(false)

  const writeGoals = (next: number[], message: string) => {
    void store.updateSettings({ daily_goals: next })
    setStatus(message)
  }

  const setGoal = (index: number, value: number) => {
    if (value === goals[index]) return
    writeGoals(
      goals.map((current, i) => (i === index ? value : current)),
      `${WEEKDAYS[index]}: ${formatMinutes(value, 'frei')}.`,
    )
  }

  const applyToAll = () => {
    const value = goals[day] ?? 0
    if (goals.every((current) => current === value)) return
    writeGoals(goals.map(() => value), `${WEEKDAYS[day]} für alle Tage übernommen.`)
  }

  const weekTotal = goals.reduce((sum, value) => sum + value, 0)
  // Maßstab aller Säulen: der höchste Tag. Ein Minimum von 1 hält die
  // Rechnung heil, wenn (noch) kein Ziel gesetzt ist.
  const peak = Math.max(1, ...goals)

  const setPomodoro = (key: 'pomodoro_work' | 'pomodoro_break' | 'pomodoro_long_break' | 'pomodoro_cycle', value: string) => {
    const parsed = Number(value)
    if (!Number.isFinite(parsed) || parsed < 1) return
    void store.updateSettings({ [key]: Math.round(parsed) })
  }

  const handleFile = async (file: File) => {
    try {
      const text = await file.text()
      const bundle = JSON.parse(text) as ExportBundle
      await store.importBundle(bundle, importMode)
      setStatus(
        `Import erfolgreich: ${bundle.sessions?.length ?? 0} Einträge, ${bundle.subjects?.length ?? 0} Fächer.`,
      )
    } catch (error) {
      setStatus(`Import fehlgeschlagen: ${error instanceof Error ? error.message : 'unbekannter Fehler'}`)
    }
  }

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Einstellungen</h1>
          <p className="page-head__sub">Ziele, Fächer, Sync und Daten</p>
        </div>
      </div>

      <div className="dash">
        <div className="card dash__wide">
          <div className="card__head">
              <span className="card__title">Tagesziele</span>
            <span className="stat__hint num">
              <CountUp value={weekTotal} format={formatMinutes} /> pro Woche
            </span>
          </div>
          <div className="goalweek">
            {WEEKDAYS.map((name, index) => {
              const value = goals[index] ?? 0
              const classes = [
                'goalweek__day',
                index === day ? 'goalweek__day--on' : '',
                index === todayIndex ? 'goalweek__day--today' : '',
              ]
              return (
                <button
                  type="button"
                  key={name}
                  className={classes.filter(Boolean).join(' ')}
                  aria-pressed={index === day}
                  aria-label={`${name}: ${formatMinutes(value, 'kein Ziel')}`}
                  onClick={() => setDay(index)}
                >
                  <span className="goalweek__value">{shortGoal(value)}</span>
                  <span className="goalweek__track">
                    {value > 0 && (
                      <span
                        className="goalweek__fill"
                        style={
                          {
                            height: `${Math.round((value / peak) * 100)}%`,
                            animationDelay: stagger(index, WEEKDAYS.length),
                          } as CSSProperties
                        }
                      />
                    )}
                  </span>
                  <span className="goalweek__name">{name.slice(0, 2)}</span>
                </button>
              )
            })}
          </div>
          {/* Das Drehrad stand hier immer offen und machte die Karte doppelt
              so hoch, obwohl man Ziele selten ändert. Jetzt zeigt die Karte
              die Woche, und das Rad kommt auf Knopfdruck. */}
          <div className="goalweek__editor">
            <div className="goalweek__pick">
              <span className="goalweek__picked">
                {WEEKDAYS[day]}
                <span className="goalweek__picked-value num">
                  {formatMinutes(goals[day] ?? 0, 'frei')}
                </span>
              </span>
              <span className="spacer" />
              {editing ? (
                <button type="button" className="btn btn--sm" onClick={applyToAll}>
                  Für alle Tage
                </button>
              ) : null}
              <button
                type="button"
                className={editing ? 'btn btn--sm btn--primary' : 'btn btn--sm'}
                aria-expanded={editing}
                onClick={() => setEditing((on) => !on)}
              >
                {editing ? 'Fertig' : 'Ziel ändern'}
              </button>
            </div>
            {editing ? (
              <div className="goalweek__wheel">
                <DurationWheel
                  minutes={goals[day] ?? 0}
                  onChange={(value) => setGoal(day, value)}
                  min={0}
                  maxHours={12}
                />
              </div>
            ) : null}
          </div>
        </div>

        <div className="stack">
          <div className="card">
            <div className="card__head">
                <span className="card__title">Name</span>
            </div>
            <input
              className="input"
              placeholder="Wie sollst du begrüßt werden?"
              aria-label="Anzeigename"
              defaultValue={store.settings.display_name}
              onBlur={(event) => void store.updateSettings({ display_name: event.target.value })}
            />
            <p className="stat__hint" style={{ marginTop: 8 }}>
              Steht in der Begrüßung auf der Heute-Seite. Leer lassen geht auch.
            </p>
          </div>

          <div className="card">
            <div className="card__head">
                <span className="card__title">Fächer</span>
              <span className="stat__hint">{store.subjects.length} aktiv</span>
            </div>
            <SubjectEditor />
          </div>

          <SyncPanel />

        </div>
        <div className="stack">
          <div className="card">
            <div className="card__head">
                <span className="card__title">Darstellung</span>
            </div>
            <div className="segmented" role="group" aria-label="Farbschema">
              {THEMES.map((theme) => (
                <button
                  key={theme.value}
                  type="button"
                  className="segmented__btn"
                  aria-pressed={store.settings.theme === theme.value}
                  onClick={() => void store.updateSettings({ theme: theme.value })}
                >
                  {theme.label}
                </button>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card__head">
                <span className="card__title">Timer</span>
            </div>
            <div className="grid grid--2">
              <div className="field">
                <label className="field__label" htmlFor="pomo-work">
                  Fokusblock (Minuten)
                </label>
                <input
                  id="pomo-work"
                  className="input"
                  type="number"
                  min={1}
                  max={180}
                  defaultValue={store.settings.pomodoro_work}
                  onChange={(event) => setPomodoro('pomodoro_work', event.target.value)}
                />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="pomo-break">
                  Kurze Pause
                </label>
                <input
                  id="pomo-break"
                  className="input"
                  type="number"
                  min={1}
                  max={60}
                  defaultValue={store.settings.pomodoro_break}
                  onChange={(event) => setPomodoro('pomodoro_break', event.target.value)}
                />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="pomo-long">
                  Lange Pause
                </label>
                <input
                  id="pomo-long"
                  className="input"
                  type="number"
                  min={1}
                  max={120}
                  defaultValue={store.settings.pomodoro_long_break}
                  onChange={(event) => setPomodoro('pomodoro_long_break', event.target.value)}
                />
              </div>
              <div className="field">
                <label className="field__label" htmlFor="pomo-cycle">
                  Blöcke bis zur langen Pause
                </label>
                <input
                  id="pomo-cycle"
                  className="input"
                  type="number"
                  min={1}
                  max={12}
                  defaultValue={store.settings.pomodoro_cycle}
                  onChange={(event) => setPomodoro('pomodoro_cycle', event.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card__head">
                <span className="card__title">Daten</span>
              <span className="stat__hint">{store.sessions.length} Einträge</span>
            </div>
            <div className="row row--wrap">
              <button
                type="button"
                className="btn"
                onClick={() =>
                  download(
                    `lern-tracker-${todayKey()}.json`,
                    JSON.stringify(store.exportBundle(), null, 2),
                    'application/json',
                  )
                }
              >
                JSON exportieren
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => download(`lernzeiten-${todayKey()}.csv`, toCsv(store.exportBundle()), 'text/csv')}
              >
                CSV exportieren
              </button>
            </div>

            <div className="row row--wrap" style={{ marginTop: 14 }}>
              <div className="segmented" role="group" aria-label="Import-Verhalten">
                <button
                  type="button"
                  className="segmented__btn"
                  aria-pressed={importMode === 'merge'}
                  onClick={() => setImportMode('merge')}
                >
                  Zusammenführen
                </button>
                <button
                  type="button"
                  className="segmented__btn"
                  aria-pressed={importMode === 'replace'}
                  onClick={() => setImportMode('replace')}
                >
                  Ersetzen
                </button>
              </div>
              <button type="button" className="btn" onClick={() => fileInput.current?.click()}>
                JSON importieren
              </button>
              <input
                ref={fileInput}
                type="file"
                accept="application/json,.json"
                className="visually-hidden"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void handleFile(file)
                  event.target.value = ''
                }}
              />
            </div>
            <p className="stat__hint" style={{ marginTop: 8 }}>
              „Zusammenführen“ übernimmt nur Einträge, die neuer sind als die vorhandenen. „Ersetzen“
              löscht vorher alles auf diesem Gerät.
            </p>

            {status ? (
              <p role="status" style={{ marginTop: 10, fontSize: '0.86rem' }}>
                {status}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </>
  )
}
