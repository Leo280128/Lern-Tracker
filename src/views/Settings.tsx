import { useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { GRAPH_DEFAULT, useStore } from '../data/store'
import { useWeather } from '../data/weather'
import { SubjectEditor } from '../components/SubjectEditor'
import { SyncPanel } from '../components/SyncPanel'
import { GooglePanel } from '../components/GooglePanel'
import { WeatherPanel } from '../components/WeatherPanel'
import { CountUp } from '../components/CountUp'
import { DurationWheel } from '../components/DurationWheel'
import { formatMinutes, formatClock } from '../lib/format'
import { stagger } from '../lib/motion'
import { todayKey, weekdayIndex } from '../lib/date'
import type { ExportBundle, ThemeChoice } from '../data/types'
import { Icon } from '../components/Icon'
import {
  activeTuning,
  BACKGROUND_DEFAULTS,
  BACKGROUND_RANGE,
  colorsFor,
  samePreset,
  tuningPatch,
  type BackgroundKind,
  type BackgroundPatch,
  type BackgroundPreset,
  type BackgroundTuning,
} from '../lib/background'
import { isDarkTheme } from '../lib/theme'
import { chosenMood } from '../lib/weather'
import { ColorPicker } from '../components/ColorPicker'
import type { BackgroundColors } from '../lib/background'

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Hell' },
  { value: 'dark', label: 'Dunkel' },
]

/** Die bewegten Bilder, zwischen denen man wählt. */
const BG_KINDS: { kind: BackgroundKind; label: string }[] = [
  { kind: 'glass', label: 'Glas' },
  { kind: 'clouds', label: 'Wolken' },
]

/** Die drei Farben des Hintergrunds, in der Reihenfolge der Regler. */
const BG_COLORS: { key: keyof BackgroundColors; label: string }[] = [
  { key: 'color2', label: 'Grund' },
  { key: 'color1', label: 'Scheiben' },
  { key: 'color3', label: 'Kanten' },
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

/** Ein Schieberegler mit Beschriftung und Wert. */
function Slider({
  id,
  label,
  value,
  range,
  hint,
  ramp,
  display,
  onChange,
}: {
  id: string
  label: string
  value: number
  range: { min: number; max: number; step: number }
  hint?: string
  /** Farbverlauf für die Bahn — bei den Farbreglern der Weg, den sie geht. */
  ramp?: string
  /** Was neben der Beschriftung steht, wenn die nackte Zahl nichts sagt. */
  display?: string
  onChange: (value: number) => void
}) {
  return (
    <div className="field">
      <label className="field__label slider__head" htmlFor={id}>
        <span>{label}</span>
        <span className="num">
          {display ?? value.toFixed(2).replace(/0$/, '').replace('.', ',')}
        </span>
      </label>
      <input
        id={id}
        className={ramp ? 'slider slider--ramp' : 'slider'}
        style={ramp ? ({ '--ramp': ramp } as CSSProperties) : undefined}
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      {hint ? <span className="stat__hint">{hint}</span> : null}
    </div>
  )
}

export function Settings() {
  const store = useStore()
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge')

  const bg = store.background
  const [tuning, setTuning] = useState<keyof BackgroundColors | null>(null)
  const [lineFine, setLineFine] = useState(false)
  /** Über „Ort wählen“ auf der Heute-Seite gekommen: Dann steht die Ortswahl offen. */
  const [askPlace] = useState(() => window.location.hash.endsWith('/ort'))
  // Die Regler (Wetter, Tempo, Größe, Schleier) sind eingeklappt, bis man das
  // Zahnrad drückt: man stellt sie selten, und die Karte war damit sehr lang.
  const [fine, setFine] = useState(askPlace && bg.on && bg.kind === 'clouds')
  const dark = isDarkTheme(store.settings.theme)
  const mode = dark ? 'dark' : 'light'
  const bgColors = colorsFor(bg, dark)
  const { backgroundPresets } = store
  /** Die Farben, wie sie gerade gelten — beider Modi. */
  const snapshot = (): BackgroundPreset => ({ light: { ...bg.light }, dark: { ...bg.dark } })
  const glass = bg.kind === 'glass'
  /** Das Wetter am Himmel gehört zu den Wolken und steckt hinter deren Zahnrad. */
  const clouds = bg.on && bg.kind === 'clouds'
  const wx = useWeather()
  /** Den Regler für die Flocken gibt es nur, solange es am Himmel schneit. */
  const snowing = clouds && chosenMood(store.weather.sky, wx.now).snow > 0
  /**
   * „Zurücksetzen“ bleibt beim gewählten Bild. Bei den Wolken nimmt es nur
   * die Regler zurück — die Farben der Scheiben sieht man dort nicht, also
   * soll es sie auch nicht still überschreiben.
   */
  const resetPatch = (): BackgroundPatch => {
    const regler = tuningPatch(bg.kind, BACKGROUND_DEFAULTS.tuning[bg.kind])
    return glass
      ? { ...regler, light: BACKGROUND_DEFAULTS.light, dark: BACKGROUND_DEFAULTS.dark }
      : { ...regler, snowSpeed: BACKGROUND_DEFAULTS.snowSpeed }
  }
  /** Die Regler des gewählten Bildes — jedes hat seine eigenen. */
  const tune = activeTuning(bg)
  const setTune = (patch: Partial<BackgroundTuning>) =>
    void store.setBackground(tuningPatch(bg.kind, patch))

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

          <GooglePanel />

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

          {/* Die Linie auf der Startseite. Wie der Hintergrund eine Sache
              des Geräts: Sie steht auf dem Glas, und was darauf leuchtet,
              hängt am Bildschirm, nicht am Konto. */}
          <div className="card">
            <div className="card__head">
              <span className="card__title">Verlauf</span>
              <span className="spacer" />
              <button
                type="button"
                className={lineFine ? 'btn btn--sm btn--icon btn--primary' : 'btn btn--sm btn--icon'}
                aria-label="Farbe einstellen"
                aria-expanded={lineFine}
                onClick={() => setLineFine((on) => !on)}
              >
                <Icon name="gear" size={17} />
              </button>
            </div>
            <div
              aria-hidden="true"
              style={{
                height: 4,
                borderRadius: 2,
                background: `linear-gradient(90deg, transparent, ${store.graphColor})`,
              }}
            />
            {lineFine ? (
              <div className="bgpanel">
                <ColorPicker
                  label="Farbe der Linie"
                  value={store.graphColor}
                  onChange={(hex) => void store.setGraphColor(hex)}
                  swatches={[{ hex: GRAPH_DEFAULT, label: 'Farbe ab Werk' }]}
                />
              </div>
            ) : null}
          </div>

          {/* Der bewegte Grund. Die Werte gehören dem Gerät: auf dem iPad
              darf er ruhiger laufen als auf dem großen Bildschirm. */}
          <div className="card">
            <div className="card__head">
              <span className="card__title">Hintergrund</span>
              <span className="spacer" />
              {bg.on ? (
                <button
                  type="button"
                  className={fine ? 'btn btn--sm btn--icon btn--primary' : 'btn btn--sm btn--icon'}
                  aria-label="Feineinstellungen"
                  aria-expanded={fine}
                  onClick={() => setFine((on) => !on)}
                >
                  <Icon name="gear" size={17} />
                </button>
              ) : null}
            </div>
            <div className="segmented" role="group" aria-label="Bewegter Hintergrund">
              {BG_KINDS.map((item) => (
                <button
                  key={item.kind}
                  type="button"
                  className="segmented__btn"
                  aria-pressed={bg.on && bg.kind === item.kind}
                  onClick={() => void store.setBackground({ on: true, kind: item.kind })}
                >
                  {item.label}
                </button>
              ))}
              <button
                type="button"
                className="segmented__btn"
                aria-pressed={!bg.on}
                onClick={() => void store.setBackground({ on: false })}
              >
                Aus
              </button>
            </div>

            {bg.on && (glass || fine) ? (
              <div className="stack bgpanel">
                {/* Farben und Kombis gehören den Scheiben; der Wolkenhimmel
                    hat seine festen Farben. */}
                {glass ? (
                  <>
                    <div className="field">
                      <span className="field__label">
                        Farben {dark ? 'für das dunkle' : 'für das helle'} Design
                      </span>
                      <div className="bgcolors">
                        {BG_COLORS.map((item) => (
                          <button
                            key={item.key}
                            type="button"
                            className="bgcolor"
                            aria-pressed={tuning === item.key}
                            aria-label={`${item.label} ändern`}
                            onClick={() => setTuning(tuning === item.key ? null : item.key)}
                          >
                            <span
                              className="bgcolor__tile"
                              style={{ background: bgColors[item.key] }}
                              aria-hidden="true"
                            />
                            <span className="bgcolor__label">{item.label}</span>
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="field">
                      <span className="field__label">Meine Kombis</span>
                      <div className="presets">
                        {backgroundPresets.map((preset, index) =>
                          preset ? (
                            <div className="preset" key={index}>
                              <button
                                type="button"
                                className="preset__tile"
                                aria-pressed={samePreset(preset, bg)}
                                aria-label={`Kombi ${index + 1} verwenden`}
                                onClick={() =>
                                  void store.setBackground({ light: preset.light, dark: preset.dark })
                                }
                              >
                                {(['color2', 'color1', 'color3'] as const).map((key) => (
                                  <span
                                    key={key}
                                    className="preset__swatch"
                                    style={{ background: (dark ? preset.dark : preset.light)[key] }}
                                  />
                                ))}
                              </button>
                              <button
                                type="button"
                                className="preset__clear"
                                aria-label={`Kombi ${index + 1} löschen`}
                                onClick={() => void store.setBackgroundPreset(index, null)}
                              >
                                ×
                              </button>
                            </div>
                          ) : (
                            <button
                              key={index}
                              type="button"
                              className="preset__empty"
                              aria-label={`Aktuelle Farben als Kombi ${index + 1} merken`}
                              onClick={() => void store.setBackgroundPreset(index, snapshot())}
                            >
                              <Icon name="plus" size={16} />
                            </button>
                          ),
                        )}
                      </div>
                    </div>

                    {tuning ? (
                      <ColorPicker
                        label={BG_COLORS.find((item) => item.key === tuning)?.label ?? 'Farbe'}
                        value={bgColors[tuning]}
                        onChange={(hex) => void store.setBackground({ [mode]: { [tuning]: hex } })}
                        swatches={[
                          { hex: BACKGROUND_DEFAULTS[mode][tuning], label: 'Farbe ab Werk' },
                        ]}
                      />
                    ) : null}
                  </>
                ) : null}

                {fine ? (
                  <>
                    {clouds ? <WeatherPanel sky askPlace={askPlace} /> : null}
                    <Slider
                      id="bg-speed"
                      label="Tempo"
                      value={tune.speed}
                      range={BACKGROUND_RANGE.speed}
                      hint={tune.speed === 0 ? 'steht still' : undefined}
                      onChange={(speed) => setTune({ speed })}
                    />
                    {snowing ? (
                      <Slider
                        id="bg-snow"
                        label="Schnee-Tempo"
                        value={bg.snowSpeed}
                        range={BACKGROUND_RANGE.snowSpeed}
                        hint={tune.speed === 0 ? 'steht still, solange das Tempo auf 0 ist' : undefined}
                        onChange={(snowSpeed) => void store.setBackground({ snowSpeed })}
                      />
                    ) : null}
                    <Slider
                      id="bg-scale"
                      label={glass ? 'Falten' : 'Größe'}
                      value={tune.scale}
                      range={BACKGROUND_RANGE.scale}
                      onChange={(scale) => setTune({ scale })}
                    />
                    <Slider
                      id="bg-veil"
                      label="Schleier"
                      value={tune.veil}
                      range={BACKGROUND_RANGE.veil}
                      onChange={(veil) => setTune({ veil })}
                    />

                    <div className="row row--wrap">
                      <button
                        type="button"
                        className="btn"
                        onClick={() => void store.setBackground(resetPatch())}
                      >
                        Zurücksetzen
                      </button>
                    </div>
                  </>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Ohne Wolken gibt es am Himmel kein Wetter. Dann steht hier nur der
              Ort, und nur, wenn die Heute-Seite nach ihm gefragt hat. */}
          {askPlace && !clouds ? <WeatherPanel sky={false} askPlace /> : null}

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
