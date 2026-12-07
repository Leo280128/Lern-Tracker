/** "1 h 45 min", "45 min", "–" */
export function formatMinutes(minutes: number, zero = '0 min'): string {
  const m = Math.round(minutes)
  if (m <= 0) return zero
  const h = Math.floor(m / 60)
  const rest = m % 60
  if (h === 0) return `${rest} min`
  if (rest === 0) return `${h} h`
  return `${h} h ${rest} min`
}

/** "1,8 h" — kompakt für Achsen und Kennzahlen. */
export function formatHours(minutes: number, digits = 1): string {
  return `${(minutes / 60).toLocaleString('de-DE', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })} h`
}

/** "1:45" — für Timer und enge Tabellen. */
export function formatClock(minutes: number): string {
  const m = Math.max(0, Math.round(minutes))
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`
}

/** "01:23:45" aus Sekunden, für den laufenden Timer. */
export function formatStopwatch(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds))
  const parts = [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60]
  return parts.map((p) => String(p).padStart(2, '0')).join(':')
}

/** Vorzeichenbehaftete Differenz, z. B. "+35 min" oder "−1 h 10 min". */
export function formatDelta(minutes: number): string {
  const m = Math.round(minutes)
  if (m === 0) return '±0'
  return `${m > 0 ? '+' : '−'}${formatMinutes(Math.abs(m))}`
}

/** Prozent ohne Nachkomma, auf sinnvolle Grenzen geklemmt. */
export function formatPercent(fraction: number): string {
  if (!Number.isFinite(fraction)) return '–'
  return `${Math.round(fraction * 100)} %`
}

/** Nimmt "90", "1:30", "1,5h", "90min" und liefert Minuten. */
export function parseDuration(input: string): number | null {
  const raw = input.trim().toLowerCase().replace(',', '.')
  if (!raw) return null

  const clock = /^(\d+):([0-5]?\d)$/.exec(raw)
  if (clock) return Number(clock[1]) * 60 + Number(clock[2])

  const combined = /^(\d+(?:\.\d+)?)\s*h(?:\s*(\d+(?:\.\d+)?)\s*(?:m|min)?)?$/.exec(raw)
  if (combined) {
    const hours = Number(combined[1])
    const mins = combined[2] ? Number(combined[2]) : 0
    return Math.round(hours * 60 + mins)
  }

  const minutesOnly = /^(\d+(?:\.\d+)?)\s*(?:m|min)?$/.exec(raw)
  if (minutesOnly) return Math.round(Number(minutesOnly[1]))

  return null
}
