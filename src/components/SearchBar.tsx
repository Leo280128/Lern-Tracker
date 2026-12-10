import { useEffect, useMemo, useRef, useState } from 'react'
import { useStore } from '../data/store'
import { Icon } from './Icon'
import { dateHaystack, formatDateLong } from '../lib/date'
import { formatMinutes } from '../lib/format'
import { seriesColor } from '../lib/palette'
import type { Session } from '../data/types'

interface Props {
  /** Ein Treffer wurde gewählt — die Hülle öffnet ihn zum Bearbeiten. */
  onPick: (session: Session) => void
}

const LIMIT = 8

/** Sucht in Fach, Thema, Notiz und Datum. Die Liste ist bewusst kurz: sie
 *  soll zum richtigen Eintrag führen, nicht die Statistik ersetzen. */
export function SearchBar({ onPick }: Props) {
  const store = useStore()
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)

  const hits = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (needle.length < 2) return []
    const found: Session[] = []
    for (const session of store.sessions) {
      const subject = store.subjectById.get(session.subject_id)?.name ?? ''
      const hay =
        `${subject} ${session.topic} ${session.note} ${dateHaystack(session.date)}`.toLowerCase()
      if (hay.includes(needle)) found.push(session)
      if (found.length >= LIMIT) break
    }
    return found
  }, [query, store.sessions, store.subjectById])

  // Klick daneben schließt die Liste; sonst bliebe sie über der Seite hängen.
  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent) => {
      if (!box.current?.contains(event.target as Node)) setOpen(false)
    }
    window.addEventListener('pointerdown', away)
    return () => window.removeEventListener('pointerdown', away)
  }, [open])

  const show = open && query.trim().length >= 2

  return (
    <div className="search" ref={box}>
      <span className="search__icon" aria-hidden="true">
        <Icon name="search" size={17} />
      </span>
      <input
        className="search__input"
        type="search"
        value={query}
        placeholder="Suchen — Fach, Thema, Notiz, Datum"
        aria-label="Einträge durchsuchen"
        onChange={(event) => {
          setQuery(event.target.value)
          setOpen(true)
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setOpen(false)
        }}
      />

      {show ? (
        <div className="search__results" role="listbox">
          {hits.length === 0 ? (
            <p className="search__empty">Nichts gefunden.</p>
          ) : (
            hits.map((session) => {
              const subject = store.subjectById.get(session.subject_id)
              return (
                <button
                  key={session.id}
                  type="button"
                  className="search__hit"
                  onClick={() => {
                    setOpen(false)
                    setQuery('')
                    onPick(session)
                  }}
                >
                  <span
                    className="swatch"
                    aria-hidden="true"
                    style={{ background: seriesColor(subject?.color_slot ?? 0) }}
                  />
                  <span className="search__hit-text">
                    <span className="search__hit-title">
                      {session.topic.trim() || subject?.name || 'Eintrag'}
                    </span>
                    <span className="search__hit-sub">
                      {subject?.name} · {formatDateLong(session.date)}
                    </span>
                  </span>
                  <span className="search__hit-min num">{formatMinutes(session.minutes)}</span>
                </button>
              )
            })
          )}
        </div>
      ) : null}
    </div>
  )
}
