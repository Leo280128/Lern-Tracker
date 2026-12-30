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
  // Die Dauer als Text, damit das Feld auch kurz leer sein darf.
  const [minutesText, setMinutesText] = useState(
    String(session?.minutes ?? initial?.minutes ?? DEFAULT_MINUTES),
  )
  const [topic, setTopic] = useState(session?.topic ?? initial?.topic ?? '')
  const [note, setNote] = useState(session?.note ?? '')
  const [focus, setFocus] = useState<number | null>(session?.focus ?? null)
  // Die Startzeit als „HH:MM“, wie sie im Feld steht. Leer heißt: nicht
  // festgehalten — das Ende rechnet sich aus Start plus Dauer.
  const [start, setStart] = useState(clockValue(session?.started_at ?? initial?.started_at))
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const minutes = Number(minutesText)
  const valid = date !== '' && minutes >= 1 && minutes <= 24 * 60

  // Was in der Liste stehen wird, schon während des Tippens.
  const startStamp = valid && start ? stampFrom(date, start) : null
  const span = startStamp ? clockSpan(startStamp, stampPlus(startStamp, minutes)) : null
  // Läuft ein neuer Eintrag über Mitternacht, landet jedes Stück an seinem Tag.
  const dayParts = !session && startStamp ? splitAtMidnight(startStamp, minutes) : []
  const overMidnight = dayParts.length > 1

  const save = async () => {
    if (!valid) return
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
      <form
        className="entry"
        noValidate
        onSubmit={(event) => {
          event.preventDefault()
          void save()
        }}
      >
        <div className="row row--wrap" role="group" aria-label="Fach">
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

        <div className="entry__row">
          <label className="field">
            <span className="field__label">Minuten</span>
            <input
              className="input num"
              inputMode="numeric"
              autoComplete="off"
              maxLength={4}
              value={minutesText}
              onChange={(event) => setMinutesText(event.target.value.replace(/\D/g, ''))}
              // Antippen markiert alles: die neue Zahl ersetzt die alte.
              onFocus={(event) => event.target.select()}
              onMouseUp={(event) => event.preventDefault()}
            />
          </label>
          <label className="field">
            <span className="field__label">Beginn</span>
            <input
              className="input"
              type="time"
              value={start}
              onChange={(event) => setStart(event.target.value)}
            />
          </label>
          <label className="field entry__date">
            <span className="field__label">Datum</span>
            <input
              className="input"
              type="date"
              value={date}
              max={todayKey()}
              onChange={(event) => setDate(event.target.value)}
            />
          </label>
        </div>

        {span ? <span className="stat__hint">{span}</span> : null}
        {overMidnight ? (
          <span className="stat__hint">
            Über Mitternacht: wird auf {dayParts.length} Tage verteilt (
            {dayParts.map((part) => `${formatMinutes(part.minutes)} am ${formatDateLong(part.date)}`).join(', ')}
            ).
          </span>
        ) : null}

        <label className="field">
          <span className="field__label">Thema</span>
          <input className="input" value={topic} onChange={(event) => setTopic(event.target.value)} />
        </label>

        <div className="entry__focus">
          <span className="field__label">Fokus</span>
          <FocusPicker value={focus} onChange={setFocus} />
        </div>

        <label className="field">
          <span className="field__label">Notiz</span>
          {/* Eine Zeile hoch, bis mehr drinsteht. */}
          <textarea
            className="textarea entry__note"
            rows={Math.min(4, note.split('\n').length)}
            value={note}
            onChange={(event) => setNote(event.target.value)}
          />
        </label>

        {error ? (
          <p role="alert" style={{ color: 'var(--critical)', fontSize: '0.86rem' }}>
            {error}
          </p>
        ) : null}

        <div className="entry__actions">
          {session ? (
            <button
              type="button"
              className="btn btn--ghost btn--danger"
              onClick={async () => {
                if (!confirmDelete) return setConfirmDelete(true)
                await store.deleteSession(session.id)
                onClose()
              }}
            >
              {confirmDelete ? 'Wirklich löschen?' : 'Löschen'}
            </button>
          ) : null}
          <button type="submit" className="btn btn--primary" disabled={!valid}>
            Speichern
          </button>
        </div>
      </form>
    </Sheet>
  )
}
