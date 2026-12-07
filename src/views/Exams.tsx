import { useMemo, useState } from 'react'
import { useStore } from '../data/store'
import { ExamSheet } from '../components/ExamSheet'
import { formatDateLong, todayKey } from '../lib/date'
import { formatMinutes, formatPercent } from '../lib/format'
import { seriesColor } from '../lib/palette'
import { examProgress, type ExamProgress } from '../lib/stats'
import type { Exam } from '../data/types'

function countdown(daysLeft: number): string {
  if (daysLeft === 0) return 'heute'
  if (daysLeft === 1) return 'morgen'
  if (daysLeft < 0) return `vor ${Math.abs(daysLeft)} Tagen`
  return `in ${daysLeft} Tagen`
}

function urgencyColor(daysLeft: number): string {
  if (daysLeft <= 3) return 'var(--critical)'
  if (daysLeft <= 7) return 'var(--warning)'
  return 'var(--ink-2)'
}

function ExamCard({ item, onEdit }: { item: ExamProgress; onEdit: () => void }) {
  const color = item.subject ? seriesColor(item.subject.color_slot) : 'var(--ink-muted)'
  const share =
    item.exam.target_minutes && item.exam.target_minutes > 0
      ? item.investedMinutes / item.exam.target_minutes
      : null

  return (
    <div className="card">
      <div className="card__head">
        <span className="row" style={{ gap: 7 }}>
          <span
            className="swatch"
            aria-hidden="true"
            style={{ background: color, height: 20, width: 4, borderRadius: 2 }}
          />
          <span className="card__title" style={{ textTransform: 'none', letterSpacing: 0, fontSize: '0.9rem', color: 'var(--ink)' }}>
            {item.exam.title}
          </span>
        </span>
        <span
          className="badge num"
          style={{ color: item.isPast ? 'var(--ink-muted)' : urgencyColor(item.daysLeft) }}
        >
          {countdown(item.daysLeft)}
        </span>
      </div>

      <p className="stat__hint" style={{ marginBottom: 12 }}>
        {item.subject?.name ?? 'Fach gelöscht'} · {formatDateLong(item.exam.date)}
      </p>

      {share != null ? (
        <>
          <div className="meter" style={{ marginBottom: 6 }}>
            <div
              className="meter__fill"
              style={{ width: `${Math.min(100, share * 100)}%`, background: color }}
            />
          </div>
          <p className="stat__hint">
            {formatMinutes(item.investedMinutes)} von {formatMinutes(item.exam.target_minutes ?? 0)} ·{' '}
            {formatPercent(share)}
            {!item.isPast && item.perDayMinutes != null && item.remainingMinutes
              ? ` · noch ${formatMinutes(item.perDayMinutes)} pro Tag nötig`
              : ''}
          </p>
        </>
      ) : (
        <p className="stat__hint">
          {formatMinutes(item.investedMinutes)} investiert
          {!item.isPast && item.daysLeft > 0
            ? ` · ${formatMinutes(Math.round(item.investedMinutes / Math.max(1, item.daysLeft)))} Schnitt pro Resttag bisher`
            : ''}
        </p>
      )}

      <div className="row" style={{ marginTop: 12 }}>
        <span className="spacer" />
        <button type="button" className="btn btn--ghost btn--sm" onClick={onEdit}>
          Bearbeiten
        </button>
      </div>
    </div>
  )
}

export function Exams() {
  const store = useStore()
  const today = todayKey()
  const [sheet, setSheet] = useState<{ exam?: Exam } | null>(null)
  const [showPast, setShowPast] = useState(false)

  const { upcoming, past } = useMemo(() => {
    const all = store.exams.map((exam) =>
      examProgress(exam, store.sessions, store.subjectById, today),
    )
    return {
      upcoming: all.filter((p) => !p.isPast).sort((a, b) => a.daysLeft - b.daysLeft),
      past: all.filter((p) => p.isPast).sort((a, b) => b.exam.date.localeCompare(a.exam.date)),
    }
  }, [store.exams, store.sessions, store.subjectById, today])

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Prüfungen</h1>
          <p className="page-head__sub">Countdown und investierte Zeit</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setSheet({})}>
          + Prüfung
        </button>
      </div>

      {upcoming.length === 0 ? (
        <div className="card">
          <p className="empty">
            Keine Prüfung eingetragen. Lege eine an, um Countdown und nötige Lernzeit pro Tag zu sehen.
          </p>
        </div>
      ) : (
        upcoming.map((item) => (
          <ExamCard key={item.exam.id} item={item} onEdit={() => setSheet({ exam: item.exam })} />
        ))
      )}

      {past.length > 0 ? (
        <div style={{ marginTop: 14 }}>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            aria-expanded={showPast}
            onClick={() => setShowPast((on) => !on)}
          >
            {showPast ? 'Vergangene ausblenden' : `Vergangene Prüfungen (${past.length})`}
          </button>
          {showPast
            ? past.map((item) => (
                <ExamCard key={item.exam.id} item={item} onEdit={() => setSheet({ exam: item.exam })} />
              ))
            : null}
        </div>
      ) : null}

      {sheet ? <ExamSheet exam={sheet.exam} onClose={() => setSheet(null)} /> : null}
    </>
  )
}
