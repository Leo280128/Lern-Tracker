import { useCallback, useState } from 'react'
import { useStore } from '../data/store'
import { GoalRing } from '../charts/GoalRing'
import { Icon } from './Icon'
import { formatMinutes, formatStopwatch } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { todayKey } from '../lib/date'
import { useTimer } from './useTimer'
import { DurationWheel } from './DurationWheel'
import { SessionSheet } from './SessionSheet'
import type { SessionInput } from '../data/store'
import type { TimerSnapshot } from '../data/types'

export function Timer() {
  const store = useStore()
  const [picked, setPicked] = useState<string | null>(null)
  const [pending, setPending] = useState<Partial<SessionInput> | null>(null)

  // Der Timer liegt in den Einstellungen und geht damit über den Sync an das
  // andere Gerät. Übertragen werden nur die Zeitstempel — die Restzeit rechnet
  // jedes Gerät selbst aus und zählt lokal herunter.
  const { updateSettings } = store
  const write = useCallback(
    (next: TimerSnapshot | null) => void updateSettings({ timer: next }),
    [updateSettings],
  )

  const timer = useTimer(store.settings.pomodoro_work, store.settings.timer, write)

  const snapshot = timer.snapshot
  const subjectId = snapshot?.subjectId ?? picked ?? store.subjects[0]?.id ?? null
  const subject = subjectId ? store.subjectById.get(subjectId) : undefined
  const minutes = Math.round(timer.workSeconds / 60)

  const remaining = Math.max(0, timer.targetSeconds - timer.workSeconds)
  const overSeconds = Math.max(0, timer.workSeconds - timer.targetSeconds)
  const progress = timer.targetSeconds > 0 ? timer.workSeconds / timer.targetSeconds : 0

  // Vor dem Start die eingestellte Länge, danach die Restzeit — und wenn
  // der Block voll ist, die Überzeit mit Vorzeichen, damit man sieht, dass
  // es nach oben und nicht nach unten geht.
  const clock = (seconds: number) => formatStopwatch(seconds).replace(/^00:/, '')
  const centerText = !snapshot
    ? clock(timer.targetSeconds)
    : timer.over
      ? `+${clock(overSeconds)}`
      : clock(remaining)

  const centerSub = !snapshot ? 'Fokusblock' : timer.over ? 'Überzeit' : 'Fokus'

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
        <span className="card__title">Timer</span>
      </div>

      <div style={{ display: 'grid', placeItems: 'center', gap: 14 }}>
        <GoalRing
          className={snapshot?.running ? 'ring--pulse' : undefined}
          progress={snapshot ? progress : 0}
          size={148}
          stroke={9}
          from="var(--timer-from)"
          to="var(--timer-to)"
          centerText={centerText}
          centerSub={centerSub}
          label={
            !snapshot
              ? 'Timer bereit'
              : timer.over
                ? `Block voll, ${formatStopwatch(overSeconds)} darüber`
                : `Fokus, noch ${formatStopwatch(remaining)}`
          }
        />

        {snapshot ? (
          <>
            <p className="stat__hint" style={{ textAlign: 'center' }}>
              {subject?.name ?? 'Fach'} · {formatMinutes(minutes)} gezählt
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
              <DurationWheel
                minutes={store.settings.pomodoro_work}
                onChange={(value) => void updateSettings({ pomodoro_work: value })}
              />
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
              onClick={() => subjectId && timer.start(subjectId)}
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
