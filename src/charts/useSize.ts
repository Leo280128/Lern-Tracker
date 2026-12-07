import { useEffect, useRef, useState } from 'react'

/**
 * Misst die tatsächliche Breite des Containers. Die Diagramme rechnen danach
 * in echten Pixeln — so bleibt Text immer gleich groß, statt mit einer
 * skalierten viewBox verzerrt zu werden.
 */
export function useSize<T extends HTMLElement>(fallback = 320) {
  const ref = useRef<T | null>(null)
  const [width, setWidth] = useState(fallback)

  useEffect(() => {
    const node = ref.current
    if (!node) return
    const update = () => setWidth(node.clientWidth || fallback)
    update()
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update)
      return () => window.removeEventListener('resize', update)
    }
    const observer = new ResizeObserver(update)
    observer.observe(node)
    return () => observer.disconnect()
  }, [fallback])

  return { ref, width }
}
