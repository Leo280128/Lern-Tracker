import type { TimerSnapshot } from '../data/types'

/**
 * Länge eines Fokusblocks in Millisekunden; null für die Stoppuhr, die
 * ohne Ziel läuft.
 *
 * Mehr als eine Phase gibt es nicht: früher wechselte der Timer zwischen
 * Fokus, kurzer und langer Pause, und die Pausen zählten nicht als
 * Lernzeit. Jetzt läuft eine einzige Uhr.
 */
export function blockTargetMs(workMinutes: number | null): number | null {
  if (workMinutes == null) return null
  return Math.max(1, workMinutes) * 60_000
}

/** Bisher gezählte Lernzeit, einschließlich des laufenden Abschnitts. */
export function workMs(snapshot: TimerSnapshot, now: number): number {
  return snapshot.workMs + (snapshot.running ? Math.max(0, now - snapshot.segmentStart) : 0)
}

/**
 * Die bisher gesammelten Lernminuten — gerundet wie beim Eintragen.
 *
 * Gerundet und nicht abgeschnitten, damit die Zahl im Tagesstand genau die
 * ist, die beim Speichern in den Eintrag wandert: sonst spränge sie beim
 * „Eintragen“ um eine Minute.
 */
export function workMinutes(snapshot: TimerSnapshot | null, now: number): number {
  if (!snapshot) return 0
  return Math.round(workMs(snapshot, now) / 60_000)
}

export function startSnapshot(
  subjectId: string | null,
  targetMinutes: number | null,
  now: number,
): TimerSnapshot {
  return { subjectId, targetMinutes, running: true, segmentStart: now, workMs: 0 }
}

/**
 * Anhalten. Der laufende Abschnitt wird abgerechnet und in `workMs`
 * verbucht — danach steht die gezählte Zeit still, egal wie lange die
 * Unterbrechung dauert und ob das Gerät zwischendurch aus war.
 */
export function pauseSnapshot(snapshot: TimerSnapshot, now: number): TimerSnapshot {
  if (!snapshot.running) return snapshot
  return { ...snapshot, running: false, workMs: workMs(snapshot, now), segmentStart: 0 }
}

export function resumeSnapshot(snapshot: TimerSnapshot, now: number): TimerSnapshot {
  if (snapshot.running) return snapshot
  return { ...snapshot, running: true, segmentStart: now }
}
