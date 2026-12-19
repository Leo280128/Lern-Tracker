import { useSyncExternalStore } from 'react'
import type { ThemeChoice } from '../data/types'

const DARK_QUERY = '(prefers-color-scheme: dark)'

/** Was das Betriebssystem gerade möchte. */
export function systemPrefersDark(): boolean {
  return window.matchMedia?.(DARK_QUERY).matches ?? true
}

/** Ist gerade das dunkle Design zu sehen? */
export function isDarkTheme(theme: ThemeChoice, systemDark = systemPrefersDark()): boolean {
  return theme === 'dark' || (theme === 'system' && systemDark)
}

function subscribe(onChange: () => void): () => void {
  const query = window.matchMedia?.(DARK_QUERY)
  query?.addEventListener('change', onChange)
  return () => query?.removeEventListener('change', onChange)
}

/**
 * Wie `systemPrefersDark`, aber die Komponente zeichnet sich neu, sobald
 * das System umschaltet — etwa wenn das iPad abends von selbst dunkel
 * wird. Das CSS folgt dem ohnehin; der bewegte Hintergrund bekommt seine
 * Farben aber aus React und stand bis zum nächsten Neuzeichnen im
 * falschen Modus, beim Wolkenhimmel ein Taghimmel unter heller Schrift.
 */
export function useSystemDark(): boolean {
  return useSyncExternalStore(subscribe, systemPrefersDark)
}
