import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import { useStore } from '../data/store'
import { Icon } from './Icon'
import { Orb } from './Orb'
import { formatStopwatch } from '../lib/format'
import { todayKey } from '../lib/date'
import { enterFocus } from '../lib/focusMode'
import { ORB_HUE } from '../lib/orbColors'
import { flashOriginOf, flashScreen } from '../lib/screenFlash'
import { POP_TOTAL_MS, TORN_MS } from '../lib/ringPop'
import { useTimer } from './useTimer'
import { SessionSheet } from './SessionSheet'
import type { SessionInput } from '../data/store'
import type { TimerSnapshot } from '../data/types'

/** Der Schein geht vom Knopf aus, auf den man gerade getippt hat. */
function flashFrom(event: MouseEvent<HTMLElement>) {
  flashScreen(
    flashOriginOf(event.currentTarget.getBoundingClientRect(), window.innerWidth, window.innerHeight),
  )
}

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
  const minutes = Math.round(timer.workSeconds / 60)

  // Nur noch die Stoppuhr: sie zählt von Anfang an aufwärts und läuft ohne
  // Ziel, bis man sie beendet. Ein Rest aus der Zeit der Fokusblöcke (ein
  // gespeicherter Lauf mit Ziel) wird ebenso als Stoppuhr gezeigt.
  const clock = (seconds: number) => formatStopwatch(seconds).replace(/^00:/, '')
  const centerText = clock(snapshot ? timer.workSeconds : 0)

  // Sichtbar, sobald etwas läuft; in der Pause steht er still und tritt
  // zurück, statt ganz zu verschwinden.
  const orbLook = !snapshot ? 'orb--idle' : snapshot.running ? 'orb--on' : 'orb--on orb--dim'

  // Beim Verwerfen platzt der Ring selbst wie eine Seifenblase. Ist er
  // zerrissen, wird der Timer gelöscht; bis die letzten Tröpfchen weg sind,
  // behält der Ring sein Aussehen von vorher (`popping`), danach blendet er
  // sich neu ein.
  const [popping, setPopping] = useState<string | null>(null)
  const [fresh, setFresh] = useState(false)
  const popTimer = useRef<number | null>(null)
  const endTimer = useRef<number | null>(null)
  const resetRef = useRef(timer.reset)
  resetRef.current = timer.reset

  // Wer die Karte im Platzen verlässt, soll den Timer trotzdem los sein.
  useEffect(
    () => () => {
      if (popTimer.current != null) {
        window.clearTimeout(popTimer.current)
        resetRef.current()
      }
      if (endTimer.current != null) window.clearTimeout(endTimer.current)
    },
    [],
  )

  const discard = () => {
    if (popping) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      timer.reset()
      return
    }
    setPopping(orbLook)
    popTimer.current = window.setTimeout(() => {
      popTimer.current = null
      resetRef.current()
    }, TORN_MS)
    endTimer.current = window.setTimeout(endPop, POP_TOTAL_MS)
  }

  /** Auch ein neuer Start mitten im Sprühnebel beendet das Platzen. */
  function endPop() {
    if (endTimer.current != null) window.clearTimeout(endTimer.current)
    endTimer.current = null
    setPopping(null)
    setFresh(true)
  }

  const orbClass = `orb ${popping ?? orbLook}${fresh && !popping ? ' orb--fresh' : ''}`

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
            <Orb
              active={snapshot != null}
              running={snapshot?.running ?? false}
              hue={ORB_HUE}
              popping={popping != null}
            />
          </span>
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
          <div className="row row--wrap timerrow">
            {snapshot.running ? (
              <button type="button" className="btn btn--sm" onClick={timer.pause}>
                <Icon name="pause" size={16} /> Pause
              </button>
            ) : (
              <button
                type="button"
                className="btn btn--sm btn--primary"
                onClick={(event) => {
                  timer.resume()
                  flashFrom(event)
                }}
              >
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
              disabled={popping != null}
            >
              Verwerfen
            </button>
          </div>
        ) : (
          <div className="row row--wrap timerrow">
            <button
              type="button"
              className="btn btn--primary"
              onClick={(event) => {
                if (popping) endPop()
                timer.start(null, null)
                flashFrom(event)
              }}
            >
              <Icon name="play" size={15} /> Start
            </button>
          </div>
        )}
      </div>

      {pending ? <SessionSheet initial={pending} onClose={() => setPending(null)} /> : null}
    </div>
  )
}
