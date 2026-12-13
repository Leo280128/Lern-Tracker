import { useState } from 'react'
import { useStore, type TaskInput } from '../data/store'
import { formatDateLong } from '../lib/date'
import { seriesColor } from '../lib/palette'
import { PRIORITY_LABEL, TASK_COLUMNS } from '../lib/tasks'
import type { Task, TaskPriority, TaskStatus } from '../data/types'
import { Sheet } from './Sheet'

interface Props {
  /** Vorhandene Aufgabe bearbeiten, sonst eine neue anlegen. */
  task?: Task
  /** Spalte, in der eine neue Karte landet. */
  initialStatus?: TaskStatus
  onClose: () => void
}

const PRIORITIES: TaskPriority[] = ['low', 'normal', 'high']

export function TaskSheet({ task, initialStatus, onClose }: Props) {
  const store = useStore()

  const [title, setTitle] = useState(task?.title ?? '')
  const [subjectId, setSubjectId] = useState<string | null>(task?.subject_id ?? null)
  const [status, setStatus] = useState<TaskStatus>(task?.status ?? initialStatus ?? 'open')
  const [priority, setPriority] = useState<TaskPriority>(task?.priority ?? 'normal')
  const [due, setDue] = useState(task?.due ?? '')
  const [note, setNote] = useState(task?.note ?? '')
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const save = async () => {
    const clean = title.trim()
    if (!clean) {
      setError('Ohne Titel weiß die Karte nicht, wofür sie steht.')
      return
    }
    const payload: TaskInput = {
      title: clean,
      subject_id: subjectId,
      status,
      priority,
      due: due || null,
      note,
    }
    if (task) await store.updateTask(task.id, payload)
    else await store.addTask(payload)
    onClose()
  }

  return (
    <Sheet title={task ? 'Aufgabe bearbeiten' : 'Neue Aufgabe'} onClose={onClose}>
      <div className="stack">
        <div className="field">
          <label className="field__label" htmlFor="task-title">
            Was ist zu tun?
          </label>
          <input
            id="task-title"
            className="input"
            data-autofocus
            placeholder="z. B. Mathe Übungsblatt 7"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value)
              setError(null)
            }}
          />
        </div>

        <div className="field">
          <span className="field__label">Fach</span>
          <div className="row row--wrap">
            <button
              type="button"
              className="chip"
              aria-pressed={subjectId === null}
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
          <label className="field__label" htmlFor="task-due">
            Fällig <span style={{ fontWeight: 400 }}>(optional)</span>
          </label>
          <input
            id="task-due"
            className="input"
            type="date"
            value={due}
            onChange={(event) => setDue(event.target.value)}
          />
          <span className="stat__hint">
            {due ? formatDateLong(due) : 'Ohne Frist steht die Karte einfach in ihrer Spalte.'}
          </span>
        </div>

        <div className="field">
          <span className="field__label">Dringlichkeit</span>
          <div className="segmented" role="group" aria-label="Dringlichkeit">
            {PRIORITIES.map((value) => (
              <button
                key={value}
                type="button"
                className="segmented__btn"
                aria-pressed={value === priority}
                onClick={() => setPriority(value)}
              >
                {PRIORITY_LABEL[value]}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field__label">Spalte</span>
          <div className="segmented" role="group" aria-label="Spalte">
            {TASK_COLUMNS.map((column) => (
              <button
                key={column.id}
                type="button"
                className="segmented__btn"
                aria-pressed={column.id === status}
                onClick={() => setStatus(column.id)}
              >
                {column.label}
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="field__label" htmlFor="task-note">
            Notiz <span style={{ fontWeight: 400 }}>(optional)</span>
          </label>
          <textarea
            id="task-note"
            className="textarea"
            placeholder="Seiten, Abgabeform, was dir sonst einfällt"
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

      {task ? (
        <div style={{ marginTop: 12 }}>
          {confirmDelete ? (
            <div className="row row--wrap">
              <span className="stat__hint">Aufgabe wirklich löschen?</span>
              <span className="spacer" />
              <button type="button" className="btn btn--sm" onClick={() => setConfirmDelete(false)}>
                Nein
              </button>
              <button
                type="button"
                className="btn btn--sm btn--danger"
                onClick={async () => {
                  await store.deleteTask(task.id)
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
              Aufgabe löschen
            </button>
          )}
        </div>
      ) : null}
    </Sheet>
  )
}
