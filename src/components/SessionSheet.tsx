import { useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { formatMinutes } from '../lib/format'
import {
  clockSpan,
  clockValue,
  formatDateLong,
  splitAtMidnight,
  stampFrom,
  stampPlus,
  todayKey,
} from '../lib/date'
import type { Session } from '../data/types'
import { DurationWheel } from './DurationWheel'
import { FocusPicker } from './FocusPicker'
import { Sheet } from './Sheet'

interface Props {
  /** Vorhandene Session bearbeiten, sonst neue anlegen. */
  session?: Session
  initial?: Partial<SessionInput>
  onClose: () => void
}

/** Vorgabe für einen neuen Eintrag — eine halbe Stunde ist der häufigste Fall. */
const DEFAULT_MINUTES = 30

export function SessionSheet({ session, initial, onClose }: Props) {
  const store = useStore()
  const subjects = store.subjects

  const [subjectId, setSubjectId] = useState(
    session?.subject_id ?? initial?.subject_id ?? subjects[0]?.id ?? '',
  )
  const [date, setDate] = useState(session?.date ?? initial?.date ?? todayKey())
  const [minutes, setMinutes] = useState(session?.minutes ?? initial?.minutes ?? DEFAULT_MINUTES)
  const [topic, setTopic] = useState(session?.topic ?? initial?.topic ?? '')
  const [note, setNote] = useState(session?.note ?? '')
  const [focus, setFocus] = useState<number | null>(session?.focus ?? null)
  // Die Startzeit als „HH:MM“, wie sie im Feld steht. Leer heißt: nicht
  // festgehalten — das Ende rechnet sich aus Start plus Dauer.
  const [start, setStart] = useState(clockValue(session?.started_at ?? initial?.started_at))
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  // Was in der Liste stehen wird, schon während des Tippens.
  const startStamp = start ? stampFrom(date, start) : null
  const span = startStamp ? clockSpan(startStamp, stampPlus(startStamp, minutes)) : null
  // Läuft ein neuer Eintrag über Mitternacht, landet jedes Stück an seinem Tag.
  const dayParts = !session && startStamp ? splitAtMidnight(startStamp, minutes) : []
  const overMidnight = dayParts.length > 1

  const save = async () => {
    if (!subjectId) {
      setError('Bitte zuerst ein Fach anlegen.')
      return
    }
    const started_at = start ? stampFrom(date, start) : null
    const payload = {
      subject_id: subjectId,
      date,
      minutes,
      topic,
      note,
      focus,
      started_at,
      // Das Ende wird nicht getippt, sondern gerechnet: wer die Dauer
      // später korrigiert, müsste sonst zwei Felder nachziehen.
      ended_at: started_at ? stampPlus(started_at, minutes) : null,
      source: session?.source ?? initial?.source,
    }
    if (session) await store.updateSession(session.id, payload)
    else if (started_at && splitAtMidnight(started_at, minutes).length > 1) {
      for (const part of splitAtMidnight(started_at, minutes)) {
        await store.addSession({ ...payload, ...part })
      }
    } else await store.addSession(payload)
    onClose()
  }

  return (
    <Sheet title={session ? 'Eintrag bearbeiten' : 'Zeit eintragen'} onClose={onClose}>
      <div className="stack">
        <div className="field">
          <span className="field__label">Fach</span>
          <div className="row row--wrap">
            {subjects.map((subject) => (
              <button
                key={subject.id}
                type="button"
                className="chip"
                aria-pressed={subject.id === subjectId}
                onClick={() => setSubjectId(subject.id)}
                style={{
                  borderColor: subject.id === subjectId ? 'var(--accent)' : undefined,
                  background: subject.id === subjectId ? 'var(--accent-wash)' : undefined,
                }}
              >
                {subject.name}
              </button>
            ))}
            {subjects.length === 0 ? (
              <span className="stat__hint">Noch kein Fach — lege eins in den Einstellungen an.</span>
            ) : null}
          </div>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="session-date">
            Datum
          </label>
          <input
            id="session-date"
            className="input"
            type="date"
            value={date}
            max={todayKey()}
            onChange={(event) => setDate(event.target.value)}
          />
          <span className="stat__hint">{formatDateLong(date)}</span>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="session-start">
            Beginn <span style={{ fontWeight: 400 }}>(optional)</span>
          </label>
          <input
            id="session-start"
            className="input"
            type="time"
            value={start}
            onChange={(event) => setStart(event.target.value)}
          />
          <span className="stat__hint">
            {span ?? 'Ohne Uhrzeit steht beim Eintrag nur die Dauer.'}
          </span>
          {overMidnight ? (
            <span className="stat__hint">
              Über Mitternacht: wird auf {dayParts.length} Tage verteilt (
              {dayParts.map((part) => `${formatMinutes(part.minutes)} am ${formatDateLong(part.date)}`).join(', ')}
              ).
            </span>
          ) : null}
        </div>

        <div className="field">
          <span className="field__label">Dauer</span>
          <DurationWheel minutes={minutes} onChange={setMinutes} />
          <span className="stat__hint" style={{ textAlign: 'center' }}>
            {formatMinutes(minutes)}
          </span>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="session-topic">
            Thema <span style={{ fontWeight: 400 }}>(optional)</span>
          </label>
          <input
            id="session-topic"
            className="input"
            placeholder="z. B. Integralrechnung, Vokabeln Unit 4"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
          />
        </div>

        <div className="field">
          <span className="field__label">Fokus</span>
          <FocusPicker value={focus} onChange={setFocus} />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="session-note">
            Notiz <span style={{ fontWeight: 400 }}>(optional)</span>
          </label>
          <textarea
            id="session-note"
            className="textarea"
            placeholder="Was lief gut, was nicht?"
            value={note}
            onChange={(event) => setNote(event.target.value)}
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
          Abbrechen
        </button>
        <button type="button" className="btn btn--primary" onClick={() => void save()}>
          Speichern
        </button>
      </div>

      {session ? (
        <div style={{ marginTop: 12 }}>
          {confirmDelete ? (
            <div className="row row--wrap">
              <span className="stat__hint">Eintrag wirklich löschen?</span>
              <span className="spacer" />
              <button type="button" className="btn btn--sm" onClick={() => setConfirmDelete(false)}>
                Nein
              </button>
              <button
                type="button"
                className="btn btn--sm btn--danger"
                onClick={async () => {
                  await store.deleteSession(session.id)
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
              Eintrag löschen
            </button>
          )}
        </div>
      ) : null}
    </Sheet>
  )
}
