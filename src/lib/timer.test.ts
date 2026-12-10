import { describe, expect, it } from 'vitest'
import {
  pauseSnapshot,
  phaseMs,
  resumeSnapshot,
  rollOver,
  settle,
  skipSnapshot,
  startSnapshot,
  workMinutes,
  workMs,
} from './timer'
import type { PomodoroConfig, TimerSnapshot } from '../data/types'

const config: PomodoroConfig = { work: 25, break: 5, longBreak: 15, cycle: 4 }
const T0 = 1_700_000_000_000
const MIN = 60_000

describe('Timer-Phasen', () => {
  it('zählt Arbeitszeit, aber keine Pausenzeit', () => {
    const start = startSnapshot('bio', true, T0)
    expect(workMs(start, T0 + 10 * MIN)).toBe(10 * MIN)

    const inBreak: TimerSnapshot = { ...start, phase: 'break' }
    expect(workMs(inBreak, T0 + 10 * MIN)).toBe(0)
    expect(phaseMs(inBreak, T0 + 10 * MIN)).toBe(10 * MIN)
  })

  it('hält die Uhr beim Pausieren an und nimmt sie beim Weitermachen wieder auf', () => {
    const paused = pauseSnapshot(startSnapshot('bio', true, T0), T0 + 4 * MIN)
    // Nach dem Pausieren vergeht keine Zeit mehr, egal wie lange man wartet.
    expect(workMs(paused, T0 + 90 * MIN)).toBe(4 * MIN)

    const resumed = resumeSnapshot(paused, T0 + 90 * MIN)
    expect(workMs(resumed, T0 + 91 * MIN)).toBe(5 * MIN)
  })

  it('folgt dem Pomodoro-Zyklus: nach dem vierten Block die lange Pause', () => {
    let snap = startSnapshot('bio', true, T0)
    const phases: string[] = []
    for (let i = 0; i < 8; i++) {
      snap = rollOver(snap, config)
      phases.push(snap.phase)
    }
    expect(phases).toEqual(['break', 'work', 'break', 'work', 'break', 'work', 'long', 'work'])
    expect(snap.completedBlocks).toBe(4)
  })

  it('setzt den Phasenstart aus dem alten Start fort, nicht aus der Uhrzeit', () => {
    // Darauf beruht die Gleichheit auf beiden Geräten: der Folgezustand hängt
    // nur vom Vorzustand ab, nicht davon, wann ein Gerät ihn bemerkt.
    const snap = startSnapshot('bio', true, T0)
    expect(rollOver(snap, config).segmentStart).toBe(T0 + 25 * MIN)
  })

  it('kommt auf beiden Geräten zum selben Zustand, egal wann sie hinschauen', () => {
    const snap = startSnapshot('bio', true, T0)
    // Gerät A schaut nach 26 Minuten, dann nach 70.
    const a1 = settle(snap, config, T0 + 26 * MIN).snapshot
    const a2 = settle(a1, config, T0 + 70 * MIN).snapshot
    // Gerät B war aus und schaut erst nach 70 Minuten.
    const b = settle(snap, config, T0 + 70 * MIN).snapshot
    expect(a2).toEqual(b)
  })

  it('holt mehrere verpasste Phasen auf einmal nach', () => {
    const snap = startSnapshot('bio', true, T0)
    // 25 Fokus, 5 Pause, 25 Fokus — nach 55 Minuten sind zwei Blöcke fertig,
    // nach 58 läuft die zweite Pause seit drei Minuten.
    const { snapshot: settled, rollovers } = settle(snap, config, T0 + 58 * MIN)
    expect(rollovers).toBe(3)
    expect(settled.phase).toBe('break')
    expect(settled.completedBlocks).toBe(2)
    expect(phaseMs(settled, T0 + 58 * MIN)).toBe(3 * MIN)
    // Pausen zählen nicht mit: 2 × 25 Minuten Fokus.
    expect(workMs(settled, T0 + 58 * MIN)).toBe(50 * MIN)
  })

  it('rührt einen pausierten oder einen Stoppuhr-Timer nicht an', () => {
    const paused = pauseSnapshot(startSnapshot('bio', true, T0), T0 + 40 * MIN)
    expect(settle(paused, config, T0 + 200 * MIN).rollovers).toBe(0)

    const stopwatch = startSnapshot('bio', false, T0)
    expect(settle(stopwatch, config, T0 + 200 * MIN).rollovers).toBe(0)
  })

  it('zählt beim Überspringen die wirklich gelernte Zeit, nicht die volle Phase', () => {
    const snap = startSnapshot('bio', true, T0)
    const skipped = skipSnapshot(snap, config, T0 + 9 * MIN)
    expect(skipped.workMs).toBe(9 * MIN)
    expect(skipped.phase).toBe('break')
    expect(skipped.segmentStart).toBe(T0 + 9 * MIN)
  })
})

describe('workMinutes', () => {
  it('zählt nichts, solange kein Timer läuft', () => {
    expect(workMinutes(null, T0)).toBe(0)
  })

  it('rundet wie der Eintrag, der daraus wird', () => {
    const start = startSnapshot('bio', false, T0)
    // Eine halbe Minute ist schon eine: so landet sie auch im Eintrag.
    expect(workMinutes(start, T0 + 29_000)).toBe(0)
    expect(workMinutes(start, T0 + 30_000)).toBe(1)
    expect(workMinutes(start, T0 + 7 * MIN + 20_000)).toBe(7)
    expect(workMinutes(start, T0 + 7 * MIN + 40_000)).toBe(8)
  })

  it('wächst in der Pause nicht weiter', () => {
    const start = startSnapshot('bio', true, T0)
    const paused = pauseSnapshot(start, T0 + 12 * MIN)
    expect(workMinutes(paused, T0 + 12 * MIN)).toBe(12)
    expect(workMinutes(paused, T0 + 40 * MIN)).toBe(12)
  })
})
