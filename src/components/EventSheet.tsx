import { useState } from 'react'
import { useStore, type EventInput } from '../data/store'
import { cleanTime, KIND_LABEL, KINDS } from '../lib/agenda'
import { formatDateLong, todayKey } from '../lib/date'
import { seriesColor } from '../lib/palette'
import type { CalEvent, EventKind } from '../data/types'
import { Sheet } from './Sheet'
import { getGoogleConfig } from '../data/google/config'

interface Props {
  event?: CalEvent
  /** Tag, auf den ein neuer Termin fällt. */
  initialDate?: string
  onClose: () => void
}

export function EventSheet({ event, initialDate, onClose }: Props) {
  const store = useStore()

  const [title, setTitle] = useState(event?.title ?? '')
  const [date, setDate] = useState(event?.date ?? initialDate ?? todayKey())
  const [start, setStart] = useState(event?.start_time ?? '')
  const [end, setEnd] = useState(event?.end_time ?? '')
  const [kind, setKind] = useState<EventKind>(event?.kind ?? 'exam')
  const [subjectId, setSubjectId] = useState<string | null>(event?.subject_id ?? null)
  const [location, setLocation] = useState(event?.location ?? '')
  const [note, setNote] = useState(event?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  /**
   * Termine aus einem fremden Kalender gehören dort hin, nicht hierher —
   * außer es ist der Kalender, in den diese App selbst schreiben darf. Den
   * darf man hier bearbeiten, die Änderung geht mit.
   */
  const target = getGoogleConfig().writeCalendar
  const foreign =
    event !== undefined && event.source !== 'local' && event.external_calendar !== target
  /** Geht dieser Termin nach dem Speichern nach Google? */
  const outbound = target !== null && !foreign && (!event || !event.external_id || event.external_calendar === target)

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

  return (
    <Sheet title={event ? 'Termin bearbeiten' : 'Neuer Termin'} onClose={onClose}>
      <div className="stack">
        {foreign ? (
          <p className="stat__hint">
            Dieser Termin kommt aus einem verbundenen Kalender. Änderungen gehören dorthin — hier
            würden sie beim nächsten Abgleich wieder überschrieben.
          </p>
        ) : null}

        {outbound ? (
          <p className="stat__hint">Wird auch in deinen Google-Kalender eingetragen.</p>
        ) : null}

        <div className="field">
          <label className="field__label" htmlFor="event-title">
            Worum geht es?
          </label>
          <input
            id="event-title"
            className="input"
            data-autofocus
            placeholder="z. B. Klausur Analysis"
            value={title}
            disabled={foreign}
            onChange={(e) => {
              setTitle(e.target.value)
              setError(null)
            }}
          />
        </div>

        <div className="field">
          <span className="field__label">Art</span>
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
        </div>

        <div className="field">
          <label className="field__label" htmlFor="event-date">
            Tag
          </label>
          <input
            id="event-date"
            className="input"
            type="date"
            value={date}
            disabled={foreign}
            onChange={(e) => setDate(e.target.value)}
          />
          <span className="stat__hint">{formatDateLong(date)}</span>
        </div>

        <div className="row row--wrap">
          <div className="field" style={{ flex: '1 1 140px' }}>
            <label className="field__label" htmlFor="event-start">
              Beginn <span style={{ fontWeight: 400 }}>(optional)</span>
            </label>
            <input
              id="event-start"
              className="input"
              type="time"
              value={start}
              disabled={foreign}
              onChange={(e) => setStart(e.target.value)}
            />
          </div>
          <div className="field" style={{ flex: '1 1 140px' }}>
            <label className="field__label" htmlFor="event-end">
              Ende <span style={{ fontWeight: 400 }}>(optional)</span>
            </label>
            <input
              id="event-end"
              className="input"
              type="time"
              value={end}
              disabled={foreign || !start}
              onChange={(e) => setEnd(e.target.value)}
            />
          </div>
        </div>
        <span className="stat__hint" style={{ marginTop: -6 }}>
          Ohne Beginn gilt der Termin für den ganzen Tag.
        </span>

        <div className="field">
          <span className="field__label">Fach</span>
          <div className="row row--wrap">
            <button
              type="button"
              className="chip"
              aria-pressed={subjectId === null}
              disabled={foreign}
              onClick={() => setSubjectId(null)}
              style={{
                borderColor: subjectId === null ? 'var(--accent)' : undefined,
                background: subjectId === null ? 'var(--accent-wash)' : undefined,
              }}
            >
              Ohne Fach
            </button>
            {store.subjects.map((subject) => (
              <button
                key={subject.id}
                type="button"
                className="chip"
                aria-pressed={subject.id === subjectId}
                disabled={foreign}
                onClick={() => setSubjectId(subject.id)}
                style={{
                  borderColor: subject.id === subjectId ? 'var(--accent)' : undefined,
                  background: subject.id === subjectId ? 'var(--accent-wash)' : undefined,
                }}
              >
                <span
                  className="swatch"
                  aria-hidden="true"
                  style={{ background: seriesColor(subject.color_slot) }}
                />
                {subject.name}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="event-place">
            Ort <span style={{ fontWeight: 400 }}>(optional)</span>
          </label>
          <input
            id="event-place"
            className="input"
            placeholder="z. B. Raum 204"
            value={location}
            disabled={foreign}
            onChange={(e) => setLocation(e.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="event-note">
            Notiz <span style={{ fontWeight: 400 }}>(optional)</span>
          </label>
          <textarea
            id="event-note"
            className="textarea"
            placeholder="Was mitbringen, was lernen?"
            value={note}
            disabled={foreign}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>

        {error ? (
          <p role="alert" style={{ color: 'var(--critical)', fontSize: '0.86rem' }}>
            {error}
          </p>
        ) : null}
      </div>

      <div className="sheet__actions">
        <button type="button" className="btn" onClick={onClose}>
          {foreign ? 'Schließen' : 'Abbrechen'}
        </button>
        {!foreign ? (
          <button type="button" className="btn btn--primary" onClick={() => void save()}>
            Speichern
          </button>
        ) : null}
      </div>

      {event && !foreign ? (
        <div style={{ marginTop: 12 }}>
          {confirmDelete ? (
            <div className="row row--wrap">
              <span className="stat__hint">Termin wirklich löschen?</span>
              <span className="spacer" />
              <button type="button" className="btn btn--sm" onClick={() => setConfirmDelete(false)}>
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
                Ja, löschen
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
          )}
        </div>
      ) : null}
    </Sheet>
  )
}
