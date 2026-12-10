import type { PomodoroConfig, TimerPhase, TimerSnapshot } from '../data/types'

/** Länge einer Phase in Millisekunden. */
export function phaseTargetMs(phase: TimerPhase, config: PomodoroConfig): number {
  const minutes =
    phase === 'work' ? config.work : phase === 'break' ? config.break : config.longBreak
  return Math.max(1, minutes) * 60_000
}

/** Welche Phase folgt auf die aktuelle? */
export function nextPhase(snapshot: TimerSnapshot, config: PomodoroConfig): TimerPhase {
  if (snapshot.phase !== 'work') return 'work'
  const blocks = snapshot.completedBlocks + 1
  return blocks % Math.max(1, config.cycle) === 0 ? 'long' : 'break'
}

/** Verstrichene Zeit in der laufenden Phase. */
export function phaseMs(snapshot: TimerSnapshot, now: number): number {
  return snapshot.phaseMs + (snapshot.running ? Math.max(0, now - snapshot.segmentStart) : 0)
}

/** Bisher gezählte Arbeitszeit — Pausen zählen nicht mit. */
export function workMs(snapshot: TimerSnapshot, now: number): number {
  const running = snapshot.running && snapshot.phase === 'work'
  return snapshot.workMs + (running ? Math.max(0, now - snapshot.segmentStart) : 0)
}

/**
 * Eine abgelaufene Phase abschließen und die nächste beginnen.
 *
 * Der neue Startzeitpunkt wird aus dem alten plus Phasenlänge berechnet, nicht
 * aus der aktuellen Uhrzeit. Das ist nicht nur genauer — es ist die
 * Voraussetzung dafür, dass zwei Geräte unabhängig voneinander auf exakt
 * denselben Zustand kommen. Mit `Date.now()` bekäme jedes Gerät einen eigenen
 * Wert, und die beiden würden sich beim Abgleich gegenseitig überschreiben.
 */
export function rollOver(snapshot: TimerSnapshot, config: PomodoroConfig): TimerSnapshot {
  const target = phaseTargetMs(snapshot.phase, config)
  const finishedWork = snapshot.phase === 'work'
  return {
    ...snapshot,
    workMs: finishedWork ? snapshot.workMs + target : snapshot.workMs,
    phase: nextPhase(snapshot, config),
    phaseMs: 0,
    segmentStart: snapshot.segmentStart + (target - snapshot.phaseMs),
    completedBlocks: finishedWork ? snapshot.completedBlocks + 1 : snapshot.completedBlocks,
  }
}

/** Obergrenze für settle(): bei 1-Minuten-Phasen reicht das für gut zwei Tage. */
const MAX_ROLLOVERS = 5000

/**
 * Den Timer auf den Stand von `now` bringen. War das Gerät länger aus, sind
 * womöglich mehrere Phasen vergangen — die werden alle nachgeholt, damit beide
 * Geräte zum selben Ergebnis kommen, egal wann sie zuletzt hingeschaut haben.
 *
 * Gibt die Zahl der nachgeholten Phasen mit zurück: beim ersten davon darf es
 * klingeln, bei fünf nachgeholten nicht fünfmal.
 */
export function settle(
  snapshot: TimerSnapshot,
  config: PomodoroConfig,
  now: number,
): { snapshot: TimerSnapshot; rollovers: number } {
  if (!snapshot.pomodoro || !snapshot.running) return { snapshot, rollovers: 0 }

  let current = snapshot
  let rollovers = 0
  while (
    rollovers < MAX_ROLLOVERS &&
    phaseMs(current, now) >= phaseTargetMs(current.phase, config)
  ) {
    current = rollOver(current, config)
    rollovers += 1
  }
  return { snapshot: current, rollovers }
}

/**
 * Die bisher gesammelten Arbeitsminuten — gerundet wie beim Eintragen.
 *
 * Gerundet und nicht abgeschnitten, damit die Zahl im Tagesstand genau die
 * ist, die beim Speichern in den Eintrag wandert: sonst spränge sie beim
 * „Eintragen“ um eine Minute.
 */
export function workMinutes(snapshot: TimerSnapshot | null, now: number): number {
  if (!snapshot) return 0
  return Math.round(workMs(snapshot, now) / 60_000)
}

export function startSnapshot(subjectId: string, pomodoro: boolean, now: number): TimerSnapshot {
  return {
    subjectId,
    phase: 'work',
    running: true,
    segmentStart: now,
    workMs: 0,
    phaseMs: 0,
    completedBlocks: 0,
    pomodoro,
  }
}

export function pauseSnapshot(snapshot: TimerSnapshot, now: number): TimerSnapshot {
  if (!snapshot.running) return snapshot
  return {
    ...snapshot,
    running: false,
    phaseMs: phaseMs(snapshot, now),
    workMs: workMs(snapshot, now),
    segmentStart: 0,
  }
}

export function resumeSnapshot(snapshot: TimerSnapshot, now: number): TimerSnapshot {
  if (snapshot.running) return snapshot
  return { ...snapshot, running: true, segmentStart: now }
}

/** Phase von Hand beenden — anders als beim Rollover zählt die echte Uhrzeit. */
export function skipSnapshot(snapshot: TimerSnapshot, config: PomodoroConfig, now: number): TimerSnapshot {
  const finishedWork = snapshot.phase === 'work'
  return {
    ...snapshot,
    workMs: finishedWork ? workMs(snapshot, now) : snapshot.workMs,
    phase: nextPhase(snapshot, config),
    phaseMs: 0,
    segmentStart: now,
    completedBlocks: finishedWork ? snapshot.completedBlocks + 1 : snapshot.completedBlocks,
  }
}
