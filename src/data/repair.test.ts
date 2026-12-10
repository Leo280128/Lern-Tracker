import { describe, expect, it } from 'vitest'
import { planRepair } from './repair'
import { seedSubjects } from './seed'
import type { LocalSession, LocalSubject } from './types'

const STAMP = '2026-12-01T10:00:00.000Z'
const NOW = '2026-12-09T12:00:00.000Z'

function subject(overrides: Partial<LocalSubject> = {}): LocalSubject {
  return {
    id: 'sub-1',
    name: 'Mathe',
    color_slot: 1,
    weekly_goal_minutes: 180,
    sort_order: 0,
    archived: false,
    created_at: STAMP,
    updated_at: STAMP,
    deleted_at: null,
    dirty: 0,
    ...overrides,
  }
}

function session(overrides: Partial<LocalSession> = {}): LocalSession {
  return {
    id: 'ses-1',
    subject_id: 'sub-1',
    date: '2026-12-07',
    minutes: 45,
    topic: '',
    note: '',
    focus: null,
    source: 'manual',
    started_at: null,
    ended_at: null,
    created_at: STAMP,
    updated_at: STAMP,
    deleted_at: null,
    dirty: 0,
    ...overrides,
  }
}

describe('planRepair', () => {
  it('lässt eine saubere Liste in Ruhe', () => {
    const plan = planRepair(
      [subject({ id: 'a', name: 'Mathe' }), subject({ id: 'b', name: 'Bio' })],
      [session()],
      NOW,
    )
    expect(plan.subjects).toHaveLength(0)
    expect(plan.sessions).toHaveLength(0)
  })

  it('behält das Startfach und löscht die zufällig angelegte Dublette', () => {
    const seeded = seedSubjects().find((s) => s.name === 'Mathe')!
    const stray = subject({ id: 'zufall-1', name: 'Mathe', created_at: STAMP })

    const plan = planRepair([stray, seeded], [], NOW)

    expect(plan.subjects.map((s) => s.id)).toEqual(['zufall-1'])
    expect(plan.subjects[0]!.deleted_at).toBe(NOW)
    expect(plan.subjects[0]!.dirty).toBe(1)
  })

  it('zieht die Einträge des gelöschten Fachs zum verbleibenden um', () => {
    const seeded = seedSubjects().find((s) => s.name === 'Mathe')!
    const stray = subject({ id: 'zufall-1', name: 'mathe ' })
    const sessions = [
      session({ id: 's1', subject_id: 'zufall-1' }),
      session({ id: 's2', subject_id: seeded.id }),
      session({ id: 's3', subject_id: 'zufall-1', deleted_at: STAMP }),
    ]

    const plan = planRepair([seeded, stray], sessions, NOW)

    // Nur der noch sichtbare Eintrag zieht um; der gelöschte bleibt liegen.
    expect(plan.sessions.map((s) => s.id)).toEqual(['s1'])
    expect(plan.sessions[0]!.subject_id).toBe(seeded.id)
    expect(plan.sessions[0]!.updated_at).toBe(NOW)
    expect(plan.sessions[0]!.dirty).toBe(1)
  })

  it('entscheidet unabhängig vom Gerät immer gleich', () => {
    const a = subject({ id: 'bbb', name: 'Latein', created_at: '2026-11-01T00:00:00.000Z' })
    const b = subject({ id: 'aaa', name: 'Latein', created_at: '2026-11-02T00:00:00.000Z' })

    // Dieselben Zeilen, andere Reihenfolge: dasselbe Ergebnis. Sonst behielte
    // das iPad ein anderes Fach als der iMac.
    const first = planRepair([a, b], [], NOW).subjects.map((s) => s.id)
    const second = planRepair([b, a], [], NOW).subjects.map((s) => s.id)
    expect(first).toEqual(second)
    // Das älter angelegte Fach bleibt.
    expect(first).toEqual(['aaa'])
  })

  it('fasst auch drei gleichnamige Fächer auf eines zusammen', () => {
    const rows = [
      subject({ id: 'a', name: 'Erdkunde', created_at: '2026-11-01T00:00:00.000Z' }),
      subject({ id: 'b', name: 'Erdkunde', created_at: '2026-11-03T00:00:00.000Z' }),
      subject({ id: 'c', name: 'ERDKUNDE', created_at: '2026-11-05T00:00:00.000Z' }),
    ]
    expect(planRepair(rows, [], NOW).subjects.map((s) => s.id)).toEqual(['b', 'c'])
  })

  it('löscht weder archivierte noch bereits gelöschte Fächer', () => {
    const rows = [
      subject({ id: 'a', name: 'Bio' }),
      subject({ id: 'b', name: 'Bio', archived: true }),
      subject({ id: 'c', name: 'Bio', deleted_at: STAMP }),
    ]
    expect(planRepair(rows, [], NOW).subjects).toHaveLength(0)
  })

  describe('verwaiste Einträge', () => {
    it('hängt einen Eintrag am gelöschten Fach an das gleichnamige lebende um', () => {
      // Genau der Fall, der eine gestern eingetragene Zeit verschwinden
      // lässt: das andere Gerät hat die Dublette aufgelöst, der Eintrag kam
      // erst danach an und zeigt noch auf das gelöschte Fach.
      const rows = [
        subject({ id: 'bio-bleibt', name: 'Bio' }),
        subject({ id: 'bio-weg', name: 'Bio', deleted_at: STAMP }),
      ]
      const sessions = [session({ id: 's1', subject_id: 'bio-weg', minutes: 210 })]

      const plan = planRepair(rows, sessions, NOW)

      expect(plan.subjects).toHaveLength(0)
      expect(plan.sessions).toHaveLength(1)
      expect(plan.sessions[0]!.subject_id).toBe('bio-bleibt')
      expect(plan.sessions[0]!.minutes).toBe(210)
      expect(plan.sessions[0]!.dirty).toBe(1)
    })

    it('nimmt ein archiviertes Fach nur, wenn es kein offenes gibt', () => {
      const rows = [
        subject({ id: 'alt', name: 'Latein', archived: true }),
        subject({ id: 'weg', name: 'Latein', deleted_at: STAMP }),
      ]
      const plan = planRepair(rows, [session({ subject_id: 'weg' })], NOW)
      expect(plan.sessions[0]!.subject_id).toBe('alt')
    })

    it('lässt einen Eintrag liegen, wenn es das Fach gar nicht mehr gibt', () => {
      // Ein selbst gelöschtes Fach ohne Nachfolger: hier gibt es nichts zu
      // raten, der Eintrag bleibt, wo er ist.
      const rows = [subject({ id: 'weg', name: 'Chemie', deleted_at: STAMP })]
      expect(planRepair(rows, [session({ subject_id: 'weg' })], NOW)).toEqual({
        subjects: [],
        sessions: [],
      })
    })
  })
})
