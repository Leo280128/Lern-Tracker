import { useCallback, useEffect, useRef, useState } from 'react'
import type { PomodoroConfig, TimerSnapshot } from '../data/types'
import {
  pauseSnapshot,
  phaseMs,
  phaseTargetMs,
  resumeSnapshot,
  settle,
  skipSnapshot,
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
  config: PomodoroConfig,
  snapshot: TimerSnapshot | null,
  write: (next: TimerSnapshot | null) => void,
) {
  const [, forceTick] = useState(0)
  const announced = useRef<string>('')

  // Nur neu zeichnen, solange wirklich etwas läuft.
  useEffect(() => {
    if (!snapshot?.running) return
    const id = window.setInterval(() => forceTick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [snapshot?.running])

  // Abgelaufene Phasen nachholen. War das Gerät eine Weile aus, können das
  // mehrere auf einmal sein — geklingelt wird trotzdem nur einmal.
  useEffect(() => {
    if (!snapshot) return
    const { snapshot: settled, rollovers } = settle(snapshot, config, Date.now())
    if (rollovers === 0) return

    const marker = `${settled.phase}-${settled.completedBlocks}`
    if (announced.current !== marker) {
      announced.current = marker
      beep()
    }
    write(settled)
  }, [snapshot, config, write])

  const now = Date.now()
  const liveMs = snapshot ? phaseMs(snapshot, now) : 0
  const countedMs = snapshot ? workMs(snapshot, now) : 0

  const start = useCallback(
    (subjectId: string, pomodoro: boolean) => {
      announced.current = ''
      write(startSnapshot(subjectId, pomodoro, Date.now()))
    },
    [write],
  )

  const pause = useCallback(() => {
    if (snapshot) write(pauseSnapshot(snapshot, Date.now()))
  }, [snapshot, write])

  const resume = useCallback(() => {
    if (snapshot) write(resumeSnapshot(snapshot, Date.now()))
  }, [snapshot, write])

  const skipPhase = useCallback(() => {
    if (!snapshot) return
    announced.current = ''
    write(skipSnapshot(snapshot, config, Date.now()))
  }, [snapshot, config, write])

  const reset = useCallback(() => {
    announced.current = ''
    write(null)
  }, [write])

  return {
    snapshot,
    /** Verstrichene Arbeitszeit in Sekunden. */
    workSeconds: Math.floor(countedMs / 1000),
    /** Zeit in der laufenden Phase, in Sekunden. */
    phaseSeconds: Math.floor(liveMs / 1000),
    phaseTargetSeconds: snapshot ? Math.floor(phaseTargetMs(snapshot.phase, config) / 1000) : 0,
    start,
    pause,
    resume,
    skipPhase,
    reset,
  }
}
