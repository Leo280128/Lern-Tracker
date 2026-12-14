import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useStore, type EventInput } from '../data/store'
import { cleanTime, KIND_LABEL, KINDS } from '../lib/agenda'
import { formatDateLong, todayKey } from '../lib/date'
import { seriesColor } from '../lib/palette'
import { getGoogleConfig } from '../data/google/config'
import type { CalEvent, EventKind } from '../data/types'

/*
 * Das Eintragsfenster des Kalenders.
 *
 * Es stellt sich neben die Stelle, an der es aufgerufen wurde — neben
 * den angefassten Termin, neben den gedrückten Punkt im Raster, neben
 * den Knopf. Vorher nahm dafür ein Blatt die ganze Seite ein, und der
 * Tag, um den es ging, war dahinter verschwunden.
 *
 * Auf einem schmalen Bildschirm gibt es kein Daneben: Dort sitzt es
 * unten am Rand, so breit wie das Fenster.
 */

/** Ab hier ist Platz, das Fenster neben den Anlass zu stellen. */
const WIDE = 640
const WIDTH = 332
const GAP = 10
const EDGE = 12

export interface PopoverSpot {
  /** Woran es sich anlehnt — in Fensterkoordinaten. */
  anchor: { top: number; left: number; width: number; height: number }
  /** Der Termin, um den es geht; ohne ihn wird einer angelegt. */
  event?: CalEvent
  /** Vorbelegung für den neuen Termin. */
  initial?: { date: string; start_time?: string | null; end_time?: string | null }
}

interface Props extends PopoverSpot {
  onClose: () => void
}

/** Stellt das Fenster neben den Anlass und hält es im Bild. */
function place(
  anchor: PopoverSpot['anchor'],
  size: { width: number; height: number },
): { top: number; left: number } {
  const room = { width: window.innerWidth, height: window.innerHeight }

  // Rechts daneben, sonst links, sonst an den Rand geklemmt.
  const right = anchor.left + anchor.width + GAP
  const left = anchor.left - size.width - GAP
  const x =
    right + size.width + EDGE <= room.width
      ? right
      : left >= EDGE
        ? left
        : Math.max(EDGE, Math.min(room.width - size.width - EDGE, anchor.left))

  // Auf der Höhe des Anlasses, aber nie über den Rand hinaus.
  const wish = anchor.top + anchor.height / 2 - size.height / 2
  const y = Math.max(EDGE, Math.min(room.height - size.height - EDGE, wish))

  return { top: y, left: x }
}

export function EventPopover({ anchor, event, initial, onClose }: Props) {
  const store = useStore()
  const box = useRef<HTMLDivElement | null>(null)
  const [spot, setSpot] = useState<{ top: number; left: number } | null>(null)
  const [docked, setDocked] = useState(() => window.innerWidth < WIDE)

  const [title, setTitle] = useState(event?.title ?? '')
  const [date, setDate] = useState(event?.date ?? initial?.date ?? todayKey())
  const [start, setStart] = useState(event?.start_time ?? initial?.start_time ?? '')
  const [end, setEnd] = useState(event?.end_time ?? initial?.end_time ?? '')
  const [kind, setKind] = useState<EventKind>(event?.kind ?? 'other')
  const [subjectId, setSubjectId] = useState<string | null>(event?.subject_id ?? null)
  const [location, setLocation] = useState(event?.location ?? '')
  const [note, setNote] = useState(event?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  /**
   * Termine aus einem fremden Kalender gehören dort hin, nicht hierher —
   * außer es ist der Kalender, in den diese App selbst schreiben darf.
   */
  const target = getGoogleConfig().writeCalendar
  const foreign =
    event !== undefined && event.source !== 'local' && event.external_calendar !== target
  const outbound =
    target !== null && !foreign && (!event || !event.external_id || event.external_calendar === target)

  // Erst messen, dann stellen: Wie hoch das Fenster wird, weiß erst der
  // Browser, und vor dem ersten Bild gesetzt springt nichts.
  useLayoutEffect(() => {
    const element = box.current
    if (!element) return
    const measure = () => {
      const narrow = window.innerWidth < WIDE
      setDocked(narrow)
      if (narrow) setSpot(null)
      else setSpot(place(anchor, { width: WIDTH, height: element.offsetHeight }))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [anchor])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Der Titel ist das erste, was man tippen will.
  useEffect(() => {
    box.current?.querySelector<HTMLInputElement>('[data-autofocus]')?.focus()
  }, [])

  const allDay = start === ''

  const save = async () => {
    const clean = title.trim()
    if (!clean) {
      setError('Ohne Titel steht im Kalender ein leeres Kästchen.')
      return
    }
    const from = start ? cleanTime(start) : null
    const to = end ? cleanTime(end) : null
    if ((start && !from) || (end && !to)) {
      setError('Uhrzeiten bitte als 14:00 schreiben.')
      return
    }
    if (from && to && to < from) {
      setError('Das Ende liegt vor dem Beginn.')
      return
    }
    const payload: EventInput = {
      title: clean,
      date,
      start_time: from,
      end_time: from ? to : null,
      kind,
      subject_id: subjectId,
      location,
      note,
    }
    if (event) await store.updateEvent(event.id, payload)
    else await store.addEvent(payload)
    // Gleich hinterher nach Google — aber ohne Google-Fenster. Klappt das
    // nicht, wartet der Termin im Postfach auf den Knopf in den
    // Einstellungen. Verloren geht er nie: gespeichert ist er längst.
    void store.pushToGoogle(false).catch(() => undefined)
    onClose()
  }

  return createPortal(
    <>
      {/* Ein Klick daneben schließt — wie bei jedem Fenster dieser Art. */}
      <div className="pop-backdrop" onPointerDown={onClose} />

      <div
        ref={box}
        className={docked ? 'pop pop--docked' : 'pop'}
        role="dialog"
        aria-modal="true"
        aria-label={event ? 'Termin bearbeiten' : 'Neuer Termin'}
        style={
          docked
            ? undefined
            : { top: spot?.top ?? -9999, left: spot?.left ?? -9999, width: WIDTH }
        }
      >
        <div className="pop__head">
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            {foreign ? 'Schließen' : 'Abbrechen'}
          </button>
          <strong className="pop__title">{event ? 'Termin' : 'Neu'}</strong>
          {!foreign ? (
            <button type="button" className="btn btn--sm btn--primary" onClick={() => void save()}>
              {event ? 'Sichern' : 'Hinzufügen'}
            </button>
          ) : (
            <span />
          )}
        </div>

        <div className="pop__body">
          {foreign ? (
            <p className="stat__hint">
              Dieser Termin kommt aus einem verbundenen Kalender. Änderungen gehören dorthin — hier
              würden sie beim nächsten Abgleich wieder überschrieben.
            </p>
          ) : null}

          <input
            className="input"
            data-autofocus
            placeholder="Titel"
            aria-label="Titel"
            value={title}
            disabled={foreign}
            onChange={(e) => {
              setTitle(e.target.value)
              setError(null)
            }}
          />

          <input
            className="input"
            placeholder="Ort"
            aria-label="Ort"
            value={location}
            disabled={foreign}
            onChange={(e) => setLocation(e.target.value)}
          />

          <div className="pop__group">
            <label className="check">
              <input
                type="checkbox"
                checked={allDay}
                disabled={foreign}
                onChange={(e) => {
                  if (e.target.checked) {
                    setStart('')
                    setEnd('')
                  } else {
                    setStart('09:00')
                    setEnd('10:00')
                  }
                }}
              />
              Ganztägig
            </label>

            <div className="pop__line">
              <span className="pop__label">Tag</span>
              <input
                className="input input--mini"
                type="date"
                aria-label="Tag"
                value={date}
                disabled={foreign}
                onChange={(e) => setDate(e.target.value)}
              />
            </div>

            {!allDay ? (
              <>
                <div className="pop__line">
                  <span className="pop__label">Beginn</span>
                  <input
                    className="input input--mini"
                    type="time"
                    aria-label="Beginn"
                    value={start}
                    disabled={foreign}
                    onChange={(e) => setStart(e.target.value)}
                  />
                </div>
                <div className="pop__line">
                  <span className="pop__label">Ende</span>
                  <input
                    className="input input--mini"
                    type="time"
                    aria-label="Ende"
                    value={end}
                    disabled={foreign}
                    onChange={(e) => setEnd(e.target.value)}
                  />
                </div>
              </>
            ) : (
              <p className="stat__hint">{formatDateLong(date)}</p>
            )}
          </div>

          <div className="segmented" role="group" aria-label="Art des Termins">
            {KINDS.map((value) => (
              <button
                key={value}
                type="button"
                className="segmented__btn"
                aria-pressed={value === kind}
                disabled={foreign}
                onClick={() => setKind(value)}
              >
                {KIND_LABEL[value]}
              </button>
            ))}
          </div>

          <div className="pop__line">
            <span className="pop__label">Fach</span>
            <select
              className="select input--mini"
              aria-label="Fach"
              value={subjectId ?? ''}
              disabled={foreign}
              onChange={(e) => setSubjectId(e.target.value === '' ? null : e.target.value)}
            >
              <option value="">Ohne Fach</option>
              {store.subjects.map((subject) => (
                <option key={subject.id} value={subject.id}>
                  {subject.name}
                </option>
              ))}
            </select>
            {subjectId ? (
              <span
                className="swatch"
                aria-hidden="true"
                style={{
                  background: seriesColor(store.subjectById.get(subjectId)?.color_slot ?? 0),
                }}
              />
            ) : null}
          </div>

          <textarea
            className="textarea pop__note"
            placeholder="Notiz"
            aria-label="Notiz"
            value={note}
            disabled={foreign}
            onChange={(e) => setNote(e.target.value)}
          />

          {error ? (
            <p role="alert" style={{ color: 'var(--critical)', fontSize: '0.82rem' }}>
              {error}
            </p>
          ) : null}

          {outbound ? (
            <p className="stat__hint">Wird auch in deinen Google-Kalender eingetragen.</p>
          ) : null}

          {event && !foreign ? (
            confirmDelete ? (
              <div className="row row--wrap">
                <span className="stat__hint">Wirklich löschen?</span>
                <span className="spacer" />
                <button
                  type="button"
                  className="btn btn--sm"
                  onClick={() => setConfirmDelete(false)}
                >
                  Nein
                </button>
                <button
                  type="button"
                  className="btn btn--sm btn--danger"
                  onClick={async () => {
                    await store.deleteEvent(event.id)
                    void store.pushToGoogle(false).catch(() => undefined)
                    onClose()
                  }}
                >
                  Ja
                </button>
              </div>
            ) : (
              <button
                type="button"
                className="btn btn--ghost btn--sm btn--danger"
                onClick={() => setConfirmDelete(true)}
              >
                Termin löschen
              </button>
            )
          ) : null}
        </div>
      </div>
    </>,
    document.body,
  )
}
