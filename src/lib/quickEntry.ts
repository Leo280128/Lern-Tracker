/* ---------------------------------------------------------------------
   Eine Zeile Text wird zu einem Eintrag: „mathe 45 ableitungen ab 16:00“.

   Fach, Dauer, Beginn — alles andere ist das Thema. Geraten wird nicht:
   passt ein Kürzel zu zwei Fächern oder fehlt die Dauer, sagt das
   Ergebnis das, und die Seite zeigt es schon beim Tippen.
   ------------------------------------------------------------------ */

import { formatMinutes } from './format'

export interface QuickSubject {
  id: string
  name: string
}

export interface QuickEntry {
  subjectId: string | null
  /** Namen der Fächer, zu denen das Kürzel passt, wenn es mehrere sind. */
  ambiguous: string[]
  /** 1 bis 1440, sonst null. */
  minutes: number | null
  /** „HH:MM“ oder leer. */
  start: string
  topic: string
}

const CLOCK = '([01]?\\d|2[0-3]):([0-5]\\d)'

const pad = (value: string | number) => String(value).padStart(2, '0')
const lower = (value: string) => value.toLocaleLowerCase('de-DE')

/** Wo `name` als eigenes Wort in `text` steht (beide klein), sonst -1. */
function wordAt(text: string, name: string): number {
  return ` ${text} `.indexOf(` ${name} `)
}

/** Fächer, deren Name so anfängt. Ein einzelner Buchstabe reicht nicht. */
function byPrefix(word: string, subjects: QuickSubject[]): QuickSubject[] {
  if (word.length < 2) return []
  return subjects.filter((s) => lower(s.name).startsWith(lower(word)))
}

export function parseQuickEntry(input: string, subjects: QuickSubject[]): QuickEntry {
  let rest = input.trim().replace(/\s+/g, ' ')
  let subject: QuickSubject | null = null
  let ambiguous: string[] = []
  /** Stelle, an der das Fach stand: die Zahl gleich dahinter ist die Dauer. */
  let subjectAt = -1

  const cut = (at: number, length: number) => {
    const before = rest.slice(0, at).trim()
    subjectAt = before.length
    rest = `${before} ${rest.slice(at + length).trim()}`.trim()
  }
  const takeName = (atStartOnly: boolean) => {
    // Längste Namen zuerst: „Mathe Vertiefung“ geht vor „Mathe“.
    for (const candidate of [...subjects].sort((a, b) => b.name.length - a.name.length)) {
      const name = lower(candidate.name.trim().replace(/\s+/g, ' '))
      const at = name ? wordAt(lower(rest), name) : -1
      if (at < 0 || (atStartOnly && at > 0)) continue
      subject = candidate
      cut(at, name.length)
      return
    }
  }
  const takePrefix = () => {
    const word = rest.split(' ')[0] ?? ''
    const hits = byPrefix(word, subjects)
    if (hits.length === 1) {
      subject = hits[0]!
      cut(0, word.length)
    } else if (hits.length > 1) {
      ambiguous = hits.map((s) => s.name)
    }
  }

  // Das Fach steht meist vorn — dort zählt auch ein Kürzel.
  takeName(true)
  if (!subject) takePrefix()
  if (!subject && ambiguous.length === 0) takeName(false)

  let start = ''
  let minutes: number | null = null
  rest = ` ${rest} `

  // „16:00-16:45“ nennt Beginn und Dauer zugleich.
  rest = rest.replace(
    new RegExp(` ${CLOCK} ?(?:-|–|bis) ?${CLOCK}(?: uhr)?(?= )`, 'i'),
    (_, h: string, m: string, toH: string, toM: string) => {
      start = `${pad(h)}:${m}`
      const span = Number(toH) * 60 + Number(toM) - (Number(h) * 60 + Number(m))
      minutes = span > 0 ? span : span + 1440
      return ''
    },
  )
  if (!start) {
    // Eine nackte Stunde („ab 16“) nur am Ende: „ab 3 Aufgaben“ ist Thema.
    rest = rest.replace(
      new RegExp(
        ` (?:ab|um) (?:${CLOCK}(?: uhr)?|([01]?\\d|2[0-3]) uhr|([01]?\\d|2[0-3])(?= $))(?= )`,
        'i',
      ),
      (_, h?: string, m?: string, withUnit?: string, atEnd?: string) => {
        start = `${pad(h ?? withUnit ?? atEnd ?? 0)}:${m ?? '00'}`
        return ''
      },
    )
  }

  if (minutes === null) {
    const hours = / (\d+(?:[.,]\d+)?) ?(?:stunden|stunde|std|h)(?: ?([0-5]?\d)(?: ?(?:minuten|min|m))?)?(?= )/i
    const mins = / (\d+) ?(?:minuten|min|m)(?= )/i
    const clock = / (\d{1,2}):([0-5]\d)(?: uhr)?(?= )/i
    const take = (hit: RegExpExecArray) => {
      rest = rest.slice(0, hit.index) + rest.slice(hit.index + hit[0].length)
    }

    let match: RegExpExecArray | null
    if ((match = hours.exec(rest))) {
      minutes = Math.round(Number(match[1]!.replace(',', '.')) * 60) + Number(match[2] ?? 0)
      take(match)
    } else if ((match = mins.exec(rest))) {
      minutes = Number(match[1])
      take(match)
    }

    // „16:00“ ohne „ab“: neben einer Dauer mit Einheit oder ab sieben Uhr ist
    // es eine Uhrzeit — so lange lernt niemand am Stück. „1:30“ bleibt Dauer.
    const time = clock.exec(rest)
    if (time) {
      const hour = Number(time[1])
      if (!start && hour <= 23 && (minutes !== null || hour >= 7)) {
        start = `${pad(hour)}:${time[2]}`
        take(time)
      } else if (minutes === null && hour < 7) {
        minutes = hour * 60 + Number(time[2])
        take(time)
      }
    }

    if (minutes === null) {
      // Ohne Einheit: die Zahl hinter dem Fach, sonst die letzte.
      const bare = [...rest.matchAll(/ (\d+)(?= )/g)]
      const hit = bare.find((found) => found.index === subjectAt) ?? bare[bare.length - 1]
      if (hit) {
        minutes = Number(hit[1])
        take(hit)
      }
    }
  }

  rest = rest.trim().replace(/\s+/g, ' ')
  // „45 ma“: steht die Zahl vorn, rückt das Kürzel erst jetzt nach vorn.
  if (!subject && ambiguous.length === 0) takePrefix()

  const total = minutes as number | null
  return {
    subjectId: (subject as QuickSubject | null)?.id ?? null,
    ambiguous,
    minutes: total !== null && total >= 1 && total <= 1440 ? total : null,
    start,
    topic: rest,
  }
}

/**
 * Ein gespeicherter Eintrag als Zeile. Null, wenn die Zeile ihn nicht
 * unverfälscht zurückgäbe (Thema wie „ab 16:00“) — dann gehört er ins
 * Formular, sonst schriebe das Speichern etwas anderes zurück.
 */
export function entryLine(
  entry: { subjectId: string; minutes: number; start: string; topic: string },
  subjects: QuickSubject[],
): string | null {
  const subject = subjects.find((s) => s.id === entry.subjectId)
  if (!subject) return null
  const line = [
    subject.name,
    formatMinutes(entry.minutes),
    entry.topic,
    entry.start ? `ab ${entry.start}` : '',
  ]
    .filter(Boolean)
    .join(' ')
  const back = parseQuickEntry(line, subjects)
  const same =
    back.subjectId === entry.subjectId &&
    back.minutes === entry.minutes &&
    back.start === entry.start &&
    back.topic === entry.topic
  return same ? line : null
}
