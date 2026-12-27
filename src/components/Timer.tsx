import { useCallback, useEffect, useRef, useState } from 'react'
import { useStore } from '../data/store'
import { Icon } from './Icon'
import { Orb } from './Orb'
import { SoapBubble } from './SoapBubble'
import { formatMinutes, formatStopwatch } from '../lib/format'
import { todayKey } from '../lib/date'
import { enterFocus } from '../lib/focusMode'
import { ORB_HUE } from '../lib/orbColors'
import { flashOriginOf, flashScreen } from '../lib/screenFlash'
import { POP_AT_MS } from '../lib/popBubble'
import { useTimer } from './useTimer'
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

  // Nur noch die Stoppuhr: sie zählt von Anfang an aufwärts und läuft ohne
  // Ziel, bis man sie beendet. Ein Rest aus der Zeit der Fokusblöcke (ein
  // gespeicherter Lauf mit Ziel) wird ebenso als Stoppuhr gezeigt.
  const clock = (seconds: number) => formatStopwatch(seconds).replace(/^00:/, '')
  const centerText = clock(snapshot ? timer.workSeconds : 0)

  // Sichtbar, sobald etwas läuft; in der Pause steht er still und tritt
  // zurück, statt ganz zu verschwinden.
  // Beim Verwerfen schimmert um den unveränderten Ring eine Seifenblase und
  // platzt. Erst im Platzen wird der Timer wirklich gelöscht.
  const [wobbling, setWobbling] = useState(false)
  const [bubbleAt, setBubbleAt] = useState<number | null>(null)
  const popTimer = useRef<number | null>(null)
  const resetRef = useRef(timer.reset)
  resetRef.current = timer.reset

  // Wer die Karte im Wackeln verlässt, soll den Timer trotzdem los sein.
  useEffect(
    () => () => {
      if (popTimer.current != null) {
        window.clearTimeout(popTimer.current)
        resetRef.current()
      }
    },
    [],
  )

  const discard = () => {
    if (wobbling) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      timer.reset()
      return
    }
    setWobbling(true)
    setBubbleAt(Date.now())
    popTimer.current = window.setTimeout(() => {
      popTimer.current = null
      setWobbling(false)
      timer.reset()
    }, POP_AT_MS)
  }

  const orbClass = [
    'orb',
    !snapshot ? 'orb--idle' : snapshot.running ? 'orb--on' : 'orb--on orb--dim',
  ]
    .filter(Boolean)
    .join(' ')

  const finish = () => {
    if (!snapshot) return
    // Der Eintrag gehört dem Tag, an dem die Session begann; läuft sie über
    // Mitternacht, teilt ihn das Speichern auf beide Tage auf.
    const startedAt = new Date(Date.now() - timer.workSeconds * 1000)
    setPending({
      subject_id: snapshot.subjectId ?? undefined,
      date: todayKey(startedAt),
      minutes: Math.max(1, minutes),
      source: 'timer',
      started_at: startedAt.toISOString(),
      ended_at: new Date().toISOString(),
    })
    timer.reset()
  }

  return (
    <div className="card">
      <div className="card__head">
        <span className="card__title">Stoppuhr</span>
        <span className="spacer" />
        {/* Immer da, damit die Kopfzeile ihre Höhe behält; nur sichtbar, solange
            etwas läuft. */}
        <button
          type="button"
          className="btn btn--sm btn--icon"
          aria-label="Konzentrationsmodus"
          onClick={enterFocus}
          disabled={!snapshot}
          tabIndex={snapshot ? 0 : -1}
          style={{ visibility: snapshot ? 'visible' : 'hidden' }}
        >
          <Icon name="expand" size={17} />
        </button>
      </div>

      <div style={{ display: 'grid', placeItems: 'center', gap: 14 }}>
        {/* Die Uhr steht im wabernden Ring, sobald die Zeit läuft. Der
            gezeichnete Fortschrittsring davor ist weg: zwei Ringe um
            dieselbe Zahl waren einer zu viel. Die verbleibende Zeit
            steht ohnehin in der Mitte. */}
        <div className="timerstage">
          <span className={orbClass} aria-hidden="true">
            <Orb active={snapshot != null} running={snapshot?.running ?? false} hue={ORB_HUE} />
          </span>
          {bubbleAt != null ? (
            <SoapBubble key={bubbleAt} onDone={() => setBubbleAt(null)} />
          ) : null}
          <div
            className="timerclock"
            role="img"
            aria-label={
              snapshot
                ? `Stoppuhr, ${formatStopwatch(timer.workSeconds)}`
                : 'Stoppuhr bereit'
            }
          >
            <span className="timerclock__value num">{centerText}</span>
          </div>
        </div>

        {snapshot ? (
          <>
            <p className="stat__hint" style={{ textAlign: 'center' }}>
              {subject ? `${subject.name} · ` : ''}
              {formatMinutes(minutes)} gezählt
            </p>

            <div className="row row--wrap timerrow">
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
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={discard}
                disabled={wobbling}
              >
                Verwerfen
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Leer, aber so hoch wie die Zeile „gezählt“ beim laufenden Timer,
                damit die Karte beim Start nicht in der Höhe springt. */}
            <p className="stat__hint" aria-hidden="true" style={{ visibility: 'hidden' }}>
              &nbsp;
            </p>
            <div className="row row--wrap timerrow">
              <button
                type="button"
                className="btn btn--primary"
                onClick={(event) => {
                  timer.start(null, null)
                  // Der Schein geht vom Knopf aus, auf den man gerade getippt hat.
                  flashScreen(
                    flashOriginOf(
                      event.currentTarget.getBoundingClientRect(),
                      window.innerWidth,
                      window.innerHeight,
                    ),
                  )
                }}
              >
                <Icon name="play" size={15} /> Start
              </button>
            </div>
          </>
        )}
      </div>

      {pending ? <SessionSheet initial={pending} onClose={() => setPending(null)} /> : null}
    </div>
  )
}
