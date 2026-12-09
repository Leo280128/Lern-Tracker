import { useCallback, useMemo, useState } from 'react'
import { useStore } from '../data/store'
import { GoalRing } from '../charts/GoalRing'
import { Icon } from './Icon'
import { formatMinutes, formatStopwatch } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { todayKey } from '../lib/date'
import { useTimer } from './useTimer'
import { SessionSheet } from './SessionSheet'
import type { SessionInput } from '../data/store'
import type { TimerSnapshot } from '../data/types'

/** Vorschläge für die Blocklänge. Ein abweichender Wert aus den
 *  Einstellungen stellt sich selbst dazu, sonst wäre er hier unsichtbar. */
const LENGTHS = [15, 25, 45, 60, 90]

const PHASE_LABEL = {
  work: 'Fokus',
  break: 'Pause',
  long: 'Lange Pause',
} as const

export function Timer() {
  const store = useStore()
  const [pomodoroPref, setPomodoroPref] = useState(true)
  const [picked, setPicked] = useState<string | null>(null)
  const [pending, setPending] = useState<Partial<SessionInput> | null>(null)

  const config = useMemo(
    () => ({
      work: store.settings.pomodoro_work,
      break: store.settings.pomodoro_break,
      longBreak: store.settings.pomodoro_long_break,
      cycle: store.settings.pomodoro_cycle,
    }),
    [
      store.settings.pomodoro_work,
      store.settings.pomodoro_break,
      store.settings.pomodoro_long_break,
      store.settings.pomodoro_cycle,
    ],
  )

  // Der Timer liegt in den Einstellungen und geht damit über den Sync an das
  // andere Gerät. Übertragen werden nur die Zeitstempel — die Restzeit rechnet
  // jedes Gerät selbst aus und zählt lokal herunter.
  const { updateSettings } = store
  const write = useCallback(
    (next: TimerSnapshot | null) => void updateSettings({ timer: next }),
    [updateSettings],
  )

  const timer = useTimer(config, store.settings.timer, write)

  const snapshot = timer.snapshot
  // Läuft ein Timer, gilt sein Modus — sonst hätte das zweite Gerät eine
  // andere Anzeige für denselben Timer.
  const usePomodoro = snapshot ? snapshot.pomodoro : pomodoroPref
  const subjectId = snapshot?.subjectId ?? picked ?? store.subjects[0]?.id ?? null
  const subject = subjectId ? store.subjectById.get(subjectId) : undefined
  const minutes = Math.round(timer.workSeconds / 60)

  const lengths = useMemo(
    () =>
      LENGTHS.includes(store.settings.pomodoro_work)
        ? LENGTHS
        : [...LENGTHS, store.settings.pomodoro_work].sort((a, b) => a - b),
    [store.settings.pomodoro_work],
  )

  const remaining = Math.max(0, timer.phaseTargetSeconds - timer.phaseSeconds)
  const phaseProgress =
    timer.phaseTargetSeconds > 0 ? timer.phaseSeconds / timer.phaseTargetSeconds : 0

  const centerText = snapshot
    ? usePomodoro
      ? formatStopwatch(remaining).replace(/^00:/, '')
      : formatStopwatch(timer.workSeconds).replace(/^00:/, '')
    : `${String(store.settings.pomodoro_work).padStart(2, '0')}:00`

  const centerSub = snapshot ? PHASE_LABEL[snapshot.phase] : 'Fokusblock'

  const finish = () => {
    if (!snapshot) return
    setPending({
      subject_id: snapshot.subjectId,
      date: todayKey(),
      minutes: Math.max(1, minutes),
      source: 'timer',
      started_at: new Date(Date.now() - timer.workSeconds * 1000).toISOString(),
      ended_at: new Date().toISOString(),
    })
    timer.reset()
  }

  return (
    <div className="card">
      <div className="card__head">
        <span className="tile tile--orange" aria-hidden="true">
          <Icon name="clock" size={17} />
        </span>
        <span className="card__title">Timer</span>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          aria-pressed={usePomodoro}
          disabled={snapshot != null}
          onClick={() => setPomodoroPref((on) => !on)}
        >
          Pausen {usePomodoro ? 'an' : 'aus'}
        </button>
      </div>

      <div style={{ display: 'grid', placeItems: 'center', gap: 14 }}>
        <GoalRing
          progress={snapshot && usePomodoro ? phaseProgress : snapshot ? 1 : 0}
          size={148}
          stroke={9}
          from="var(--timer-from)"
          to="var(--timer-to)"
          centerText={centerText}
          centerSub={centerSub}
          label={
            snapshot
              ? `${PHASE_LABEL[snapshot.phase]}, noch ${formatStopwatch(remaining)}`
              : 'Timer bereit'
          }
        />

        {snapshot ? (
          <>
            <p className="stat__hint" style={{ textAlign: 'center' }}>
              {subject?.name ?? 'Fach'} · {formatMinutes(minutes)} gezählt
              {usePomodoro ? ` · Block ${snapshot.completedBlocks + (snapshot.phase === 'work' ? 1 : 0)}` : ''}
            </p>

            <div className="row row--wrap" style={{ justifyContent: 'center' }}>
              {snapshot.running ? (
                <button type="button" className="btn btn--sm" onClick={timer.pause}>
                  <Icon name="pause" size={16} /> Pause
                </button>
              ) : (
                <button type="button" className="btn btn--sm btn--primary" onClick={timer.resume}>
                  <Icon name="play" size={15} /> Weiter
                </button>
              )}
              {usePomodoro ? (
                <button type="button" className="btn btn--sm" onClick={timer.skipPhase}>
                  {snapshot.phase === 'work' ? 'Block beenden' : 'Pause beenden'}
                </button>
              ) : null}
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={finish}
                disabled={minutes < 1}
              >
                Eintragen
              </button>
              <button type="button" className="btn btn--ghost btn--sm" onClick={timer.reset}>
                Verwerfen
              </button>
            </div>
          </>
        ) : (
          <>
            <div style={{ width: '100%' }}>
              <p className="stat__label" style={{ textAlign: 'center', marginBottom: 8 }}>
                Wie lange?
              </p>
              <div className="row row--wrap" style={{ justifyContent: 'center' }}>
                {lengths.map((value) => (
                  <button
                    key={value}
                    type="button"
                    className="chip"
                    aria-pressed={value === store.settings.pomodoro_work}
                    onClick={() => void updateSettings({ pomodoro_work: value })}
                  >
                    {value} min
                  </button>
                ))}
              </div>
            </div>

            <div className="row row--wrap" style={{ justifyContent: 'center' }}>
              {store.subjects.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="chip"
                  aria-pressed={item.id === subjectId}
                  onClick={() => setPicked(item.id)}
                >
                  <span
                    className="swatch"
                    aria-hidden="true"
                    style={{ background: seriesColor(item.color_slot) }}
                  />
                  {item.name}
                </button>
              ))}
            </div>

            <button
              type="button"
              className="btn btn--primary"
              disabled={!subjectId}
              onClick={() => subjectId && timer.start(subjectId, pomodoroPref)}
            >
              <Icon name="play" size={15} /> Start
            </button>

            {store.subjects.length === 0 ? (
              <p className="stat__hint">Erst ein Fach anlegen.</p>
            ) : null}
          </>
        )}
      </div>

      {pending ? <SessionSheet initial={pending} onClose={() => setPending(null)} /> : null}
    </div>
  )
}
