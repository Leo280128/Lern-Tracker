import { useEffect, useRef } from 'react'
import type { StoreApi } from '../store'
import { getGoogleConfig } from './config'
import { syncFromGoogle } from './sync'

/** So lange gilt ein Abgleich als frisch. Öffnet man die App öfter, wird nicht jedes Mal gefragt. */
const FRESH_MS = 10 * 60 * 1000

/**
 * Gleicht beim Öffnen der App mit Google ab — und noch einmal, wenn man nach
 * einer Weile zu ihr zurückkehrt.
 *
 * Das läuft still: kein Fenster, keine Fehlermeldung. Erst wird geholt, dann
 * geschoben, was in der App eingetragen wurde und noch auf Google wartet. Sind Konto und
 * Zustimmung noch gültig, stehen die Termine einfach da. Sonst bleibt alles,
 * wie es war, und der Knopf im Kalender ist der Weg.
 */
export function useGoogleAutoSync(store: StoreApi): void {
  // Der Store ist bei jedem Zeichnen ein neues Objekt; der Abgleich soll aber
  // mit dem Stand arbeiten, der gerade gilt, nicht mit dem vom Start.
  const latest = useRef(store)
  latest.current = store
  const running = useRef(false)

  useEffect(() => {
    if (!store.ready) return

    const attempt = async () => {
      const config = getGoogleConfig()
      if (!config.clientId || running.current || document.hidden) return
      const last = config.lastImport ? Date.parse(config.lastImport) : 0
      if (Date.now() - last < FRESH_MS) return
      running.current = true
      try {
        await syncFromGoogle(latest.current, { quiet: true })
        // Was beim letzten Mal nicht nach Google kam, weil das Token fehlte,
        // geht jetzt hinterher — gleiche Regel: ohne Token nur warten.
        await latest.current.pushToGoogle(false)
      } catch {
        // Ruhig bleiben: Wer es wissen will, drückt den Knopf im Kalender.
      } finally {
        running.current = false
      }
    }

    void attempt()
    const onVisible = () => {
      if (!document.hidden) void attempt()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [store.ready])
}
