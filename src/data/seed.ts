import type { LocalSession, LocalSettings, LocalSubject } from './types'
import { nowStamp, newId } from './ids'

/** Vorbelegung beim allerersten Start — in den Einstellungen frei änderbar. */
const START_SUBJECTS: { name: string; color_slot: number }[] = [
  { name: 'Mathe', color_slot: 1 },
  { name: 'Bio', color_slot: 3 },
  { name: 'Englisch', color_slot: 2 },
  { name: 'Erdkunde', color_slot: 4 },
]

export const DEFAULT_DAILY_GOAL = 90
export const DEFAULT_WEEKLY_GOAL = 180

export function seedSubjects(): LocalSubject[] {
  const now = nowStamp()
  return START_SUBJECTS.map((s, index) => ({
    id: newId(),
    name: s.name,
    color_slot: s.color_slot,
    weekly_goal_minutes: DEFAULT_WEEKLY_GOAL,
    sort_order: index,
    archived: false,
    created_at: now,
    updated_at: now,
    deleted_at: null,
    dirty: 1,
  }))
}

export function defaultSettings(): LocalSettings {
  return {
    id: 'singleton',
    display_name: '',
    daily_goal_minutes: DEFAULT_DAILY_GOAL,
    pomodoro_work: 25,
    pomodoro_break: 5,
    pomodoro_long_break: 15,
    pomodoro_cycle: 4,
    theme: 'system',
    updated_at: nowStamp(),
    dirty: 1,
  }
}

export const NO_SESSIONS: LocalSession[] = []
