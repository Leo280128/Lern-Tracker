import type { Timestamp } from './types'

/** UUID v4 — die ID entsteht auf dem Gerät, damit offline angelegte Zeilen syncen. */
export function newId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID()
  }
  // Fallback für ältere WebViews.
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0
    const v = c === 'x' ? r : (r & 0x3) | 0x8
    return v.toString(16)
  })
}

export function nowStamp(): Timestamp {
  return new Date().toISOString()
}
