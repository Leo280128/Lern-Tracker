import { useCallback, useState } from 'react'
import { useStore } from '../data/store'
import { GoalRing } from '../charts/GoalRing'
import { Icon } from './Icon'
import { formatMinutes, formatStopwatch } from '../lib/format'
import { todayKey } from '../lib/date'
import { useTimer } from './useTimer'
import { DurationWheel } from './DurationWheel'
import { SessionSheet } from './SessionSheet'
import type { SessionInput } from '../data/store'
import type { TimerSnapshot } from '../data/types'

export function Timer() {
  const store = useStore()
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
  const subject = snapshot?.subjectId ? store.subjectById.get(snapshot.subjectId) : undefined
  const minutes = Math.round(timer.workSeconds / 60)

  const target = timer.targetSeconds
  const stopwatch = snapshot != null && target == null
  const remaining = target == null ? 0 : Math.max(0, target - timer.workSeconds)
  const overSeconds = target == null ? 0 : Math.max(0, timer.workSeconds - target)

  // Vor dem Start die eingestellte Länge; danach die Restzeit, bei voller
  // Zeit die Überzeit mit Vorzeichen — es geht ja nach oben —, und die
  // Stoppuhr zählt von Anfang an aufwärts.
  const clock = (seconds: number) => formatStopwatch(seconds).replace(/^00:/, '')
  const centerText = !snapshot
    ? clock(target ?? 0)
    : stopwatch
      ? clock(timer.workSeconds)
      : timer.over
        ? `+${clock(overSeconds)}`
        : clock(remaining)

  const centerSub = !snapshot
    ? 'Fokusblock'
    : stopwatch
      ? 'Stoppuhr'
      : timer.over
        ? 'Überzeit'
        : 'Fokus'

  // Ohne Ziel gibt es keinen Anteil zu zeigen; der volle Ring sagt dann
  // nur „läuft“.
  const progress = !snapshot ? 0 : stopwatch || target == null ? 1 : timer.workSeconds / target

  const finish = () => {
    if (!snapshot) return
    setPending({
      subject_id: snapshot.subjectId ?? undefined,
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
          progress={progress}
          size={148}
          stroke={9}
          from="var(--timer-from)"
          to="var(--timer-to)"
          centerText={centerText}
          centerSub={centerSub}
          label={
            !snapshot
              ? 'Timer bereit'
              : stopwatch
                ? `Stoppuhr, ${formatStopwatch(timer.workSeconds)}`
                : timer.over
                  ? `Block voll, ${formatStopwatch(overSeconds)} darüber`
                  : `Fokus, noch ${formatStopwatch(remaining)}`
          }
        />

        {snapshot ? (
          <>
            <p className="stat__hint" style={{ textAlign: 'center' }}>
              {subject ? `${subject.name} · ` : ''}
              {formatMinutes(minutes)} gezählt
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

            {/* Keine Fächerauswahl mehr: welches Fach es war, fragt das
                Eintragsblatt am Ende ohnehin. Vorher stand die Liste hier
                unten und machte die Karte lang, ohne etwas zu entscheiden,
                was sich nicht später entscheiden ließe. */}
            <div className="row row--wrap" style={{ justifyContent: 'center' }}>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => timer.start(null, store.settings.pomodoro_work)}
              >
                <Icon name="play" size={15} /> Start
              </button>
              <button type="button" className="btn" onClick={() => timer.start(null, null)}>
                <Icon name="clock" size={15} /> Stoppuhr
              </button>
            </div>

            <p className="stat__hint" style={{ textAlign: 'center' }}>
              Die Stoppuhr läuft ohne Ziel, bis du sie beendest.
            </p>
          </>
        )}
      </div>

      {pending ? <SessionSheet initial={pending} onClose={() => setPending(null)} /> : null}
    </div>
  )
}
