import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { WeekBars } from '../charts/WeekBars'
import { getMeta, setMeta } from '../data/db'
import { newId } from '../data/ids'
import { formatRelativeDay, todayKey } from '../lib/date'
import { formatMinutes, formatStopwatch } from '../lib/format'
import {
  normalizeSide,
  runningSeconds,
  SIDE_NAME_MAX,
  sideWeek,
  startSide,
  stopSide,
  type SideTime,
} from '../lib/sideTime'
import { Icon } from './Icon'

/** Schlüssel im `meta`-Speicher. Der bleibt auf diesem Gerät. */
const KEY = 'sideTime'
/** Zum Nachtragen für heute. */
const QUICK = [5, 15, 30]
/** So viele Einträge stehen zum Löschen bereit, die jüngsten zuerst. */
const SHOWN = 8

/**
 * Eine eigene Zeit neben dem Lernen, mit selbst gewähltem Namen: Stoppuhr,
 * Nachtragen und die laufende Woche. Zählt nirgends als Lernzeit.
 */
export function SideTracker() {
  const [side, setSide] = useState<SideTime | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState('')

  useEffect(() => {
    void getMeta<unknown>(KEY).then((value) => setSide(normalizeSide(value)))
  }, [])

  // Vor jeder Änderung frisch gelesen: In einem zweiten Fenster kann die Uhr
  // inzwischen gestartet oder gestoppt worden sein.
  const change = useCallback(async (step: (current: SideTime) => SideTime) => {
    const next = step(normalizeSide(await getMeta<unknown>(KEY)))
    await setMeta(KEY, next)
    setNow(Date.now())
    setSide(next)
  }, [])

  const running = side?.startedAt != null
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [running])

  if (!side) return null

  const rename = (event: FormEvent) => {
    event.preventDefault()
    const name = draft.trim()
    if (!name) return
    void change((current) => normalizeSide({ ...current, name }))
    setOpen(false)
  }

  const nameForm = (button: string) => (
    <form className="row" onSubmit={rename}>
      <input
        className="input"
        value={draft}
        maxLength={SIDE_NAME_MAX}
        placeholder="Name"
        aria-label="Name der eigenen Zeit"
        onChange={(event) => setDraft(event.target.value)}
      />
      <button type="submit" className="btn btn--primary" disabled={!draft.trim()}>
        {button}
      </button>
    </form>
  )

  if (!side.name) {
    return (
      <div className="card">
        <div className="card__head">
          <span className="card__title">Eigene Zeit</span>
        </div>
        {nameForm('Anlegen')}
        <p className="stat__hint" style={{ marginTop: 8 }}>
          Läuft getrennt vom Lernen und bleibt auf diesem Gerät.
        </p>
      </div>
    )
  }

  const today = todayKey()
  const week = sideWeek(side, today)
  const doneToday = week.points.find((p) => p.date === today)?.minutes ?? 0
  const latest = side.entries.slice(-SHOWN).reverse()

  return (
    <div className="card">
      <div className="card__head">
        <span className="card__title">{side.name}</span>
        <span className="spacer" />
        <span className="num badge">{formatMinutes(doneToday)} heute</span>
        <button
          type="button"
          className="btn btn--sm btn--icon"
          aria-label={`${side.name} einstellen`}
          aria-expanded={open}
          onClick={() => {
            setDraft(side.name)
            setOpen((on) => !on)
          }}
        >
          <Icon name="gear" size={20} />
        </button>
      </div>

      {open ? (
        <div className="sidetime__edit">
          {nameForm('Umbenennen')}
          {latest.length > 0 ? (
            <ul className="sidetime__list">
              {latest.map((entry) => (
                <li key={entry.id}>
                  <span>{formatRelativeDay(entry.date, today)}</span>
                  <span className="spacer" />
                  <span className="num">{formatMinutes(entry.minutes)}</span>
                  <button
                    type="button"
                    className="btn btn--ghost btn--sm btn--danger"
                    aria-label={`${formatMinutes(entry.minutes)} löschen, ${formatRelativeDay(entry.date, today)}`}
                    onClick={() =>
                      void change((current) => ({
                        ...current,
                        entries: current.entries.filter((e) => e.id !== entry.id),
                      }))
                    }
                  >
                    Löschen
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      <div className="row row--wrap sidetime__run">
        <span className="sidetime__clock num">
          {formatStopwatch(runningSeconds(side, now)).replace(/^00:/, '')}
        </span>
        <span className="spacer" />
        {running ? (
          <>
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={() => void change((current) => stopSide(current, Date.now(), newId))}
            >
              Eintragen
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => void change((current) => ({ ...current, startedAt: null }))}
            >
              Verwerfen
            </button>
          </>
        ) : (
          <>
            {QUICK.map((minutes) => (
              <button
                key={minutes}
                type="button"
                className="chip"
                aria-label={`${minutes} Minuten für heute nachtragen`}
                onClick={() =>
                  void change((current) => ({
                    ...current,
                    entries: [...current.entries, { id: newId(), date: todayKey(), minutes }],
                  }))
                }
              >
                +{minutes} min
              </button>
            ))}
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={() => void change((current) => startSide(current, Date.now()))}
            >
              <Icon name="play" size={15} /> Start
            </button>
          </>
        )}
      </div>

      <WeekBars points={week.points} goals={[]} today={today} what={side.name} />
      <p className="stat__hint" style={{ marginTop: 10 }}>
        {formatMinutes(week.total)} diese Woche, {formatMinutes(week.previous)} letzte Woche
      </p>
    </div>
  )
}
