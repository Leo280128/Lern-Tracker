import { useState } from 'react'
import { useStore } from '../data/store'
import { formatMinutes, formatStopwatch } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { todayKey } from '../lib/date'
import { useTimer } from './useTimer'
import { SessionSheet } from './SessionSheet'
import type { SessionInput } from '../data/store'

const PHASE_LABEL = {
  work: 'Fokusblock',
  break: 'Kurze Pause',
  long: 'Lange Pause',
} as const

export function Timer() {
  const store = useStore()
  const [usePomodoro, setUsePomodoro] = useState(true)
  const [pending, setPending] = useState<Partial<SessionInput> | null>(null)

  const timer = useTimer(
    {
      work: store.settings.pomodoro_work,
      break: store.settings.pomodoro_break,
      longBreak: store.settings.pomodoro_long_break,
      cycle: store.settings.pomodoro_cycle,
    },
    usePomodoro,
  )

  const snapshot = timer.snapshot
  const subject = snapshot ? store.subjectById.get(snapshot.subjectId) : undefined
  const minutes = Math.round(timer.workSeconds / 60)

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

  const remaining = Math.max(0, timer.phaseTargetSeconds - timer.phaseSeconds)

  return (
    <div className="card">
      <div className="card__head">
        <span className="card__title">Timer</span>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          aria-pressed={usePomodoro}
          onClick={() => setUsePomodoro((on) => !on)}
        >
          Pomodoro {usePomodoro ? 'an' : 'aus'}
        </button>
      </div>

      {!snapshot ? (
        <>
          <p className="stat__hint" style={{ marginBottom: 10 }}>
            Fach wählen und loslegen — die Zeit wird am Ende als Eintrag gespeichert.
          </p>
          <div className="row row--wrap">
            {store.subjects.map((item) => (
              <button
                key={item.id}
                type="button"
                className="chip"
                onClick={() => timer.start(item.id)}
              >
                <span
                  className="swatch"
                  aria-hidden="true"
                  style={{ background: seriesColor(item.color_slot) }}
                />
                {item.name}
              </button>
            ))}
            {store.subjects.length === 0 ? (
              <span className="stat__hint">Erst ein Fach anlegen.</span>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <div className="row" style={{ gap: 14, alignItems: 'baseline' }}>
            <div>
              <div
                className="num"
                style={{ fontSize: '2.1rem', fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.1 }}
              >
                {formatStopwatch(timer.workSeconds)}
              </div>
              <div className="stat__hint">
                {subject?.name ?? 'Fach'} · gezählte Lernzeit
              </div>
            </div>
            <span className="spacer" />
            {usePomodoro ? (
              <div style={{ textAlign: 'right' }}>
                <span className="badge" style={{ background: snapshot.phase === 'work' ? 'var(--accent-wash)' : 'var(--surface-2)' }}>
                  {PHASE_LABEL[snapshot.phase]} · Block {snapshot.completedBlocks + (snapshot.phase === 'work' ? 1 : 0)}
                </span>
                <div className="num stat__hint" style={{ marginTop: 4 }}>
                  noch {formatStopwatch(remaining)}
                </div>
              </div>
            ) : null}
          </div>

          <div className="row row--wrap" style={{ marginTop: 14 }}>
            {snapshot.running ? (
              <button type="button" className="btn btn--sm" onClick={timer.pause}>
                Pause
              </button>
            ) : (
              <button type="button" className="btn btn--sm btn--primary" onClick={timer.resume}>
                Weiter
              </button>
            )}
            {usePomodoro ? (
              <button type="button" className="btn btn--sm" onClick={timer.skipPhase}>
                {snapshot.phase === 'work' ? 'Block beenden' : 'Pause beenden'}
              </button>
            ) : null}
            <span className="spacer" />
            <button type="button" className="btn btn--ghost btn--sm" onClick={timer.reset}>
              Verwerfen
            </button>
            <button type="button" className="btn btn--sm btn--primary" onClick={finish} disabled={minutes < 1}>
              Eintragen ({formatMinutes(minutes)})
            </button>
          </div>
        </>
      )}

      {pending ? <SessionSheet initial={pending} onClose={() => setPending(null)} /> : null}
    </div>
  )
}
