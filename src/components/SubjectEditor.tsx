import { useState } from 'react'
import { useStore } from '../data/store'
import { formatMinutes, parseDuration } from '../lib/format'
import { SERIES_SLOTS, seriesColor } from '../lib/palette'
import type { Subject } from '../data/types'

function SlotPicker({ value, onChange }: { value: number; onChange: (slot: number) => void }) {
  return (
    <div className="row row--wrap" role="group" aria-label="Farbe">
      {SERIES_SLOTS.map((slot) => (
        <button
          key={slot.slot}
          type="button"
          aria-label={slot.label}
          aria-pressed={value === slot.slot}
          onClick={() => onChange(slot.slot)}
          style={{
            width: 32,
            height: 32,
            borderRadius: 8,
            border: value === slot.slot ? '2px solid var(--ink)' : '1px solid var(--border)',
            background: seriesColor(slot.slot),
            cursor: 'pointer',
          }}
        />
      ))}
    </div>
  )
}

function SubjectRow({ subject }: { subject: Subject }) {
  const store = useStore()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState(subject.name)
  const [goal, setGoal] = useState(String(subject.weekly_goal_minutes))
  const [slot, setSlot] = useState(subject.color_slot)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const parsedGoal = parseDuration(goal)

  const save = async () => {
    await store.updateSubject(subject.id, {
      name: name.trim() || subject.name,
      weekly_goal_minutes: parsedGoal ?? subject.weekly_goal_minutes,
      color_slot: slot,
    })
    setOpen(false)
  }

  return (
    <li style={{ borderBottom: '1px solid var(--grid)', padding: '10px 0' }}>
      <div className="row row--wrap">
        <span
          className="swatch"
          aria-hidden="true"
          style={{ background: seriesColor(subject.color_slot), height: 20, width: 4, borderRadius: 2 }}
        />
        <span style={{ fontWeight: 650 }}>{subject.name}</span>
        {subject.archived ? <span className="badge">archiviert</span> : null}
        <span className="spacer" />
        <span className="num stat__hint">{formatMinutes(subject.weekly_goal_minutes)} / Woche</span>
        <button
          type="button"
          className="btn btn--ghost btn--sm"
          aria-expanded={open}
          onClick={() => setOpen((on) => !on)}
        >
          {open ? 'Fertig' : 'Bearbeiten'}
        </button>
      </div>

      {open ? (
        <div className="stack" style={{ marginTop: 12, paddingLeft: 12 }}>
          <div className="field">
            <label className="field__label" htmlFor={`name-${subject.id}`}>
              Name
            </label>
            <input
              id={`name-${subject.id}`}
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </div>

          <div className="field">
            <label className="field__label" htmlFor={`goal-${subject.id}`}>
              Wochenziel
            </label>
            <input
              id={`goal-${subject.id}`}
              className="input"
              inputMode="decimal"
              value={goal}
              onChange={(event) => setGoal(event.target.value)}
            />
            <span className="stat__hint">
              {parsedGoal != null ? `${formatMinutes(parsedGoal)} pro Woche` : 'Minuten oder z. B. 3,5h'}
            </span>
          </div>

          <div className="field">
            <span className="field__label">Farbe</span>
            <SlotPicker value={slot} onChange={setSlot} />
          </div>

          <div className="row row--wrap">
            <button type="button" className="btn btn--sm btn--primary" onClick={() => void save()}>
              Speichern
            </button>
            <button
              type="button"
              className="btn btn--sm"
              onClick={() => void store.updateSubject(subject.id, { archived: !subject.archived })}
            >
              {subject.archived ? 'Wieder aktivieren' : 'Archivieren'}
            </button>
            <span className="spacer" />
            {confirmDelete ? (
              <>
                <span className="stat__hint">Einträge bleiben erhalten.</span>
                <button type="button" className="btn btn--sm" onClick={() => setConfirmDelete(false)}>
                  Nein
                </button>
                <button
                  type="button"
                  className="btn btn--sm btn--danger"
                  onClick={() => void store.deleteSubject(subject.id)}
                >
                  Ja, löschen
                </button>
              </>
            ) : (
              <button
                type="button"
                className="btn btn--ghost btn--sm btn--danger"
                onClick={() => setConfirmDelete(true)}
              >
                Löschen
              </button>
            )}
          </div>
          <p className="stat__hint">
            Archivieren ist der sanfte Weg: das Fach verschwindet aus der Eingabe, bleibt aber in
            allen Statistiken erhalten.
          </p>
        </div>
      ) : null}
    </li>
  )
}

export function SubjectEditor() {
  const store = useStore()
  const [newName, setNewName] = useState('')

  const add = async () => {
    if (!newName.trim()) return
    await store.addSubject({ name: newName })
    setNewName('')
  }

  return (
    <>
      <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {store.allSubjects.map((subject) => (
          <SubjectRow key={subject.id} subject={subject} />
        ))}
      </ul>

      <div className="row row--wrap" style={{ marginTop: 14 }}>
        <input
          className="input"
          style={{ flex: 1, minWidth: 160 }}
          placeholder="Neues Fach"
          value={newName}
          aria-label="Name des neuen Fachs"
          onChange={(event) => setNewName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') void add()
          }}
        />
        <button type="button" className="btn btn--primary" onClick={() => void add()} disabled={!newName.trim()}>
          Hinzufügen
        </button>
      </div>
    </>
  )
}
