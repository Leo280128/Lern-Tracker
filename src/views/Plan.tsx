import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useStore } from '../data/store'
import { Icon } from '../components/Icon'
import { addDays, formatDateShort, todayKey, weekdayLong } from '../lib/date'
import { leftOver, tasksOn } from '../lib/plan'
import type { ISODate, Task } from '../data/types'

const DAYS = 7

/** Lernplan: sieben Tage ab heute, je Tag tippen und Enter. */
export function Plan() {
  const store = useStore()
  const today = todayKey()
  // Gezählt in Wochen ab heute, nicht als festes Datum: bleibt die App über
  // Mitternacht offen, rückt der Plan mit.
  const [week, setWeek] = useState(0)
  const start = addDays(today, week * DAYS)
  const days = Array.from({ length: DAYS }, (_, i) => addDays(start, i))
  const rest = leftOver(store.tasks, today)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Lernplan</h1>
        </div>
      </div>

      <div className="plan">
        <div className="plan__nav">
          <button
            type="button"
            className="btn btn--sm btn--icon"
            onClick={() => setWeek(week - 1)}
            aria-label="Sieben Tage zurück"
          >
            <Icon name="arrowLeft" size={17} />
          </button>
          <span className="plan__range">
            {formatDateShort(start)} – {formatDateShort(addDays(start, DAYS - 1))}
          </span>
          <button
            type="button"
            className="btn btn--sm btn--icon"
            onClick={() => setWeek(week + 1)}
            aria-label="Sieben Tage vor"
          >
            <Icon name="arrowRight" size={17} />
          </button>
          {week !== 0 ? (
            <button type="button" className="btn btn--sm" onClick={() => setWeek(0)}>
              Heute
            </button>
          ) : null}
        </div>

        {week === 0 && rest.length > 0 ? (
          <section className="card plan__day">
            <h2 className="plan__head">Noch offen</h2>
            <ul className="plan__list">
              {rest.map((task) => (
                <Row key={task.id} task={task} today={today} leftover />
              ))}
            </ul>
          </section>
        ) : null}

        {days.map((day) => (
          <Day key={day} day={day} today={today} />
        ))}
      </div>
    </>
  )
}

function dayName(day: ISODate, today: ISODate): string {
  if (day === today) return 'Heute'
  if (day === addDays(today, 1)) return 'Morgen'
  return weekdayLong(day)
}

function Day({ day, today }: { day: ISODate; today: ISODate }) {
  const store = useStore()
  const [text, setText] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const tasks = tasksOn(store.tasks, day)

  // Am Rechner kann man sofort lostippen. Am iPad ginge dabei ungefragt die
  // Tastatur auf, deshalb nur mit Maus oder Trackpad.
  useEffect(() => {
    if (day === todayKey() && window.matchMedia('(pointer: fine)').matches) {
      input.current?.focus({ preventScroll: true })
    }
  }, [day])

  const add = async (event: FormEvent) => {
    event.preventDefault()
    const title = text.trim()
    if (!title) return
    setText('')
    await store.addTask({ title, due: day })
  }

  return (
    <section className="card plan__day">
      <h2 className="plan__head">
        {dayName(day, today)}
        <span className="stat__hint">{formatDateShort(day)}</span>
      </h2>
      {tasks.length > 0 ? (
        <ul className="plan__list">
          {tasks.map((task) => (
            <Row key={task.id} task={task} today={today} />
          ))}
        </ul>
      ) : null}
      <form onSubmit={(event) => void add(event)}>
        <input
          ref={input}
          className="input plan__add"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={`Neues Vorhaben am ${weekdayLong(day)}, ${formatDateShort(day)}`}
          autoComplete="off"
          enterKeyHint="done"
        />
      </form>
    </section>
  )
}

function Row({ task, today, leftover }: { task: Task; today: ISODate; leftover?: boolean }) {
  const store = useStore()
  const [editing, setEditing] = useState(false)
  const [title, setTitle] = useState('')
  const [due, setDue] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const done = task.status === 'done'
  const details = [
    leftover && task.due ? formatDateShort(task.due) : '',
    task.subject_id ? store.subjectById.get(task.subject_id)?.name : '',
    task.note,
  ].filter(Boolean)

  const edit = () => {
    setTitle(task.title)
    setDue(task.due ?? '')
    setConfirmDelete(false)
    setEditing(true)
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    setEditing(false)
    await store.updateTask(task.id, { title: title.trim() || task.title, due: due || null })
  }

  if (editing) {
    return (
      <li>
        <form
          className="plan__edit"
          onSubmit={(event) => void save(event)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setEditing(false)
          }}
        >
          <input
            className="input"
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            aria-label="Vorhaben"
          />
          <input
            className="input plan__date"
            type="date"
            value={due}
            onChange={(event) => setDue(event.target.value)}
            aria-label="Tag"
          />
          <div className="row row--wrap plan__actions">
            <button
              type="button"
              className="btn btn--ghost btn--sm btn--danger"
              onClick={() => {
                if (!confirmDelete) return setConfirmDelete(true)
                void store.deleteTask(task.id)
              }}
            >
              {confirmDelete ? 'Wirklich löschen?' : 'Löschen'}
            </button>
            <span className="spacer" />
            <button type="button" className="btn btn--ghost btn--sm" onClick={() => setEditing(false)}>
              Abbrechen
            </button>
            <button type="submit" className="btn btn--primary btn--sm">
              Speichern
            </button>
          </div>
        </form>
      </li>
    )
  }

  return (
    <li className="plan__item">
      <button
        type="button"
        className="plan__check"
        role="checkbox"
        aria-checked={done}
        aria-label={`Erledigt: ${task.title}`}
        // Unter „Noch offen“ Abgehaktes rückt auf heute: sonst verschwände es
        // auf einen Tag, der nicht mehr zu sehen ist.
        onClick={() =>
          void store.updateTask(task.id, {
            status: done ? 'open' : 'done',
            ...(leftover ? { due: today } : {}),
          })
        }
      >
        <span className="plan__box">{done ? <Icon name="check" size={15} /> : null}</span>
      </button>
      <button type="button" className="plan__text" onClick={edit}>
        <span className={done ? 'plan__title plan__title--done' : 'plan__title'}>{task.title}</span>
        {details.length > 0 ? <span className="plan__meta">{details.join(' · ')}</span> : null}
      </button>
      {leftover ? (
        <button
          type="button"
          className="btn btn--sm"
          onClick={() => void store.updateTask(task.id, { due: today })}
        >
          Auf heute
        </button>
      ) : null}
    </li>
  )
}
