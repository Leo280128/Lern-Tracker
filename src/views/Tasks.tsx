import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent } from 'react'
import { useStore } from '../data/store'
import { Icon } from '../components/Icon'
import { Sheet } from '../components/Sheet'
import { TaskSheet } from '../components/TaskSheet'
import { addDays, todayKey } from '../lib/date'
import { seriesColor } from '../lib/palette'
import { BOARD_COLUMNS, columnTasks, dueLabel, PRIORITY_LABEL } from '../lib/tasks'
import type { Task, TaskStatus } from '../data/types'

type Filter = 'all' | 'high' | 'week'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'Alle' },
  { id: 'high', label: 'Wichtig' },
  { id: 'week', label: 'Diese Woche' },
]

/** "3.12." aus einem Zeitstempel. */
function formatDoneDay(stamp: string): string {
  const date = new Date(stamp)
  return `${date.getDate()}.${date.getMonth() + 1}.`
}

/** Wie weit der Zeiger wandern muss, bevor aus einem Klick ein Ziehen wird. */
const DRAG_THRESHOLD = 6

interface DragState {
  id: string
  pointerId: number
  /** Startpunkt des Zeigers — davon hängt ab, ob schon gezogen wird. */
  startX: number
  startY: number
  /** Abstand des Zeigers zur linken oberen Ecke der Karte. */
  grabX: number
  grabY: number
  width: number
  active: boolean
}

interface Ghost {
  x: number
  y: number
  width: number
}

/** Wo die gezogene Karte gerade landen würde. */
interface Slot {
  status: TaskStatus
  before: string | null
}

export function Tasks() {
  const store = useStore()
  const today = todayKey()
  const [filter, setFilter] = useState<Filter>('all')
  const [sheet, setSheet] = useState<{ task?: Task; status?: TaskStatus } | null>(null)
  const [menu, setMenu] = useState<string | null>(null)
  const [archive, setArchive] = useState(false)

  const [dragId, setDragId] = useState<string | null>(null)
  const [ghost, setGhost] = useState<Ghost | null>(null)
  const [slot, setSlot] = useState<Slot | null>(null)
  const drag = useRef<DragState | null>(null)
  // Nach einem Zug folgt noch ein Klick — der soll nicht das Blatt der
  // Karte aufmachen, die man gerade abgelegt hat.
  const wasDrag = useRef(false)
  const board = useRef<HTMLDivElement | null>(null)
  // Der Zeiger liest den Stand während des Ziehens; über den State käme er
  // an den Stand vom Beginn der Geste.
  const live = useRef({ tasks: store.tasks, slot: null as Slot | null })
  live.current.tasks = store.tasks
  live.current.slot = slot

  const weekEnd = addDays(today, 7)
  const shown = useMemo(() => {
    // Erledigtes steht nicht im Brett, sondern im Archiv.
    const active = store.tasks.filter((t) => t.status !== 'done')
    if (filter === 'high') return active.filter((t) => t.priority === 'high')
    if (filter === 'week') return active.filter((t) => t.due !== null && t.due <= weekEnd)
    return active
  }, [store.tasks, filter, weekEnd])

  const finished = useMemo(
    () =>
      store.tasks
        .filter((t) => t.status === 'done')
        .sort((a, b) => (b.done_at ?? '').localeCompare(a.done_at ?? '')),
    [store.tasks],
  )

  /**
   * Die Spalten, wie sie gerade zu sehen sind — beim Ziehen mit der Karte
   * schon an ihrem künftigen Platz. Geschrieben wird erst beim Loslassen:
   * eine Datenbankzeile je Mauszentimeter wäre Unsinn.
   */
  const columns = useMemo(() => {
    return BOARD_COLUMNS.map((column) => {
      let list = columnTasks(shown, column.id)
      if (dragId && slot) {
        const moved = shown.find((t) => t.id === dragId)
        list = list.filter((t) => t.id !== dragId)
        if (moved && slot.status === column.id) {
          const at = slot.before === null ? -1 : list.findIndex((t) => t.id === slot.before)
          list = at < 0 ? [...list, moved] : [...list.slice(0, at), moved, ...list.slice(at)]
        }
      }
      return { ...column, list }
    })
  }, [shown, dragId, slot])

  useEffect(() => {
    if (!menu) return
    const away = () => setMenu(null)
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenu(null)
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', key)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', key)
    }
  }, [menu])

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const state = drag.current
      if (!state || event.pointerId !== state.pointerId) return
      if (!state.active) {
        const far = Math.hypot(event.clientX - state.startX, event.clientY - state.startY)
        if (far < DRAG_THRESHOLD) return
        state.active = true
        setDragId(state.id)
        setMenu(null)
      }
      event.preventDefault()
      setGhost({
        x: event.clientX - state.grabX,
        y: event.clientY - state.grabY,
        width: state.width,
      })

      const under = document.elementFromPoint(event.clientX, event.clientY) as HTMLElement | null
      const column = under?.closest<HTMLElement>('[data-column]')
      if (!column) return
      const status = column.dataset.column as TaskStatus
      let before: string | null = null
      for (const card of column.querySelectorAll<HTMLElement>('[data-task]')) {
        if (card.dataset.task === state.id) continue
        const box = card.getBoundingClientRect()
        if (event.clientY < box.top + box.height / 2) {
          before = card.dataset.task ?? null
          break
        }
      }
      const next = live.current.slot
      if (!next || next.status !== status || next.before !== before) setSlot({ status, before })
    }

    const onUp = (event: PointerEvent) => {
      const state = drag.current
      if (!state || event.pointerId !== state.pointerId) return
      drag.current = null
      const target = live.current.slot
      setDragId(null)
      setGhost(null)
      setSlot(null)
      if (!state.active) return
      wasDrag.current = true
      if (!target) return
      void store.moveTask(state.id, target.status, target.before)
    }

    window.addEventListener('pointermove', onMove, { passive: false })
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [store])

  /**
   * Gezogen wird nur mit der Maus. Am Finger ist dieselbe Geste das
   * Scrollen der Seite — wer das abfängt, nimmt dem iPad das Blättern.
   * Dort verschiebt das Menü auf der Karte.
   */
  const startDrag = (event: ReactPointerEvent<HTMLElement>, task: Task) => {
    wasDrag.current = false
    if (event.pointerType === 'touch' || event.button !== 0) return
    // Die Karte selbst *ist* ein Knopf — nur das Menü darauf ist vom
    // Ziehen ausgenommen.
    if ((event.target as HTMLElement).closest('.taskcard__menu, .taskcard__moves')) return
    const box = event.currentTarget.getBoundingClientRect()
    drag.current = {
      id: task.id,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      grabX: event.clientX - box.left,
      grabY: event.clientY - box.top,
      width: box.width,
      active: false,
    }
  }

  const dragged = dragId ? store.tasks.find((t) => t.id === dragId) : undefined
  const open = store.tasks.filter((t) => t.status !== 'done').length
  const late = store.tasks.filter((t) => t.status !== 'done' && t.due !== null && t.due < today)

  return (
    <>
      <div className="page-head">
        <div>
          <h1>To do</h1>
          <p className="page-head__sub">
            {open === 0
              ? 'Nichts offen. Genieß den Abend.'
              : `${open} offen${late.length > 0 ? `, davon ${late.length} überfällig` : ''}`}
          </p>
        </div>
        <button
          type="button"
          className="btn btn--primary"
          onClick={() => setSheet({ status: 'open' })}
        >
          <Icon name="plus" size={17} />
          Aufgabe
        </button>
      </div>

      <div className="boardbar">
        <div className="segmented" role="group" aria-label="Aufgaben filtern">
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              className="segmented__btn"
              aria-pressed={item.id === filter}
              onClick={() => setFilter(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="spacer" />
        <button
          type="button"
          className="btn btn--sm"
          aria-haspopup="dialog"
          onClick={() => setArchive(true)}
        >
          <Icon name="check" size={15} />
          Archiv
          <span className="num stat__hint">{finished.length}</span>
        </button>
      </div>

      <div className="board" ref={board}>
        {columns.map((column) => (
          <section
            className={`board__col${slot?.status === column.id ? ' board__col--over' : ''}`}
            key={column.id}
            data-column={column.id}
            aria-label={`${column.label}, ${column.list.length} Aufgaben`}
          >
            <div className="board__head">
              <span className={`board__dot board__dot--${column.id}`} aria-hidden="true" />
              <h2 className="board__title">{column.label}</h2>
              <span className="board__count num">{column.list.length}</span>
              <button
                type="button"
                className="btn btn--ghost btn--sm btn--icon"
                aria-label={`Aufgabe in ${column.label}`}
                onClick={() => setSheet({ status: column.id })}
              >
                <Icon name="plus" size={16} />
              </button>
            </div>

            <div className="board__list">
              {column.list.map((task) => (
                <TaskCard
                  key={task.id}
                  task={task}
                  today={today}
                  subject={task.subject_id ? store.subjectById.get(task.subject_id) : undefined}
                  dragging={task.id === dragId}
                  menuOpen={menu === task.id}
                  onMenu={(wanted) => setMenu(wanted ? task.id : null)}
                  onMove={(status) => {
                    setMenu(null)
                    void store.moveTask(task.id, status, null)
                  }}
                  onOpen={() => {
                    if (wasDrag.current) return
                    setSheet({ task })
                  }}
                  onPointerDown={(event) => startDrag(event, task)}
                />
              ))}
              {column.list.length === 0 && filter !== 'all' ? (
                <p className="board__empty">Nichts, was zum Filter passt.</p>
              ) : null}
            </div>
          </section>
        ))}
      </div>

      {/* Die Karte am Zeiger. Sie liegt über allem und nimmt keine Klicks an. */}
      {dragged && ghost ? (
        <div
          className="board__ghost"
          aria-hidden="true"
          style={{ transform: `translate(${ghost.x}px, ${ghost.y}px)`, width: ghost.width }}
        >
          <TaskFace
            task={dragged}
            today={today}
            subject={dragged.subject_id ? store.subjectById.get(dragged.subject_id) : undefined}
          />
        </div>
      ) : null}

      {archive ? (
        <Sheet title="Archiv" onClose={() => setArchive(false)}>
          {finished.length === 0 ? (
            <p className="empty" style={{ margin: 0 }}>
              Noch nichts erledigt.
            </p>
          ) : (
            <ul className="archive">
              {finished.map((task) => {
                const subject = task.subject_id ? store.subjectById.get(task.subject_id) : undefined
                return (
                  <li key={task.id} className="archive__item">
                    <button
                      type="button"
                      className="archive__body"
                      onClick={() => {
                        setArchive(false)
                        setSheet({ task })
                      }}
                    >
                      <span className="archive__title">{task.title}</span>
                      <span className="stat__hint">
                        {subject ? `${subject.name} · ` : ''}
                        {task.done_at ? `erledigt am ${formatDoneDay(task.done_at)}` : 'erledigt'}
                      </span>
                    </button>
                    <button
                      type="button"
                      className="btn btn--ghost btn--sm"
                      onClick={() => void store.moveTask(task.id, 'open', null)}
                    >
                      Wieder öffnen
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </Sheet>
      ) : null}

      {sheet ? (
        <TaskSheet task={sheet.task} initialStatus={sheet.status} onClose={() => setSheet(null)} />
      ) : null}
    </>
  )
}

interface FaceProps {
  task: Task
  today: string
  subject?: { name: string; color_slot: number }
}

/** Der Inhalt einer Karte — einmal in der Spalte, einmal am Zeiger. */
function TaskFace({ task, today, subject }: FaceProps) {
  const due = dueLabel(task.due, today, task.status === 'done')
  return (
    <>
      <div className="taskcard__top">
        {subject ? (
          <span className="taskcard__subject">
            <span
              className="swatch"
              aria-hidden="true"
              style={{ background: seriesColor(subject.color_slot) }}
            />
            {subject.name}
          </span>
        ) : (
          <span className="taskcard__subject taskcard__subject--none">Ohne Fach</span>
        )}
        {task.priority !== 'normal' ? (
          <span className={`taskcard__pri taskcard__pri--${task.priority}`}>
            <Icon name="flag" size={13} />
            {PRIORITY_LABEL[task.priority]}
          </span>
        ) : null}
      </div>
      <p className={`taskcard__title${task.status === 'done' ? ' taskcard__title--done' : ''}`}>
        {task.title}
      </p>
      <div className="taskcard__foot">
        {due ? (
          <span className={`taskcard__due taskcard__due--${due.tone}`}>
            <Icon name="clock" size={13} />
            {due.text}
          </span>
        ) : null}
        {task.note ? (
          <span className="taskcard__note" title={task.note}>
            <Icon name="write" size={13} />
          </span>
        ) : null}
      </div>
    </>
  )
}

interface CardProps extends FaceProps {
  dragging: boolean
  menuOpen: boolean
  onMenu: (open: boolean) => void
  onMove: (status: TaskStatus) => void
  onOpen: () => void
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void
}

function TaskCard({
  task,
  today,
  subject,
  dragging,
  menuOpen,
  onMenu,
  onMove,
  onOpen,
  onPointerDown,
}: CardProps) {
  return (
    <article
      className={`taskcard${dragging ? ' taskcard--placeholder' : ''}`}
      data-task={task.id}
      onPointerDown={onPointerDown}
    >
      <button type="button" className="taskcard__body" onClick={onOpen}>
        <TaskFace task={task} today={today} subject={subject} />
      </button>

      <button
        type="button"
        className="taskcard__menu"
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        aria-label={`„${task.title}“ verschieben`}
        onPointerDown={(event) => event.stopPropagation()}
        onClick={(event) => {
          event.stopPropagation()
          onMenu(!menuOpen)
        }}
      >
        <Icon name="dots" size={16} />
      </button>

      {menuOpen ? (
        <div className="taskcard__moves" role="menu" onPointerDown={(e) => e.stopPropagation()}>
          <p className="taskcard__moves-head">Verschieben nach</p>
          {[...BOARD_COLUMNS, { id: 'done' as const, label: 'Erledigt (ins Archiv)' }]
            .filter((column) => column.id !== task.status)
            .map((column) => (
              <button
                key={column.id}
                type="button"
                role="menuitem"
                className="taskcard__move"
                onClick={() => onMove(column.id)}
              >
                <span className={`board__dot board__dot--${column.id}`} aria-hidden="true" />
                {column.label}
              </button>
            ))}
        </div>
      ) : null}
    </article>
  )
}
