import { useCallback, useEffect, useRef, useState } from 'react'
import type { TimerSnapshot } from '../data/types'
import {
  blockTargetMs,
  pauseSnapshot,
  resumeSnapshot,
  startSnapshot,
  workMs,
} from '../lib/timer'

function beep(): void {
  try {
    const Ctx =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (!Ctx) return
    const ctx = new Ctx()
    const osc = ctx.createOscillator()
    const gain = ctx.createGain()
    osc.frequency.value = 880
    gain.gain.setValueAtTime(0.0001, ctx.currentTime)
    gain.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02)
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5)
    osc.connect(gain).connect(ctx.destination)
    osc.start()
    osc.stop(ctx.currentTime + 0.5)
    osc.onended = () => void ctx.close()
  } catch {
    // Ton ist Beiwerk; ohne Audio läuft der Timer weiter.
  }
}

/**
 * Timer auf Zeitstempel-Basis: gerechnet wird aus `Date.now()`, nicht aus
 * Tick-Zählern. Dadurch stimmt die Zeit auch dann, wenn iOS die App im
 * Hintergrund einfriert oder das Display ausgeht.
 *
 * Der Zustand wird nicht hier gehalten, sondern hereingereicht — er liegt in
 * den synchronisierten Einstellungen, damit iPad und iMac denselben Timer
 * zeigen.
 */
export function useTimer(
  /** Länge für den nächsten Start; der laufende bringt seine eigene mit. */
  defaultMinutes: number,
  snapshot: TimerSnapshot | null,
  write: (next: TimerSnapshot | null) => void,
) {
  const [, forceTick] = useState(0)
  const rang = useRef(false)

  // Nur neu zeichnen, solange wirklich etwas läuft.
  useEffect(() => {
    if (!snapshot?.running) return
    const id = window.setInterval(() => forceTick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [snapshot?.running])

  const now = Date.now()
  const countedMs = snapshot ? workMs(snapshot, now) : 0
  // Das Ziel steckt im laufenden Timer, nicht in den Einstellungen:
  // sonst verschöbe sich die Restzeit, sobald man die Blocklänge
  // mittendrin ändert — und zwar auf beiden Geräten verschieden.
  const targetMs = snapshot ? blockTargetMs(snapshot.targetMinutes) : blockTargetMs(defaultMinutes)
  const over = snapshot != null && targetMs != null && countedMs >= targetMs

  // Einmal klingeln, wenn der Block voll ist. Danach läuft die Uhr weiter:
  // wer sitzen bleibt, soll die Zeit nicht verlieren, bloß weil der Block
  // zu Ende ist. Früher begann hier die Pause.
  useEffect(() => {
    if (!over) {
      rang.current = false
      return
    }
    if (rang.current) return
    rang.current = true
    beep()
  }, [over])

  const start = useCallback(
    (subjectId: string | null, targetMinutes: number | null) => {
      rang.current = false
      write(startSnapshot(subjectId, targetMinutes, Date.now()))
    },
    [write],
  )

  const pause = useCallback(() => {
    if (snapshot) write(pauseSnapshot(snapshot, Date.now()))
  }, [snapshot, write])

  const resume = useCallback(() => {
    if (snapshot) write(resumeSnapshot(snapshot, Date.now()))
  }, [snapshot, write])

  const reset = useCallback(() => {
    rang.current = false
    write(null)
  }, [write])

  return {
    snapshot,
    /** Gezählte Lernzeit in Sekunden. */
    workSeconds: Math.floor(countedMs / 1000),
    /** Länge des Fokusblocks in Sekunden; null bei der Stoppuhr. */
    targetSeconds: targetMs == null ? null : Math.floor(targetMs / 1000),
    /** Ob der Block voll ist und die Uhr in die Überzeit läuft. */
    over,
    start,
    pause,
    resume,
    reset,
  }
}
