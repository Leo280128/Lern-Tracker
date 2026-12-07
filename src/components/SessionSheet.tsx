import { useMemo, useState } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { formatMinutes, parseDuration } from '../lib/format'
import { formatDateLong, todayKey } from '../lib/date'
import { seriesColor } from '../lib/palette'
import type { Session } from '../data/types'
import { FocusPicker } from './FocusPicker'
import { Sheet } from './Sheet'

interface Props {
  /** Vorhandene Session bearbeiten, sonst neue anlegen. */
  session?: Session
  initial?: Partial<SessionInput>
  onClose: () => void
}

const QUICK = [15, 25, 30, 45, 60, 90]

export function SessionSheet({ session, initial, onClose }: Props) {
  const store = useStore()
  const subjects = store.subjects

  const [subjectId, setSubjectId] = useState(
    session?.subject_id ?? initial?.subject_id ?? subjects[0]?.id ?? '',
  )
  const [date, setDate] = useState(session?.date ?? initial?.date ?? todayKey())
  const [durationText, setDurationText] = useState(
    String(session?.minutes ?? initial?.minutes ?? ''),
  )
  const [topic, setTopic] = useState(session?.topic ?? '')
  const [note, setNote] = useState(session?.note ?? '')
  const [focus, setFocus] = useState<number | null>(session?.focus ?? null)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const minutes = useMemo(() => parseDuration(durationText), [durationText])

  const save = async () => {
    if (!subjectId) {
      setError('Bitte zuerst ein Fach anlegen.')
      return
    }
    if (minutes == null || minutes <= 0) {
      setError('Dauer bitte als Minuten (90), Stunden (1,5h) oder Uhrzeit (1:30) angeben.')
      return
    }
    const payload = { subject_id: subjectId, date, minutes, topic, note, focus }
    if (session) await store.updateSession(session.id, payload)
    else await store.addSession(payload)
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
                <span
                  className="swatch"
                  aria-hidden="true"
                  style={{ background: seriesColor(subject.color_slot) }}
                />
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
          <label className="field__label" htmlFor="session-duration">
            Dauer
          </label>
          <div className="row row--wrap">
            {QUICK.map((quick) => (
              <button
                key={quick}
                type="button"
                className="btn btn--sm"
                onClick={() => setDurationText(String((parseDuration(durationText) ?? 0) + quick))}
              >
                +{quick}
              </button>
            ))}
            {durationText ? (
              <button type="button" className="btn btn--ghost btn--sm" onClick={() => setDurationText('')}>
                zurücksetzen
              </button>
            ) : null}
          </div>
          <input
            id="session-duration"
            className="input"
            data-autofocus
            inputMode="decimal"
            placeholder="z. B. 90, 1:30 oder 1,5h"
            value={durationText}
            onChange={(event) => setDurationText(event.target.value)}
          />
          <span className="stat__hint">
            {minutes != null && minutes > 0 ? formatMinutes(minutes) : 'Minuten, Stunden oder h:mm'}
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
