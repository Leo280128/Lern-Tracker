import { SEED_SUBJECT_IDS } from './seed'
import type { LocalSession, LocalSubject } from './types'

/**
 * Was getan werden muss, um die Fächerliste in Ordnung zu bringen:
 * überzählige Fächer werden gelöscht, verwaiste Einträge ziehen um.
 */
export interface RepairPlan {
  subjects: LocalSubject[]
  sessions: LocalSession[]
}

const NOTHING: RepairPlan = { subjects: [], sessions: [] }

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

function groupByName(subjects: LocalSubject[]): Map<string, LocalSubject[]> {
  const groups = new Map<string, LocalSubject[]>()
  for (const subject of subjects) {
    const name = key(subject.name)
    if (!name) continue
    const list = groups.get(name)
    if (list) list.push(subject)
    else groups.set(name, [subject])
  }
  return groups
}

/**
 * Bringt Fächer und Einträge wieder zusammen. Zwei Dinge werden behoben:
 *
 * **Gleichnamige Fächer.** Solche Paare konnten entstehen, solange die
 * Erstbelegung zufällige IDs vergab: ein Gerät legte „Mathe“ selbst an und
 * holte sich kurz darauf das „Mathe“ des anderen dazu. Eines bleibt, die
 * Einträge der anderen ziehen um, die Reste werden gelöscht.
 *
 * **Verwaiste Einträge.** Ein Eintrag, dessen Fach gelöscht ist, taucht in
 * keiner Fachauswertung mehr auf — er zählt nur noch in der Tagessumme mit.
 * Genau das passiert einem Eintrag, der noch unterwegs war, während das
 * andere Gerät seine Dublette auflöste. Gibt es ein gleichnamiges Fach, das
 * noch lebt, zieht der Eintrag dorthin.
 *
 * Archivierte Fächer werden nicht angetastet: wer eine Dublette selbst
 * archiviert hat, hat die Entscheidung schon getroffen. Als Ziel für einen
 * verwaisten Eintrag kommen sie trotzdem in Frage, wenn es kein anderes gibt.
 */
export function planRepair(
  subjects: LocalSubject[],
  sessions: LocalSession[],
  stamp: string,
): RepairPlan {
  /** Fach-ID, die wegfällt → ID des Fachs, das sie ersetzt. */
  const moveTo = new Map<string, string>()
  const closed: LocalSubject[] = []

  // 1. Dubletten auflösen.
  for (const list of groupByName(
    subjects.filter((s) => !s.deleted_at && !s.archived),
  ).values()) {
    if (list.length < 2) continue
    const winner = list.reduce(better)
    for (const row of list) {
      if (row.id === winner.id) continue
      moveTo.set(row.id, winner.id)
      closed.push({ ...row, deleted_at: stamp, updated_at: stamp, dirty: 1 })
    }
  }

  // 2. Für jeden Namen das Fach bestimmen, das Einträge aufnehmen kann.
  const home = new Map<string, string>()
  for (const [name, list] of groupByName(subjects.filter((s) => !s.deleted_at))) {
    const open = list.filter((s) => !s.archived)
    home.set(name, (open.length > 0 ? open : list).reduce(better).id)
  }

  // 3. Einträge an einem gelöschten Fach dorthin umhängen.
  for (const subject of subjects) {
    if (!subject.deleted_at) continue
    const target = home.get(key(subject.name))
    if (target && target !== subject.id) moveTo.set(subject.id, target)
  }

  if (moveTo.size === 0) return NOTHING

  const moved: LocalSession[] = []
  for (const row of sessions) {
    if (row.deleted_at) continue
    const target = moveTo.get(row.subject_id)
    if (!target) continue
    moved.push({ ...row, subject_id: target, updated_at: stamp, dirty: 1 })
  }

  if (closed.length === 0 && moved.length === 0) return NOTHING
  return { subjects: closed, sessions: moved }
}
