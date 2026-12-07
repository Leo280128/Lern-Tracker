import type { ReactNode } from 'react'

interface Props {
  label: string
  value: string
  hint?: ReactNode
  delta?: { text: string; good: boolean } | null
}

export function StatTile({ label, value, hint, delta }: Props) {
  return (
    <div className="stat">
      <span className="stat__label">{label}</span>
      <span className="stat__value">{value}</span>
      {delta ? (
        <span className={`stat__hint ${delta.good ? 'delta--up' : 'delta--down'}`}>{delta.text}</span>
      ) : null}
      {hint ? <span className="stat__hint">{hint}</span> : null}
    </div>
  )
}
