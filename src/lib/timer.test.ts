import { describe, expect, it } from 'vitest'
import {
  blockTargetMs,
  pauseSnapshot,
  resumeSnapshot,
  startSnapshot,
  workMinutes,
  workMs,
} from './timer'

const T0 = 1_700_000_000_000
const MIN = 60_000

describe('Timer', () => {
  it('zählt die Zeit seit dem Start', () => {
    const start = startSnapshot('bio', 25, T0)
    expect(workMs(start, T0)).toBe(0)
    expect(workMs(start, T0 + 10 * MIN)).toBe(10 * MIN)
  })

  it('hält die Uhr beim Anhalten an und nimmt sie beim Weitermachen wieder auf', () => {
    const paused = pauseSnapshot(startSnapshot('bio', 25, T0), T0 + 4 * MIN)
    // Nach dem Anhalten vergeht keine Zeit mehr, egal wie lange man wartet.
    expect(workMs(paused, T0 + 90 * MIN)).toBe(4 * MIN)

    const resumed = resumeSnapshot(paused, T0 + 90 * MIN)
    expect(workMs(resumed, T0 + 91 * MIN)).toBe(5 * MIN)
  })

  it('hält zweimal Anhalten aus, ohne Zeit zu verlieren oder zu erfinden', () => {
    const once = pauseSnapshot(startSnapshot('bio', 25, T0), T0 + 4 * MIN)
    const twice = pauseSnapshot(once, T0 + 30 * MIN)
    expect(twice).toEqual(once)
  })

  it('läuft über den vollen Block hinaus weiter', () => {
    // Früher begann hier die Pause und die Uhr stand. Jetzt zählt sie
    // weiter: wer sitzen bleibt, soll die Zeit nicht verlieren.
    const start = startSnapshot('bio', 25, T0)
    expect(workMs(start, T0 + 70 * MIN)).toBe(70 * MIN)
  })

  it('nimmt für die Blocklänge mindestens eine Minute', () => {
    expect(blockTargetMs(25)).toBe(25 * MIN)
    expect(blockTargetMs(0)).toBe(MIN)
    expect(blockTargetMs(-5)).toBe(MIN)
  })

  it('kennt die Stoppuhr am fehlenden Ziel', () => {
    expect(blockTargetMs(null)).toBeNull()
    const watch = startSnapshot(null, null, T0)
    expect(watch.targetMinutes).toBeNull()
    expect(watch.subjectId).toBeNull()
    // Ohne Ziel zählt sie genauso wie mit, nur ohne Ende.
    expect(workMs(watch, T0 + 3 * 60 * MIN)).toBe(3 * 60 * MIN)
  })
})

describe('workMinutes', () => {
  it('zählt nichts, solange kein Timer läuft', () => {
    expect(workMinutes(null, T0)).toBe(0)
  })

  it('rundet wie der Eintrag, der daraus wird', () => {
    const start = startSnapshot('bio', 25, T0)
    // Eine halbe Minute ist schon eine: so landet sie auch im Eintrag.
    expect(workMinutes(start, T0 + 29_000)).toBe(0)
    expect(workMinutes(start, T0 + 30_000)).toBe(1)
    expect(workMinutes(start, T0 + 7 * MIN + 20_000)).toBe(7)
    expect(workMinutes(start, T0 + 7 * MIN + 40_000)).toBe(8)
  })

  it('wächst nicht weiter, solange der Timer steht', () => {
    const paused = pauseSnapshot(startSnapshot('bio', 25, T0), T0 + 12 * MIN)
    expect(workMinutes(paused, T0 + 12 * MIN)).toBe(12)
    expect(workMinutes(paused, T0 + 40 * MIN)).toBe(12)
  })
})
