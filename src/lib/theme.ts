import type { ThemeChoice } from '../data/types'

/** Was das Betriebssystem gerade möchte. */
export function systemPrefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? true
}

/** Ist gerade das dunkle Design zu sehen? */
export function isDarkTheme(theme: ThemeChoice): boolean {
  return theme === 'dark' || (theme === 'system' && systemPrefersDark())
}
