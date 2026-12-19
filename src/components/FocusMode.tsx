import { useCallback, useEffect, useRef, useState } from 'react'
import { useStore } from '../data/store'
import { formatStopwatch } from '../lib/format'
import { leaveFocus, useFocusMode } from '../lib/focusMode'
import { pauseSnapshot, resumeSnapshot, workMs } from '../lib/timer'
import { Icon } from './Icon'

/** So lange nach der letzten Berührung bleiben die Knöpfe sichtbar, in Millisekunden. */
const CONTROLS_MS = 3000

/** Hält das Display wach, solange der Modus an ist. Wo es das nicht gibt, bleibt es still. */
function useWakeLock(on: boolean): void {
  useEffect(() => {
    if (!on) return
    let lock: WakeLockSentinel | null = null
    let gone = false
    const take = async () => {
      try {
        const next = await navigator.wakeLock?.request('screen')
        if (!next) return
        if (gone) void next.release()
        else lock = next
      } catch {
        // Ohne Wachhalten läuft die Uhr weiter; das Display darf dann ausgehen.
      }
    }
    void take()
    // Die Sperre wird beim Verlassen der Seite entzogen; bei der Rückkehr neu holen.
    const onVisible = () => {
      if (document.visibilityState === 'visible') void take()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      gone = true
      document.removeEventListener('visibilitychange', onVisible)
      void lock?.release()
    }
  }, [on])
}

/**
 * Der Konzentrationsmodus: kein Fenster, keine Leiste, nur der bewegte
 * Hintergrund und die laufende Uhr in der Mitte, klein und ohne Ring: Alles,
 * was sich daneben bewegt, lenkt vom Lernen ab.
 *
 * Die Knöpfe (Pause, Verlassen) blenden sich nach ein paar Sekunden ohne
 * Berührung aus, damit nichts neben der Uhr steht. Eine Berührung oder
 * Mausbewegung holt sie zurück.
 */
export function FocusMode() {
  const on = useFocusMode()
  const store = useStore()
  const { updateSettings } = store
  const snapshot = store.settings.timer
  const [, tick] = useState(0)
  const [controls, setControls] = useState(true)
  const hideTimer = useRef<number | null>(null)

  useWakeLock(on)

  // Die Sekunde schlägt nur, solange sie gezeigt wird und etwas läuft.
  useEffect(() => {
    if (!on || !snapshot?.running) return
    const id = window.setInterval(() => tick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [on, snapshot?.running])

  // Ohne Timer gibt es nichts zu zeigen: etwa wenn er auf dem anderen
  // Gerät beendet wurde und der Sync das hierher bringt.
  useEffect(() => {
    if (on && !snapshot) leaveFocus()
  }, [on, snapshot])

  const wake = useCallback(() => {
    setControls(true)
    if (hideTimer.current != null) window.clearTimeout(hideTimer.current)
    hideTimer.current = window.setTimeout(() => setControls(false), CONTROLS_MS)
  }, [])

  useEffect(() => {
    if (!on) return
    wake()
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') leaveFocus()
      else wake()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (hideTimer.current != null) window.clearTimeout(hideTimer.current)
    }
  }, [on, wake])

  // Das Vollbild des Browsers, wo es eins gibt (am Mac). Verlässt man es mit
  // Esc, geht der Modus mit. Auf dem iPad gibt es das für Seiten nicht;
  // dort ist die installierte App ohnehin ohne Rahmen.
  useEffect(() => {
    if (!on) return
    const root = document.documentElement
    let entered = false
    if (root.requestFullscreen && !document.fullscreenElement) {
      void root.requestFullscreen().then(
        () => {
          entered = true
        },
        () => undefined,
      )
    }
    const onChange = () => {
      if (entered && !document.fullscreenElement) leaveFocus()
    }
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    }
  }, [on])

  if (!on || !snapshot) return null

  const seconds = Math.floor(workMs(snapshot, Date.now()) / 1000)
  const text = formatStopwatch(seconds).replace(/^00:/, '')
  const subject = snapshot.subjectId ? store.subjectById.get(snapshot.subjectId) : undefined
  const toggle = () =>
    void updateSettings({
      timer: snapshot.running
        ? pauseSnapshot(snapshot, Date.now())
        : resumeSnapshot(snapshot, Date.now()),
    })

  return (
    <div
      className={controls ? 'focus focus--controls' : 'focus'}
      role="dialog"
      aria-label="Konzentrationsmodus"
      onPointerMove={wake}
      onPointerDown={wake}
    >
      <div
        className="focus__clock"
        role="timer"
        aria-label={`Stoppuhr, ${formatStopwatch(seconds)}`}
      >
        <span className="focus__value num">{text}</span>
        {subject ? <span className="focus__subject">{subject.name}</span> : null}
      </div>

      <div className="focus__bar">
        <button
          type="button"
          className="btn btn--icon"
          aria-label={snapshot.running ? 'Pause' : 'Weiter'}
          onClick={toggle}
        >
          <Icon name={snapshot.running ? 'pause' : 'play'} size={18} />
        </button>
        <button type="button" className="btn btn--icon" aria-label="Konzentrationsmodus verlassen" onClick={leaveFocus}>
          <Icon name="shrink" size={18} />
        </button>
      </div>
    </div>
  )
}
