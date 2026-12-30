import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { useStore, type SessionInput } from '../data/store'
import { Icon } from '../components/Icon'
import { SessionSheet } from '../components/SessionSheet'
import {
  addDays,
  clockValue,
  formatDateLong,
  formatRelativeDay,
  splitAtMidnight,
  stampFrom,
  stampPlus,
  todayKey,
  weekdayLong,
} from '../lib/date'
import { formatMinutes } from '../lib/format'
import { stagger } from '../lib/motion'
import { entryLine, parseQuickEntry } from '../lib/quickEntry'
import { goalForDate, sumMinutes } from '../lib/stats'
import type { ISODate, Session } from '../data/types'

/** Eintragen in einer Zeile: tippen, Enter. Darunter der gewählte Tag. */
export function Log() {
  const store = useStore()
  const subjects = store.subjects
  const today = todayKey()
  // Null heißt „heute“: bleibt die App über Mitternacht offen, landet der
  // nächste Eintrag am neuen Tag und nicht still am alten.
  const [picked, setPicked] = useState<ISODate | null>(null)
  const [text, setText] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [sheet, setSheet] = useState<{ session?: Session; initial?: Partial<SessionInput> } | null>(null)
  const input = useRef<HTMLInputElement>(null)

  // Am Rechner kann man sofort lostippen. Am iPad ginge dabei ungefragt die
  // Tastatur auf, deshalb nur mit Maus oder Trackpad.
  useEffect(() => {
    if (window.matchMedia('(pointer: fine)').matches) input.current?.focus({ preventScroll: true })
  }, [])

  const selected = picked ?? today
  const editing = store.sessions.find((s) => s.id === editingId)
  const parsed = parseQuickEntry(text, subjects)
  const typed = text.trim() !== ''
  const ready = parsed.subjectId !== null && parsed.minutes !== null
  const subjectName = subjects.find((s) => s.id === parsed.subjectId)?.name

  const daySessions = store.sessions
    .filter((s) => s.date === selected)
    .sort((a, b) => (a.started_at ?? a.created_at).localeCompare(b.started_at ?? b.created_at))
  const dayMinutes = sumMinutes(daySessions)
  const dayGoal = goalForDate(store.settings.daily_goals, selected)

  const reset = () => {
    setText('')
    setEditingId(null)
    setConfirmDelete(false)
  }

  const go = (date: ISODate) => {
    setPicked(date >= today ? null : date)
    // Eine angefangene neue Zeile darf den Tag wechseln, eine Bearbeitung nicht.
    if (editingId) reset()
  }

  const edit = (session: Session) => {
    const line = entryLine(
      {
        subjectId: session.subject_id,
        minutes: session.minutes,
        start: clockValue(session.started_at),
        topic: session.topic,
      },
      subjects,
    )
    // Was sich nicht als Zeile schreiben lässt, geht gleich ins Formular.
    if (line === null) {
      reset()
      setSheet({ session })
      return
    }
    setText(line)
    setEditingId(session.id)
    setConfirmDelete(false)
    input.current?.focus()
  }

  /** Uhrzeit der Zeile als Stempel, für einen neuen oder bearbeiteten Eintrag. */
  const stamps = (date: ISODate, minutes: number) => {
    const { start } = parsed
    // Unveränderte Uhrzeit behält ihren Stempel: die Stoppuhr zählt Pausen
    // nicht mit, ihr Ende ist also nicht einfach Beginn plus Dauer.
    const sameStart = editing !== undefined && clockValue(editing.started_at) === start
    const started_at = sameStart ? editing.started_at : start ? stampFrom(date, start) : null
    const ended_at =
      sameStart && editing.minutes === minutes
        ? editing.ended_at
        : started_at
          ? stampPlus(started_at, minutes)
          : null
    return { started_at, ended_at }
  }

  const save = async (event: FormEvent) => {
    event.preventDefault()
    const { subjectId, minutes, topic } = parsed
    if (subjectId === null || minutes === null) return
    const date = editing?.date ?? selected
    const { started_at, ended_at } = stamps(date, minutes)
    const payload = { subject_id: subjectId, date, minutes, topic, started_at, ended_at }

    reset()
    if (editing) await store.updateSession(editing.id, payload)
    else {
      const parts = started_at ? splitAtMidnight(started_at, minutes) : []
      if (parts.length > 1) {
        for (const part of parts) await store.addSession({ ...payload, ...part })
      } else await store.addSession(payload)
    }
  }

  const openForm = () => {
    // Was in der Zeile schon geändert ist, nimmt das Formular mit.
    const minutes = parsed.minutes ?? editing?.minutes
    setSheet(
      editing
        ? {
            session: {
              ...editing,
              subject_id: parsed.subjectId ?? editing.subject_id,
              minutes: minutes!,
              topic: parsed.topic,
              ...stamps(editing.date, minutes!),
            },
          }
        : {
            initial: {
              subject_id: parsed.subjectId ?? undefined,
              date: selected,
              minutes,
              started_at: parsed.start ? stampFrom(selected, parsed.start) : null,
              topic: parsed.topic,
            },
          },
    )
    reset()
  }

  const dayName =
    selected === today || selected === addDays(today, -1)
      ? formatRelativeDay(selected, today)
      : weekdayLong(selected)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Eintragen</h1>
        </div>
      </div>

      <div className="quick">
        <div className="quick__day">
          <button
            type="button"
            className="btn btn--sm btn--icon"
            onClick={() => go(addDays(selected, -1))}
            aria-label="Tag zurück"
          >
            <Icon name="arrowLeft" size={17} />
          </button>
          {/* Das Datum ist selbst der Knopf zum Springen — Tag für Tag mit den
              Pfeilen wäre für Altes zu weit. */}
          <label className="quick__when">
            <span className="quick__dayname">{dayName}</span>
            <span className="stat__hint">{formatDateLong(selected)}</span>
            <input
              type="date"
              value={selected}
              max={today}
              aria-label="Tag wählen"
              onClick={(event) => {
                try {
                  event.currentTarget.showPicker()
                } catch {
                  /* Ältere Browser öffnen den Kalender von selbst. */
                }
              }}
              onChange={(event) => event.target.value && go(event.target.value)}
            />
          </label>
          <button
            type="button"
            className="btn btn--sm btn--icon"
            onClick={() => go(addDays(selected, 1))}
            aria-label="Tag vor"
            disabled={selected >= today}
          >
            <Icon name="arrowRight" size={17} />
          </button>
        </div>

        <form className="quick__bar" onSubmit={(event) => void save(event)}>
          <input
            ref={input}
            className="quick__input"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') reset()
            }}
            aria-label="Fach, Dauer und Thema"
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="done"
          />
          <button type="submit" className="btn btn--primary" disabled={!ready}>
            {editing ? 'Speichern' : 'Eintragen'}
          </button>
        </form>

        <div className="quick__under">
          <div className="quick__tokens" aria-live="polite">
            {subjects.length === 0 ? (
              <span className="stat__hint">Noch kein Fach — lege eins in den Einstellungen an.</span>
            ) : !typed ? null : (
              <>
                <span className={`quick__token${subjectName ? '' : ' quick__token--miss'}`}>
                  {subjectName ??
                    (parsed.ambiguous.length > 0 ? parsed.ambiguous.join(' oder ') + '?' : 'Fach fehlt')}
                </span>
                <span className={`quick__token${parsed.minutes === null ? ' quick__token--miss' : ''}`}>
                  {parsed.minutes === null ? 'Dauer fehlt' : formatMinutes(parsed.minutes)}
                </span>
                {parsed.start ? <span className="quick__token">ab {parsed.start}</span> : null}
                {parsed.topic ? <span className="quick__token">{parsed.topic}</span> : null}
              </>
            )}
          </div>
          <div className="quick__actions">
            <button type="button" className="btn btn--ghost btn--sm" onClick={openForm}>
              Alle Felder
            </button>
            {editing ? (
              <>
                <button type="button" className="btn btn--ghost btn--sm" onClick={reset}>
                  Abbrechen
                </button>
                <button
                  type="button"
                  className="btn btn--ghost btn--sm btn--danger"
                  onClick={() => {
                    if (!confirmDelete) return setConfirmDelete(true)
                    reset()
                    void store.deleteSession(editing.id)
                  }}
                >
                  {confirmDelete ? 'Wirklich löschen?' : 'Löschen'}
                </button>
              </>
            ) : null}
          </div>
        </div>

        {daySessions.length > 0 ? (
          <div className="card quick__card">
            <ul className="quick__list">
              {daySessions.map((session, index) => {
                const details = [
                  clockValue(session.started_at),
                  session.topic,
                  session.focus != null ? `Fokus ${session.focus}/5` : '',
                  session.note,
                ].filter(Boolean)
                return (
                  <li
                    key={session.id}
                    className="row-in"
                    style={{ animationDelay: stagger(index, daySessions.length, 260) } as CSSProperties}
                  >
                    <button
                      type="button"
                      className="btn btn--ghost srow"
                      aria-pressed={session.id === editingId}
                      onClick={() => edit(session)}
                    >
                      <span className="quick__text">
                        <span style={{ fontWeight: 600 }}>
                          {store.subjectById.get(session.subject_id)?.name ?? 'Gelöschtes Fach'}
                        </span>
                        <span className="quick__meta">{details.join(' · ')}</span>
                      </span>
                      <span className="num quick__min">{formatMinutes(session.minutes)}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
            <p className="quick__total">
              <strong className="num">{formatMinutes(dayMinutes)}</strong>
              {dayGoal > 0 ? (
                <span className={dayMinutes >= dayGoal ? 'quick__done' : 'stat__hint'}>
                  {' '}
                  von {formatMinutes(dayGoal)}
                </span>
              ) : null}
            </p>
          </div>
        ) : (
          <p className="empty">
            Noch nichts eingetragen.
            {dayGoal > 0 ? ` Tagesziel ${formatMinutes(dayGoal)}.` : ''}
          </p>
        )}

      </div>

      {sheet ? (
        <SessionSheet session={sheet.session} initial={sheet.initial} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}
