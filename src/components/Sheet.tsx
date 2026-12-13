import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

interface Props {
  title: string
  onClose: () => void
  children: ReactNode
}

export function Sheet({ title, onClose, children }: Props) {
  const panel = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    // Gibt es kein Feld, das den Fokus haben will, bekommt ihn das Fenster
    // selbst — sonst bliebe er hinter dem Fenster auf der Seite stehen.
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]')
    ;(first ?? panel.current)?.focus()
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose])

  /*
   * Das Blatt hängt am Körper der Seite, nicht dort, wo es im Baum
   * steht.
   *
   * Es ist fest im Fenster verankert — aber ein Vorfahr mit
   * `backdrop-filter` wird selbst zum Bezugsrahmen dafür. Der Timer
   * öffnet das Blatt aus seiner Karte heraus, und die Karte ist
   * Milchglas: Das Blatt war damit so groß wie die Karte und wurde an
   * deren Kante abgeschnitten. Die Knöpfe zum Speichern lagen unter dem
   * Rand, unerreichbar.
   */
  return createPortal(
    <div
      className="sheet-backdrop"
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        ref={panel}
        tabIndex={-1}
      >
        <div className="sheet__head">
          <h2>{title}</h2>
          <button type="button" className="btn btn--ghost btn--sm" onClick={onClose}>
            Schließen
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  )
}
