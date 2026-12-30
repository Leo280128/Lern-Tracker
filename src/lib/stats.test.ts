import { describe, expect, it } from 'vitest'
import {
  activeDays,
  bucketSeries,
  dailySeries,
  goalForDate,
  goalStreak,
  hasUniformGoal,
  movingAverage,
  pickGranularity,
  projection,
  records,
  subjectBreakdown,
  sumMinutes,
  weekGoal,
  weekPace,
  withRunning,
} from './stats'
import type { Session, Subject } from '../data/types'

function subject(id: string, name: string, weekly = 210): Subject {
  return {
    id,
    name,
    color_slot: 1,
    weekly_goal_minutes: weekly,
    sort_order: 0,
    archived: false,
    created_at: '2026-01-01T00:00:00.000Z',
    updated_at: '2026-01-01T00:00:00.000Z',
    deleted_at: null,
  }
}

function session(subject_id: string, date: string, minutes: number, focus: number | null = null): Session {
  return {
    id: `${subject_id}-${date}-${minutes}`,
    subject_id,
    date,
    minutes,
    topic: '',
    note: '',
    focus,
    source: 'manual',
    started_at: null,
    ended_at: null,
    created_at: `${date}T10:00:00.000Z`,
    updated_at: `${date}T10:00:00.000Z`,
    deleted_at: null,
  }
}

const MATHE = subject('m', 'Mathe', 210)
const BIO = subject('b', 'Bio', 140)

describe('dailySeries', () => {
  it('füllt Lücken mit Nullen und summiert mehrere Sessions pro Tag', () => {
    const data = [
      session('m', '2026-12-07', 30),
      session('b', '2026-12-07', 45),
      session('m', '2026-12-09', 60),
    ]
    expect(dailySeries(data, '2026-12-07', '2026-12-10')).toEqual([
      { date: '2026-12-07', minutes: 75 },
      { date: '2026-12-08', minutes: 0 },
      { date: '2026-12-09', minutes: 60 },
      { date: '2026-12-10', minutes: 0 },
    ])
  })

  it('ignoriert Sessions außerhalb des Zeitraums', () => {
    const data = [session('m', '2026-12-01', 99), session('m', '2026-12-08', 20)]
    expect(sumMinutes(dailySeries(data, '2026-12-07', '2026-12-09'))).toBe(0 + 20)
    expect(activeDays(dailySeries(data, '2026-12-07', '2026-12-09'))).toBe(1)
  })
})

describe('movingAverage', () => {
  it('bleibt null, solange das Fenster nicht voll ist', () => {
    const points = [10, 20, 30, 40].map((m, i) => ({ date: `2026-12-0${i + 1}`, minutes: m }))
    expect(movingAverage(points, 3)).toEqual([null, null, 20, 30])
  })

  it('rechnet Nulltage mit — sonst würde eine Pause den Schnitt schönen', () => {
    const points = [60, 0, 0].map((m, i) => ({ date: `2026-12-0${i + 1}`, minutes: m }))
    expect(movingAverage(points, 3)).toEqual([null, null, 20])
  })
})

describe('bucketSeries', () => {
  it('fasst Tage zu Kalenderwochen zusammen', () => {
    const points = dailySeries(
      [session('m', '2026-12-07', 60), session('m', '2026-12-14', 30), session('m', '2026-12-15', 30)],
      '2026-12-07',
      '2026-12-20',
    )
    const weeks = bucketSeries(points, 'week')
    expect(weeks).toHaveLength(2)
    expect(weeks[0]).toMatchObject({ key: '2026-12-07', minutes: 60, days: 7 })
    expect(weeks[1]).toMatchObject({ key: '2026-12-14', minutes: 60, days: 7 })
    expect(weeks[0]?.label).toBe('KW 50')
  })

  it('wählt die Auflösung nach Länge des Zeitraums', () => {
    expect(pickGranularity('2026-12-01', '2026-12-31')).toBe('day')
    expect(pickGranularity('2026-01-01', '2026-12-31')).toBe('week')
    expect(pickGranularity('2024-01-01', '2026-12-31')).toBe('month')
  })
})

describe('subjectBreakdown', () => {
  const data = [
    session('m', '2026-12-07', 90, 4),
    session('m', '2026-12-08', 30, 2),
    session('b', '2026-12-08', 60, null),
  ]

  it('sortiert nach Zeit und berechnet Anteile', () => {
    const stats = subjectBreakdown(data, [MATHE, BIO], '2026-12-07', '2026-12-13', '2026-12-08')
    expect(stats.map((s) => s.subject.id)).toEqual(['m', 'b'])
    expect(stats[0]?.minutes).toBe(120)
    expect(stats[0]?.share).toBeCloseTo(120 / 180)
    expect(stats[1]?.share).toBeCloseTo(60 / 180)
  })

  it('rechnet das Wochenziel auf die Länge des Zeitraums hoch', () => {
    const week = subjectBreakdown(data, [MATHE], '2026-12-07', '2026-12-13', '2026-12-08')
    expect(week[0]?.goalMinutes).toBe(210)
    const twoWeeks = subjectBreakdown(data, [MATHE], '2026-12-07', '2026-12-20', '2026-12-08')
    expect(twoWeeks[0]?.goalMinutes).toBe(420)
  })

  it('mittelt die Fokus-Bewertung nur über bewertete Sessions', () => {
    const stats = subjectBreakdown(data, [MATHE, BIO], '2026-12-07', '2026-12-13', '2026-12-08')
    expect(stats[0]?.focusAverage).toBe(3)
    expect(stats[1]?.focusAverage).toBeNull()
  })

  it('meldet vernachlässigte Fächer über den Zeitraum hinaus', () => {
    const stats = subjectBreakdown(
      [session('m', '2026-11-20', 60)],
      [MATHE, BIO],
      '2026-12-07',
      '2026-12-13',
      '2026-12-07',
    )
    const mathe = stats.find((s) => s.subject.id === 'm')
    expect(mathe?.minutes).toBe(0)
    expect(mathe?.lastDate).toBe('2026-11-20')
    expect(mathe?.daysSince).toBe(17)
    expect(stats.find((s) => s.subject.id === 'b')?.daysSince).toBeNull()
  })
})

describe('goalStreak', () => {
  const goal = () => 90

  it('zählt nur Tage, an denen das Tagesziel erreicht wurde', () => {
    const data = [
      session('m', '2026-12-05', 90),
      session('m', '2026-12-06', 60), // unter Ziel
      session('m', '2026-12-07', 95),
    ]
    const info = goalStreak(data, goal, '2026-12-07')
    expect(info.todayReached).toBe(true)
    expect(info.current).toBe(1)
    expect(info.longest).toBe(1)
  })

  it('summiert mehrere Sessions eines Tages zum Ziel', () => {
    const data = [session('m', '2026-12-07', 45), session('b', '2026-12-07', 45)]
    expect(goalStreak(data, goal, '2026-12-07').todayReached).toBe(true)
  })

  it('bricht nicht ab, solange der heutige Tag noch läuft', () => {
    const data = [
      session('m', '2026-12-05', 90),
      session('m', '2026-12-06', 120),
      session('m', '2026-12-07', 20), // heute noch nicht erreicht
    ]
    const info = goalStreak(data, goal, '2026-12-07')
    expect(info.todayReached).toBe(false)
    expect(info.current).toBe(2)
  })

  it('findet die längste Serie der Vergangenheit', () => {
    const data = [
      session('m', '2026-11-01', 90),
      session('m', '2026-11-02', 90),
      session('m', '2026-11-03', 90),
      session('m', '2026-11-05', 90),
      session('m', '2026-12-07', 90),
    ]
    const info = goalStreak(data, goal, '2026-12-07')
    expect(info.longest).toBe(3)
    expect(info.current).toBe(1)
  })

  it('zählt erreichte Tage im gewählten Zeitraum', () => {
    const data = [
      session('m', '2026-12-01', 90),
      session('m', '2026-12-02', 30), // 60 zu wenig …
      session('m', '2026-12-03', 180), // … und am Folgetag 90 übrig
    ]
    const info = goalStreak(data, goal, '2026-12-07', { from: '2026-12-01', to: '2026-12-07' })
    expect(info.reachedInRange).toBe(3)
    expect(info.rescuedInRange).toBe(1)
  })

  it('bleibt bei Tagesziel 0 ohne Serie', () => {
    const info = goalStreak([session('m', '2026-12-07', 60)], () => 0, '2026-12-07')
    expect(info.current).toBe(0)
    expect(info.todayReached).toBe(false)
  })
})

describe('projection', () => {
  it('rechnet mitten in der Woche aufs Ziel hoch', () => {
    // Mo–So, heute ist Mittwoch: 3 Tage gelaufen, 4 offen.
    const points = dailySeries(
      [session('m', '2026-12-07', 60), session('m', '2026-12-08', 60), session('m', '2026-12-09', 60)],
      '2026-12-07',
      '2026-12-13',
    )
    const p = projection(points, 630, '2026-12-09')
    expect(p.minutes).toBe(180)
    expect(p.daysElapsed).toBe(3)
    expect(p.daysRemaining).toBe(4)
    expect(p.remainingMinutes).toBe(450)
    expect(p.perRemainingDay).toBe(113)
    expect(p.projected).toBe(420)
    expect(p.onTrack).toBe(false)
  })

  it('erkennt einen Zeitraum, der im Plan liegt', () => {
    const points = dailySeries(
      [session('m', '2026-12-07', 120), session('m', '2026-12-08', 120)],
      '2026-12-07',
      '2026-12-13',
    )
    const p = projection(points, 630, '2026-12-08')
    expect(p.projected).toBe(840)
    expect(p.onTrack).toBe(true)
  })

  it('behandelt abgeschlossene Zeiträume vollständig', () => {
    const points = dailySeries([session('m', '2026-11-02', 300)], '2026-11-02', '2026-11-08')
    const p = projection(points, 630, '2026-12-07')
    expect(p.daysElapsed).toBe(7)
    expect(p.daysRemaining).toBe(0)
    expect(p.perRemainingDay).toBe(330)
    expect(p.projected).toBe(300)
  })
})

describe('records', () => {
  it('findet Bestmarken über alle Daten', () => {
    const data = [
      session('m', '2026-12-07', 50),
      session('b', '2026-12-07', 70),
      session('m', '2026-12-14', 200),
      session('m', '2026-12-15', 30),
    ]
    const r = records(data, () => 90, '2026-12-20')
    expect(r.bestDay).toEqual({ date: '2026-12-14', minutes: 200 })
    expect(r.bestWeek).toEqual({ key: '2026-12-14', minutes: 230 })
    expect(r.longestSession).toBe(200)
  })

  it('kommt mit leeren Daten zurecht', () => {
    const r = records([], () => 90, '2026-12-07')
    expect(r.bestDay).toBeNull()
    expect(r.bestWeek).toBeNull()
    expect(r.longestSession).toBe(0)
    expect(r.bestStreak).toBe(0)
  })
})

describe('Ziele je Wochentag', () => {
  // Montag zuerst — dieselbe Reihenfolge wie weekdayIndex.
  const goals = [60, 90, 90, 90, 120, 240, 0]

  it('ordnet jedem Datum das Ziel seines Wochentags zu', () => {
    expect(goalForDate(goals, '2026-12-07')).toBe(60) // Montag
    expect(goalForDate(goals, '2026-12-11')).toBe(120) // Freitag
    expect(goalForDate(goals, '2026-12-12')).toBe(240) // Samstag
    expect(goalForDate(goals, '2026-12-13')).toBe(0) // Sonntag
  })

  it('summiert die sieben Werte zum Wochenziel', () => {
    expect(weekGoal(goals)).toBe(690)
  })

  it('erkennt, ob alle Tage dasselbe Ziel haben', () => {
    expect(hasUniformGoal(goals)).toBe(false)
    expect(hasUniformGoal([90, 90, 90, 90, 90, 90, 90])).toBe(true)
  })

  it('bricht die Serie an einem Tag ohne Ziel ab, statt ihn geschenkt zu zählen', () => {
    // Sonntag steht auf 0 — gelernt wurde trotzdem.
    const data = [
      session('m', '2026-12-11', 130), // Fr, Ziel 120: erreicht
      session('m', '2026-12-12', 250), // Sa, Ziel 240: erreicht
      session('m', '2026-12-13', 300), // So, Ziel 0
    ]
    const info = goalStreak(data, (date) => goalForDate(goals, date), '2026-12-13')
    expect(info.todayReached).toBe(false)
    expect(info.longest).toBe(2)
  })
})

describe('Ausgleich von Fehltagen', () => {
  const goal = () => 90

  it('rettet einen Fehltag, wenn am Tag danach nachgearbeitet wurde', () => {
    const data = [
      session('m', '2026-12-05', 90),
      session('m', '2026-12-06', 60), // 30 zu wenig
      session('m', '2026-12-07', 120), // eigenes Ziel + 30
    ]
    const info = goalStreak(data, goal, '2026-12-07')
    expect(info.current).toBe(3)
  })

  it('rettet ihn auch, wenn am Tag davor vorgearbeitet wurde', () => {
    const data = [
      session('m', '2026-12-05', 150), // eigenes Ziel + 60
      session('m', '2026-12-06', 30), // 60 zu wenig
      session('m', '2026-12-07', 90),
    ]
    expect(goalStreak(data, goal, '2026-12-07').current).toBe(3)
  })

  it('rettet nichts, wenn der Nachbartag nur sein eigenes Ziel schafft', () => {
    const data = [
      session('m', '2026-12-05', 90),
      session('m', '2026-12-06', 60),
      session('m', '2026-12-07', 90), // kein Überschuss
    ]
    const info = goalStreak(data, goal, '2026-12-07')
    expect(info.current).toBe(1) // nur heute
    expect(info.longest).toBe(1)
  })

  it('reicht der Überschuss nicht für den ganzen Fehlbetrag, zählt er nicht', () => {
    const data = [
      session('m', '2026-12-06', 30), // 60 zu wenig
      session('m', '2026-12-07', 140), // nur 50 übrig
    ]
    expect(goalStreak(data, goal, '2026-12-07').current).toBe(1)
  })

  it('gibt denselben Überschuss nicht zweimal aus', () => {
    // Beide Nachbarn fehlen 60; der Samstag hat nur 60 übrig.
    const data = [
      session('m', '2026-12-05', 30),
      session('m', '2026-12-06', 150),
      session('m', '2026-12-07', 30),
    ]
    const info = goalStreak(data, goal, '2026-12-07')
    // Der frühere Tag bekommt ihn, der spätere geht leer aus. Heute zählt
    // nicht mit, bricht aber auch nichts ab — die Serie endet gestern.
    expect(info.current).toBe(2) // 5. (gerettet) und 6.
    expect(info.longest).toBe(2)
    expect(info.todayReached).toBe(false)
  })

  it('ein Tag ohne Ziel lässt sich nicht ausgleichen', () => {
    const data = [session('m', '2026-12-06', 0), session('m', '2026-12-07', 600)]
    expect(goalStreak(data, () => 0, '2026-12-07').current).toBe(0)
  })

  it('weist ausgeglichene Tage im Zeitraum gesondert aus', () => {
    const data = [
      session('m', '2026-12-05', 90),
      session('m', '2026-12-06', 60),
      session('m', '2026-12-07', 120),
    ]
    const info = goalStreak(data, goal, '2026-12-07', { from: '2026-12-05', to: '2026-12-07' })
    expect(info.reachedInRange).toBe(3)
    expect(info.rescuedInRange).toBe(1)
  })
})

describe('Hinweis auf Nacharbeit', () => {
  const goal = () => 90

  it('nennt den Fehlbetrag von gestern', () => {
    const data = [session('m', '2026-12-06', 55)]
    expect(goalStreak(data, goal, '2026-12-07').makeUpMinutes).toBe(35)
  })

  it('schweigt, wenn gestern das Ziel erreicht wurde', () => {
    const data = [session('m', '2026-12-06', 90)]
    expect(goalStreak(data, goal, '2026-12-07').makeUpMinutes).toBeNull()
  })

  it('schweigt, wenn gestern bereits durch Vorarbeit gerettet ist', () => {
    const data = [
      session('m', '2026-12-05', 180), // 90 übrig
      session('m', '2026-12-06', 30), // 60 zu wenig — gedeckt
    ]
    expect(goalStreak(data, goal, '2026-12-07').makeUpMinutes).toBeNull()
  })

  it('schweigt vor dem ersten Eintrag überhaupt', () => {
    expect(goalStreak([], goal, '2026-12-07').makeUpMinutes).toBeNull()
  })
})

describe('withRunning', () => {
  const sessions = [{ subject_id: 'a', date: '2026-12-10', minutes: 30, focus: null }]

  it('gibt dieselbe Liste zurück, wenn nichts läuft', () => {
    // Identität, nicht nur Gleichheit: die Memos der Ansichten hängen daran.
    expect(withRunning(sessions, null)).toBe(sessions)
  })

  it('hängt den laufenden Block an, ohne die Einträge zu verändern', () => {
    const running = { subject_id: 'b', date: '2026-12-10', minutes: 7, focus: null }
    const all = withRunning(sessions, running)
    expect(all).toHaveLength(2)
    expect(sumMinutes(all)).toBe(37)
    expect(sessions).toHaveLength(1)
  })
})

describe('weekPace', () => {
  // 21.–27. Dezember ist die Vorwoche, der 28. ein Montag.
  const sessions = [
    session('a', '2026-12-20', 500),
    session('a', '2026-12-21', 60),
    session('a', '2026-12-23', 40),
    session('a', '2026-12-26', 300),
    session('a', '2026-12-28', 90),
    session('a', '2026-12-30', 20),
  ]

  it('vergleicht den Montag nur mit dem letzten Montag', () => {
    expect(weekPace(sessions, '2026-12-28')).toEqual({ current: 90, previous: 60, delta: 30 })
  })

  it('zählt beide Wochen bis zum selben Wochentag, den Tag eingeschlossen', () => {
    expect(weekPace(sessions, '2026-12-29')).toEqual({ current: 90, previous: 60, delta: 30 })
    expect(weekPace(sessions, '2026-12-30')).toEqual({ current: 110, previous: 100, delta: 10 })
  })

  it('nimmt sonntags die ganze Vorwoche', () => {
    expect(weekPace(sessions, '2027-01-03')).toEqual({ current: 110, previous: 400, delta: -290 })
  })
})
