import {
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Icon } from './Icon'
import {
  clamp,
  hexToHsv,
  hslToHsv,
  hsvToHex,
  hsvToHsl,
  hsvToRgb,
  isLight,
  parseHex,
  round,
  rgbToHsv,
  type Hsv,
  type Rgb,
} from '../lib/color'

/*
 * Der Farbwähler: ein Feld für Sättigung und Helligkeit, darunter der
 * Farbton als Schiene, die Zahlen als Hex, RGB oder HSL, dazu die
 * Pipette und ein paar feste Farben.
 *
 * Nicht `input type="color"`: Safari zeigt darauf auf dem Mac erst ein
 * Raster fertiger Farben, und das freie Feld steckt hinter „Farben
 * einblenden“ in einem eigenen Fenster.
 *
 * Alles lässt sich auch mit der Tastatur bedienen; Feld und Schiene
 * sind Schieberegler im Sinne der Bedienungshilfen.
 */

/** Die Reihenfolge, in der der Knopf durch die Schreibweisen schaltet. */
const FORMATS = ['hex', 'rgb', 'hsl'] as const
type Format = (typeof FORMATS)[number]

interface EyeDropperApi {
  open: () => Promise<{ sRGBHex: string }>
}

/** Die Pipette gibt es in Chrome und Edge, nicht in Safari und Firefox. */
const EyeDropper =
  typeof window === 'undefined'
    ? undefined
    : (window as unknown as { EyeDropper?: new () => EyeDropperApi }).EyeDropper

/**
 * Die drei Zahlen hinter einer Farbe, über das Ziehen hinweg
 * festgehalten.
 *
 * Gespeichert wird ein Hexwert, und der kennt weder Ton noch Sättigung,
 * sobald die Farbe schwarz oder weiß ist: Wer den Punkt nach ganz unten
 * zieht und wieder hoch, bekäme sonst Rot statt seiner Farbe zurück.
 * Darum behält der Wähler die Zahlen, aus denen der aktuelle Hexwert
 * entstanden ist, und rechnet nur dann neu, wenn die Farbe von woanders
 * herkommt.
 */
export function useHsv(hex: string): [Hsv, (next: Hsv) => string] {
  const last = useRef<Hsv | null>(null)
  const current =
    last.current && hsvToHex(last.current) === hex.trim().toLowerCase()
      ? last.current
      : hexToHsv(hex)

  const remember = (next: Hsv) => {
    last.current = next
    return hsvToHex(next)
  }

  return [current, remember]
}

/** Wo im Element der Zeiger sitzt, von links oben, jeweils 0 bis 1. */
function ratio(box: DOMRect, clientX: number, clientY: number) {
  return {
    x: box.width === 0 ? 0 : clamp((clientX - box.left) / box.width, 0, 1),
    y: box.height === 0 ? 0 : clamp((clientY - box.top) / box.height, 0, 1),
  }
}

/* ----- Das Feld: quer die Sättigung, hoch die Helligkeit ------------- */

function Field({
  hsv,
  label,
  onChange,
}: {
  hsv: Hsv
  label: string
  onChange: (next: Pick<Hsv, 's' | 'v'>) => void
}) {
  const pick = (event: ReactPointerEvent<HTMLDivElement>) => {
    const { x, y } = ratio(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY)
    onChange({ s: round(x * 100, 1), v: round((1 - y) * 100, 1) })
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    // Der Finger soll ziehen, nicht die Seite scrollen.
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.focus()
    pick(event)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    pick(event)
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const size = event.shiftKey ? 10 : 1
    const moves: Record<string, () => void> = {
      ArrowLeft: () => onChange({ s: clamp(hsv.s - size, 0, 100), v: hsv.v }),
      ArrowRight: () => onChange({ s: clamp(hsv.s + size, 0, 100), v: hsv.v }),
      ArrowUp: () => onChange({ s: hsv.s, v: clamp(hsv.v + size, 0, 100) }),
      ArrowDown: () => onChange({ s: hsv.s, v: clamp(hsv.v - size, 0, 100) }),
      Home: () => onChange({ s: 0, v: 100 }),
      End: () => onChange({ s: 100, v: 100 }),
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    move()
  }

  return (
    <div
      className="picker__field"
      role="slider"
      tabIndex={0}
      aria-label={`${label}: Sättigung und Helligkeit`}
      aria-valuetext={`Sättigung ${Math.round(hsv.s)} Prozent, Helligkeit ${Math.round(hsv.v)} Prozent`}
      style={{ backgroundColor: `hsl(${hsv.h} 100% 50%)` }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
    >
      <span
        className="picker__knob"
        aria-hidden="true"
        style={{
          // Um einen halben Knopf eingerückt, damit er an den Ecken
          // nicht halb aus dem Feld ragt.
          left: `clamp(9px, ${hsv.s}%, calc(100% - 9px))`,
          top: `clamp(9px, ${100 - hsv.v}%, calc(100% - 9px))`,
          background: hsvToHex(hsv),
        }}
      />
    </div>
  )
}

/* ----- Die Schiene für den Farbton ----------------------------------- */

function HueRail({ hsv, onChange }: { hsv: Hsv; onChange: (hue: number) => void }) {
  const pick = (event: ReactPointerEvent<HTMLDivElement>) => {
    const { x } = ratio(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY)
    onChange(round(x * 360, 1))
  }

  const onPointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    event.currentTarget.focus()
    pick(event)
  }

  const onPointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
    pick(event)
  }

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    const size = event.shiftKey ? 10 : 1
    const moves: Record<string, () => void> = {
      ArrowLeft: () => onChange(clamp(hsv.h - size, 0, 360)),
      ArrowDown: () => onChange(clamp(hsv.h - size, 0, 360)),
      ArrowRight: () => onChange(clamp(hsv.h + size, 0, 360)),
      ArrowUp: () => onChange(clamp(hsv.h + size, 0, 360)),
      Home: () => onChange(0),
      End: () => onChange(360),
    }
    const move = moves[event.key]
    if (!move) return
    event.preventDefault()
    move()
  }

  return (
    <div
      className="picker__rail"
      role="slider"
      tabIndex={0}
      aria-label="Farbton"
      aria-valuemin={0}
      aria-valuemax={360}
      aria-valuenow={Math.round(hsv.h)}
      aria-valuetext={`${Math.round(hsv.h)} Grad`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onKeyDown={onKeyDown}
    >
      <span
        className="picker__thumb"
        aria-hidden="true"
        style={{
          // Um einen halben Knopf eingerückt, damit er an keinem Ende übersteht.
          left: `calc(10px + ${hsv.h / 360} * (100% - 20px))`,
          background: `hsl(${hsv.h} 100% 50%)`,
        }}
      />
    </div>
  )
}

/* ----- Die Zahlen ---------------------------------------------------- */

/**
 * Ein Zahlenfeld, das den Tippstand behält.
 *
 * Ohne den Entwurf im eigenen Zustand ließe sich nichts eingeben: Jeder
 * Tastendruck ginge durch die Umrechnung und käme gerundet zurück, und
 * eine halb getippte Zahl wäre sofort wieder weg.
 */
function NumberField({
  label,
  value,
  min,
  max,
  onCommit,
}: {
  label: string
  value: number
  min: number
  max: number
  onCommit: (next: number) => void
}) {
  const [draft, setDraft] = useState<string | null>(null)

  const commit = (raw: string) => {
    setDraft(null)
    const parsed = Number.parseFloat(raw)
    if (Number.isNaN(parsed)) return
    onCommit(clamp(Math.round(parsed), min, max))
  }

  return (
    <label className="picker__cell">
      <input
        className="input input--mini num"
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={draft ?? String(Math.round(value))}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault()
            commit(event.currentTarget.value)
          }
          if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault()
            const step = (event.shiftKey ? 10 : 1) * (event.key === 'ArrowUp' ? 1 : -1)
            setDraft(null)
            onCommit(clamp(Math.round(value) + step, min, max))
          }
        }}
      />
      <span className="picker__cellLabel">{label}</span>
    </label>
  )
}

function HexField({ hex, onCommit }: { hex: string; onCommit: (next: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null)

  const commit = (raw: string) => {
    setDraft(null)
    if (parseHex(raw)) onCommit(raw.trim().startsWith('#') ? raw.trim() : `#${raw.trim()}`)
  }

  return (
    <label className="picker__cell picker__cell--wide">
      <input
        className="input input--mini picker__hex"
        type="text"
        spellCheck={false}
        autoComplete="off"
        aria-label="Farbe als Hexwert"
        value={(draft ?? hex).replace(/^#/, '').toUpperCase()}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={(event) => commit(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return
          event.preventDefault()
          commit(event.currentTarget.value)
        }}
      />
      <span className="picker__cellLabel">Hex</span>
    </label>
  )
}

/* ----- Der Wähler ---------------------------------------------------- */

interface Props {
  /** Die Farbe als `#rrggbb`. */
  value: string
  onChange: (hex: string) => void
  /** Für die Beschriftung: „Grund“, „Scheiben“, „Kanten“. */
  label: string
  /** Feste Farben unter den Zahlen, etwa die Werte ab Werk. */
  swatches?: readonly { hex: string; label: string }[]
}

export function ColorPicker({ value, onChange, label, swatches }: Props) {
  const [hsv, remember] = useHsv(value)
  const [format, setFormat] = useState<Format>('hex')

  const write = (next: Hsv) => onChange(remember(next))
  const fromRgb = (next: Rgb) => {
    const converted = rgbToHsv(next)
    // Bei Schwarz und Weiß rechnet die Umkehr keinen Ton heraus; dann
    // bleibt der, den der Wähler schon hatte.
    write({ ...converted, h: converted.s === 0 || converted.v === 0 ? hsv.h : converted.h })
  }

  const rgb = hsvToRgb(hsv)
  const hsl = hsvToHsl(hsv)
  const hex = hsvToHex(hsv)

  const cycle = () =>
    setFormat((prev) => FORMATS[(FORMATS.indexOf(prev) + 1) % FORMATS.length] ?? 'hex')

  const pipette = async () => {
    if (!EyeDropper) return
    try {
      const picked = await new EyeDropper().open()
      const parsed = parseHex(picked.sRGBHex)
      if (parsed) fromRgb(parsed)
    } catch {
      // Mit Escape abgebrochen — kein Fehler, über den zu reden wäre.
    }
  }

  return (
    <div className="picker">
      <Field hsv={hsv} label={label} onChange={(next) => write({ ...hsv, ...next })} />

      <div className="picker__body">
        <div className="picker__row">
          {EyeDropper ? (
            <button
              type="button"
              className="btn btn--sm btn--icon"
              onClick={() => void pipette()}
              aria-label="Farbe vom Bildschirm aufnehmen"
            >
              <Icon name="pipette" size={17} />
            </button>
          ) : null}

          <span className="picker__current" style={{ background: hex }} aria-hidden="true" />

          <HueRail hsv={hsv} onChange={(h) => write({ ...hsv, h })} />
        </div>

        <div className="picker__row picker__row--fields">
          {format === 'hex' ? (
            <HexField
              hex={hex}
              onCommit={(next) => {
                const parsed = parseHex(next)
                if (parsed) fromRgb(parsed)
              }}
            />
          ) : null}

          {format === 'rgb' ? (
            <>
              <NumberField label="R" value={rgb.r} min={0} max={255} onCommit={(r) => fromRgb({ ...rgb, r })} />
              <NumberField label="G" value={rgb.g} min={0} max={255} onCommit={(g) => fromRgb({ ...rgb, g })} />
              <NumberField label="B" value={rgb.b} min={0} max={255} onCommit={(b) => fromRgb({ ...rgb, b })} />
            </>
          ) : null}

          {format === 'hsl' ? (
            <>
              <NumberField
                label="H"
                value={hsl.h}
                min={0}
                max={360}
                onCommit={(h) => write(hslToHsv({ ...hsl, h }))}
              />
              <NumberField
                label="S"
                value={hsl.s}
                min={0}
                max={100}
                onCommit={(s) => write(hslToHsv({ ...hsl, s }))}
              />
              <NumberField
                label="L"
                value={hsl.l}
                min={0}
                max={100}
                onCommit={(l) => write(hslToHsv({ ...hsl, l }))}
              />
            </>
          ) : null}

          <button
            type="button"
            className="btn btn--sm btn--icon"
            onClick={cycle}
            aria-label={`Schreibweise: ${format.toUpperCase()}. Umschalten`}
          >
            <Icon name="swap" size={17} />
          </button>
        </div>

        {swatches && swatches.length > 0 ? (
          <div className="picker__swatches">
            {swatches.map((item) => {
              const parsed = parseHex(item.hex)
              const taken = item.hex.toLowerCase() === hex
              return (
                <button
                  key={item.hex}
                  type="button"
                  className="picker__swatch"
                  style={{ background: item.hex } as CSSProperties}
                  aria-label={item.label}
                  aria-pressed={taken}
                  onClick={() => {
                    if (parsed) fromRgb(parsed)
                  }}
                >
                  {taken ? (
                    <Icon
                      name="check"
                      size={13}
                      strokeWidth={2.6}
                      className={parsed && isLight(parsed) ? 'picker__tick' : 'picker__tick picker__tick--light'}
                    />
                  ) : null}
                </button>
              )
            })}
          </div>
        ) : null}
      </div>
    </div>
  )
}
