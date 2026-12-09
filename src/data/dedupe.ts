import { SEED_SUBJECT_IDS } from './seed'
import type { LocalSession, LocalSubject } from './types'

/**
 * Was getan werden muss, um Fächer-Dubletten aufzulösen: die überzähligen
 * Fächer werden gelöscht, deren Einträge ziehen zum verbleibenden Fach um.
 */
export interface DedupePlan {
  subjects: LocalSubject[]
  sessions: LocalSession[]
}

const NOTHING: DedupePlan = { subjects: [], sessions: [] }

/** Vergleichsform eines Fachnamens: Groß-/Kleinschreibung und Leerzeichen egal. */
function key(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, ' ')
}

/**
 * Wer von zwei gleichnamigen Fächern bleibt. Die Entscheidung darf nur von
 * den Zeilen selbst abhängen, nicht vom Gerät — sonst behält das iPad ein
 * anderes Fach als der iMac, und beide löschen sich gegenseitig das ihre weg.
 */
function better(a: LocalSubject, b: LocalSubject): LocalSubject {
  const seedA = SEED_SUBJECT_IDS.has(a.id)
  const seedB = SEED_SUBJECT_IDS.has(b.id)
  if (seedA !== seedB) return seedA ? a : b
  if (a.created_at !== b.created_at) return a.created_at < b.created_at ? a : b
  return a.id < b.id ? a : b
}

/**
 * Sucht Fächer, die unter demselben Namen zweimal in der Liste stehen.
 *
 * Solche Paare konnten entstehen, solange die Erstbelegung zufällige IDs
 * vergab: ein Gerät legte „Mathe“ selbst an und holte sich kurz darauf das
 * „Mathe“ des anderen Geräts dazu. Seit die Startfächer feste IDs haben,
 * kommen keine neuen hinzu — die alten Paare liegen aber noch in der
 * Datenbank und müssen zusammengeführt werden.
 *
 * Archivierte und gelöschte Fächer bleiben unberührt: wer eine Dublette
 * selbst archiviert hat, hat die Entscheidung schon getroffen.
 */
export function planDedupe(
  subjects: LocalSubject[],
  sessions: LocalSession[],
  stamp: string,
): DedupePlan {
  const groups = new Map<string, LocalSubject[]>()
  for (const subject of subjects) {
    if (subject.deleted_at || subject.archived) continue
    const name = key(subject.name)
    if (!name) continue
    const list = groups.get(name)
    if (list) list.push(subject)
    else groups.set(name, [subject])
  }

  /** Verliererfach-ID → ID des Fachs, das bleibt. */
  const moveTo = new Map<string, string>()
  const closed: LocalSubject[] = []

  for (const list of groups.values()) {
    if (list.length < 2) continue
    const winner = list.reduce(better)
    for (const row of list) {
      if (row.id === winner.id) continue
      moveTo.set(row.id, winner.id)
      closed.push({ ...row, deleted_at: stamp, updated_at: stamp, dirty: 1 })
    }
  }

  if (closed.length === 0) return NOTHING

  const moved: LocalSession[] = []
  for (const row of sessions) {
    if (row.deleted_at) continue
    const target = moveTo.get(row.subject_id)
    if (!target) continue
    moved.push({ ...row, subject_id: target, updated_at: stamp, dirty: 1 })
  }

  return { subjects: closed, sessions: moved }
}
