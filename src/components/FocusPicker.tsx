interface Props {
  value: number | null
  onChange: (value: number | null) => void
}

const LABELS = ['abgelenkt', 'zäh', 'okay', 'gut', 'im Flow']

/** Fokus 1–5. Ein zweiter Klick auf denselben Wert hebt die Bewertung auf. */
export function FocusPicker({ value, onChange }: Props) {
  return (
    <div className="row row--wrap" role="group" aria-label="Fokus bewerten">
      {[1, 2, 3, 4, 5].map((level) => {
        const active = value != null && level <= value
        return (
          <button
            key={level}
            type="button"
            className="btn btn--sm"
            aria-pressed={value === level}
            aria-label={`${level} von 5 – ${LABELS[level - 1]}`}
            onClick={() => onChange(value === level ? null : level)}
            style={{
              minWidth: 42,
              borderColor: active ? 'transparent' : undefined,
              background: active ? 'var(--accent-wash)' : undefined,
              color: active ? 'var(--ink)' : 'var(--ink-2)',
            }}
          >
            {active ? '●' : '○'}
          </button>
        )
      })}
      <span className="stat__hint">
        {value == null ? 'nicht bewertet' : LABELS[value - 1]}
      </span>
    </div>
  )
}
