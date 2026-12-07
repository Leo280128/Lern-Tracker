/** Schrittweiten, die als Lernzeit-Achse natürlich aussehen. */
const STEPS = [15, 30, 60, 90, 120, 180, 240, 300, 360, 480, 600, 720, 960, 1200, 1440]

export interface Axis {
  max: number
  ticks: number[]
}

/** Achse mit runden Minutenwerten, die `value` sicher einschließt. */
export function minuteAxis(value: number, targetTicks = 4): Axis {
  const safe = Math.max(value, 1)
  const step = STEPS.find((s) => s * targetTicks >= safe) ?? Math.ceil(safe / targetTicks / 60) * 60
  const max = step * targetTicks
  const ticks: number[] = []
  for (let t = 0; t <= max; t += step) ticks.push(t)
  return { max, ticks }
}

/** Beschriftung einer Achsenmarke: Minuten unter zwei Stunden, sonst Stunden. */
export function tickLabel(minutes: number, max: number): string {
  if (minutes === 0) return '0'
  if (max < 120) return String(minutes)
  const hours = minutes / 60
  return Number.isInteger(hours) ? `${hours} h` : `${hours.toLocaleString('de-DE', { maximumFractionDigits: 1 })} h`
}

/** Rechteck mit abgerundeter Datenkante und eckigem Fuß auf der Grundlinie. */
export function barPath(x: number, y: number, w: number, h: number, r = 4): string {
  if (h <= 0) return ''
  const radius = Math.min(r, w / 2, h)
  return [
    `M ${x} ${y + h}`,
    `V ${y + radius}`,
    `A ${radius} ${radius} 0 0 1 ${x + radius} ${y}`,
    `H ${x + w - radius}`,
    `A ${radius} ${radius} 0 0 1 ${x + w} ${y + radius}`,
    `V ${y + h}`,
    'Z',
  ].join(' ')
}
