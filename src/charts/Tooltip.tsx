import { useCallback, useState, type ReactNode } from 'react'

export interface TooltipState {
  x: number
  y: number
  title: string
  rows: { label: string; value: string; color?: string }[]
}

export function useTooltip() {
  const [tip, setTip] = useState<TooltipState | null>(null)
  const hide = useCallback(() => setTip(null), [])
  return { tip, show: setTip, hide }
}

/**
 * Werte führen, Namen folgen — der Leser kennt die Reihe und will die Zahl.
 * Reihen werden mit einem kurzen Strich in der Reihenfarbe gekennzeichnet.
 */
export function Tooltip({ state }: { state: TooltipState | null }) {
  if (!state) return null
  return (
    <div className="tooltip" style={{ left: state.x, top: state.y - 10 }} role="presentation">
      <div className="tooltip__title">{state.title}</div>
      {state.rows.map((row) => (
        <div className="tooltip__row" key={row.label}>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
            {row.color ? (
              <span
                aria-hidden="true"
                style={{ width: 10, height: 2, borderRadius: 2, background: row.color }}
              />
            ) : null}
            {row.label}
          </span>
          <strong className="num" style={{ color: 'var(--ink)' }}>
            {row.value}
          </strong>
        </div>
      ))}
    </div>
  )
}

export function ChartFrame({ children, innerRef }: { children: ReactNode; innerRef?: React.Ref<HTMLDivElement> }) {
  return (
    <div className="chart-wrap" ref={innerRef}>
      {children}
    </div>
  )
}
