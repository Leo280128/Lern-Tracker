/** Wo das Licht im Ring für das Tagesziel steht, alles als Anteil einer Runde. */
export interface GoalLight {
  /** Wie viel der Rinne gefüllt ist, 0 bis 1. */
  filled: number
  /** Wo die Spitze steht, 0 bis 1 ab zwölf Uhr. Über dem Ziel läuft sie weiter. */
  head: number
  /** Ob die Spitze schon über das Ziel hinaus ist und über sich selbst liegt. */
  over: boolean
  /** Wie viel hinter der Spitze die laufende Stoppuhr beigetragen hat. */
  live: number
}

export function goalLight(minutes: number, goal: number, running = 0): GoalLight {
  if (goal <= 0 || minutes <= 0) return { filled: 0, head: 0, over: false, live: 0 }
  const laps = minutes / goal
  return {
    filled: Math.min(1, laps),
    head: laps <= 1 ? laps : laps % 1,
    over: laps > 1,
    live: Math.min(1, laps, Math.max(0, running) / goal),
  }
}

/**
 * Die Marken für volle Stunden, als Anteil einer Runde. Die letzte Stunde
 * gehört nicht dazu, wenn sie genau aufs Ziel fällt: Dort steht das Ziel.
 */
export function hourMarks(goal: number): number[] {
  const marks: number[] = []
  for (let at = 60; at < goal; at += 60) marks.push(at / goal)
  return marks
}
