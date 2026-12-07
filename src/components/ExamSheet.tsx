import { useState } from 'react'
import { useStore } from '../data/store'
import { formatMinutes, parseDuration } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { addDays, todayKey } from '../lib/date'
import type { Exam } from '../data/types'
import { Sheet } from './Sheet'

interface Props {
  exam?: Exam
  onClose: () => void
}

export function ExamSheet({ exam, onClose }: Props) {
  const store = useStore()
  const [subjectId, setSubjectId] = useState(exam?.subject_id ?? store.subjects[0]?.id ?? '')
  const [title, setTitle] = useState(exam?.title ?? '')
  const [date, setDate] = useState(exam?.date ?? addDays(todayKey(), 14))
  const [budget, setBudget] = useState(exam?.target_minutes ? String(exam.target_minutes) : '')
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const parsedBudget = budget.trim() === '' ? null : parseDuration(budget)

  const save = async () => {
    if (!subjectId) {
      setError('Bitte zuerst ein Fach anlegen.')
      return
    }
    if (!title.trim()) {
      setError('Gib der Prüfung einen Namen.')
      return
    }
    if (budget.trim() !== '' && (parsedBudget == null || parsedBudget <= 0)) {
      setError('Budget bitte als Minuten (600) oder Stunden (10h) angeben.')
      return
    }
    const payload = { subject_id: subjectId, title, date, target_minutes: parsedBudget }
    if (exam) await store.updateExam(exam.id, payload)
    else await store.addExam(payload)
    onClose()
  }

  return (
    <Sheet title={exam ? 'Prüfung bearbeiten' : 'Prüfung anlegen'} onClose={onClose}>
      <div className="stack">
        <div className="field">
          <span className="field__label">Fach</span>
          <div className="row row--wrap">
            {store.subjects.map((subject) => (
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
          </div>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="exam-title">
            Was steht an?
          </label>
          <input
            id="exam-title"
            className="input"
            data-autofocus
            placeholder="z. B. Klausur Analysis"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="exam-date">
            Termin
          </label>
          <input
            id="exam-date"
            className="input"
            type="date"
            value={date}
            onChange={(event) => setDate(event.target.value)}
          />
        </div>

        <div className="field">
          <label className="field__label" htmlFor="exam-budget">
            Lernzeit-Budget <span style={{ fontWeight: 400 }}>(optional)</span>
          </label>
          <input
            id="exam-budget"
            className="input"
            inputMode="decimal"
            placeholder="z. B. 600 oder 10h"
            value={budget}
            onChange={(event) => setBudget(event.target.value)}
          />
          <span className="stat__hint">
            {parsedBudget != null && parsedBudget > 0
              ? `${formatMinutes(parsedBudget)} geplant — daraus wird die nötige Zeit pro Tag berechnet.`
              : 'Ohne Budget zeigt die App nur den Countdown und die investierte Zeit.'}
          </span>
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

      {exam ? (
        <div style={{ marginTop: 12 }}>
          {confirmDelete ? (
            <div className="row row--wrap">
              <span className="stat__hint">Prüfung wirklich löschen?</span>
              <span className="spacer" />
              <button type="button" className="btn btn--sm" onClick={() => setConfirmDelete(false)}>
                Nein
              </button>
              <button
                type="button"
                className="btn btn--sm btn--danger"
                onClick={async () => {
                  await store.deleteExam(exam.id)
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
              Prüfung löschen
            </button>
          )}
        </div>
      ) : null}
    </Sheet>
  )
}
