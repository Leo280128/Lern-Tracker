import { useCallback, useEffect, useRef, useState } from 'react'

export type TimerPhase = 'work' | 'break' | 'long'

export interface TimerSnapshot {
  subjectId: string
  phase: TimerPhase
  running: boolean
  /** Zeitpunkt, seit dem die laufende Phase zählt (epoch ms). */
  segmentStart: number
  /** Bereits gezählte Arbeitszeit in Millisekunden. */
  workMs: number
  /** In der laufenden Phase bereits verstrichene Zeit, wenn pausiert. */
  phaseMs: number
  completedBlocks: number
}

export interface PomodoroConfig {
  work: number
  break: number
  longBreak: number
  cycle: number
}

const STORAGE_KEY = 'lern-tracker:timer'

function emptySnapshot(subjectId: string): TimerSnapshot {
  return {
    subjectId,
    phase: 'work',
    running: false,
    segmentStart: 0,
    workMs: 0,
    phaseMs: 0,
    completedBlocks: 0,
  }
}

function load(): TimerSnapshot | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw) as TimerSnapshot
    if (typeof parsed?.workMs !== 'number') return null
    return parsed
  } catch {
    return null
  }
}

function save(snapshot: TimerSnapshot | null): void {
  try {
    if (snapshot) localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot))
    else localStorage.removeItem(STORAGE_KEY)
  } catch {
    // Privater Modus o. Ä. — der Timer läuft dann nur ohne Wiederherstellung.
  }
}

function beep(): void {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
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
 */
export function useTimer(config: PomodoroConfig, usePomodoro: boolean) {
  const [snapshot, setSnapshot] = useState<TimerSnapshot | null>(() => load())
  const [, forceTick] = useState(0)
  const notified = useRef<string>('')

  useEffect(() => {
    save(snapshot)
  }, [snapshot])

  // Nur neu zeichnen, solange wirklich etwas läuft.
  useEffect(() => {
    if (!snapshot?.running) return
    const id = window.setInterval(() => forceTick((n) => n + 1), 1000)
    return () => window.clearInterval(id)
  }, [snapshot?.running])

  const phaseTargetMs = useCallback(
    (phase: TimerPhase) => {
      const minutes =
        phase === 'work' ? config.work : phase === 'break' ? config.break : config.longBreak
      return Math.max(1, minutes) * 60_000
    },
    [config],
  )

  const liveMs = snapshot
    ? snapshot.phaseMs + (snapshot.running ? Date.now() - snapshot.segmentStart : 0)
    : 0

  const workMs = snapshot
    ? snapshot.workMs + (snapshot.running && snapshot.phase === 'work' ? Date.now() - snapshot.segmentStart : 0)
    : 0

  const phaseDone = usePomodoro && snapshot != null && liveMs >= phaseTargetMs(snapshot.phase)

  // Phasenwechsel beim Erreichen des Ziels — einmal pro Block melden.
  useEffect(() => {
    if (!snapshot || !snapshot.running || !usePomodoro) return
    if (liveMs < phaseTargetMs(snapshot.phase)) return

    const marker = `${snapshot.phase}-${snapshot.completedBlocks}`
    if (notified.current === marker) return
    notified.current = marker
    beep()

    setSnapshot((prev) => {
      if (!prev) return prev
      const finishedWork = prev.phase === 'work'
      const blocks = finishedWork ? prev.completedBlocks + 1 : prev.completedBlocks
      const nextPhase: TimerPhase = finishedWork
        ? blocks % Math.max(1, config.cycle) === 0
          ? 'long'
          : 'break'
        : 'work'
      return {
        ...prev,
        workMs: finishedWork ? prev.workMs + phaseTargetMs('work') : prev.workMs,
        phase: nextPhase,
        phaseMs: 0,
        segmentStart: Date.now(),
        completedBlocks: blocks,
      }
    })
  }, [snapshot, liveMs, usePomodoro, phaseTargetMs, config.cycle])

  const start = useCallback((subjectId: string) => {
    notified.current = ''
    setSnapshot({ ...emptySnapshot(subjectId), running: true, segmentStart: Date.now() })
  }, [])

  const pause = useCallback(() => {
    setSnapshot((prev) => {
      if (!prev || !prev.running) return prev
      const delta = Date.now() - prev.segmentStart
      return {
        ...prev,
        running: false,
        phaseMs: prev.phaseMs + delta,
        workMs: prev.phase === 'work' ? prev.workMs + delta : prev.workMs,
        segmentStart: 0,
      }
    })
  }, [])

  const resume = useCallback(() => {
    setSnapshot((prev) => (prev && !prev.running ? { ...prev, running: true, segmentStart: Date.now() } : prev))
  }, [])

  const skipPhase = useCallback(() => {
    setSnapshot((prev) => {
      if (!prev) return prev
      const delta = prev.running ? Date.now() - prev.segmentStart : 0
      const finishedWork = prev.phase === 'work'
      const blocks = finishedWork ? prev.completedBlocks + 1 : prev.completedBlocks
      const nextPhase: TimerPhase = finishedWork
        ? blocks % Math.max(1, config.cycle) === 0
          ? 'long'
          : 'break'
        : 'work'
      notified.current = ''
      return {
        ...prev,
        workMs: finishedWork ? prev.workMs + prev.phaseMs + delta : prev.workMs,
        phase: nextPhase,
        phaseMs: 0,
        segmentStart: Date.now(),
        completedBlocks: blocks,
      }
    })
  }, [config.cycle])

  const reset = useCallback(() => {
    notified.current = ''
    setSnapshot(null)
  }, [])

  return {
    snapshot,
    /** Verstrichene Arbeitszeit in Sekunden. */
    workSeconds: Math.floor(workMs / 1000),
    /** Zeit in der laufenden Phase, in Sekunden. */
    phaseSeconds: Math.floor(liveMs / 1000),
    phaseTargetSeconds: snapshot ? Math.floor(phaseTargetMs(snapshot.phase) / 1000) : 0,
    phaseDone,
    start,
    pause,
    resume,
    skipPhase,
    reset,
  }
}
