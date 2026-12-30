import { describe, expect, it } from 'vitest'
import { entryLine, parseQuickEntry } from './quickEntry'

const SUBJECTS = [
  { id: 'm', name: 'Mathe' },
  { id: 'b', name: 'Bio' },
  { id: 'en', name: 'Englisch' },
  { id: 'er', name: 'Erdkunde' },
  { id: 'pw', name: 'Politik und Wirtschaft' },
]

const parse = (text: string) => parseQuickEntry(text, SUBJECTS)

describe('parseQuickEntry', () => {
  it('liest Fach, Dauer und Thema', () => {
    expect(parse('mathe 45 ableitungen')).toMatchObject({
      subjectId: 'm',
      minutes: 45,
      start: '',
      topic: 'ableitungen',
    })
  })

  it.each([
    ['90', 90],
    ['45min', 45],
    ['45 min', 45],
    ['1h', 60],
    ['1h30', 90],
    ['1 h 30 min', 90],
    ['1,5h', 90],
    ['1:30', 90],
    ['2 std', 120],
  ])('versteht die Dauer „%s“', (text, minutes) => {
    expect(parse(`bio ${text}`)).toMatchObject({ subjectId: 'b', minutes, topic: '' })
  })

  it('liest den Beginn und lässt ihn nicht ins Thema', () => {
    expect(parse('bio 30 zellen ab 16:05')).toMatchObject({ start: '16:05', topic: 'zellen' })
    expect(parse('bio 30 ab 9')).toMatchObject({ start: '09:00', minutes: 30 })
  })

  it('rechnet die Dauer aus von–bis', () => {
    expect(parse('bio 16:00-16:45')).toMatchObject({ start: '16:00', minutes: 45 })
    expect(parse('bio 23:30 bis 00:15')).toMatchObject({ start: '23:30', minutes: 45 })
  })

  it('nimmt Kürzel an, aber nur eindeutige', () => {
    expect(parse('ma 20').subjectId).toBe('m')
    expect(parse('20 ma').subjectId).toBe('m')
    expect(parse('e 20').subjectId).toBeNull()
    const both = parseQuickEntry('ma 20', [...SUBJECTS, { id: 'mu', name: 'Malen' }])
    expect(both.subjectId).toBeNull()
    expect(both.ambiguous).toEqual(['Mathe', 'Malen'])
  })

  it('kennt Fachnamen aus mehreren Wörtern', () => {
    expect(parse('Politik und Wirtschaft 25 Wahlen')).toMatchObject({
      subjectId: 'pw',
      minutes: 25,
      topic: 'Wahlen',
    })
    expect(parse('pol 25').subjectId).toBe('pw')
  })

  it('hält eine Zahl im Thema nicht für die Dauer', () => {
    expect(parse('mathe 45 seite 12')).toMatchObject({ minutes: 45, topic: 'seite 12' })
    expect(parse('mathe seite 12 45 min')).toMatchObject({ minutes: 45, topic: 'seite 12' })
  })

  it.each([
    ['mathe 45 16:00', 45, '16:00'],
    ['mathe 45 min 16:00', 45, '16:00'],
    ['mathe 16:00 45', 45, '16:00'],
    ['mathe 45 16:00 uhr', 45, '16:00'],
    ['mathe 45 min 6:30', 45, '06:30'],
    ['mathe 16:00', null, '16:00'],
    ['mathe 1:30', 90, ''],
  ])('hält eine Uhrzeit nicht für die Dauer: „%s“', (text, minutes, start) => {
    expect(parse(text)).toMatchObject({ subjectId: 'm', minutes, start, topic: '' })
  })

  it('rät nicht, wenn etwas fehlt', () => {
    expect(parse('mathe').minutes).toBeNull()
    expect(parse('45 lesen').subjectId).toBeNull()
    expect(parse('mathe 0').minutes).toBeNull()
    expect(parse('mathe 5000').minutes).toBeNull()
    expect(parse('').subjectId).toBeNull()
  })
})

describe('entryLine', () => {
  const entry = { subjectId: 'm', minutes: 90, start: '15:30', topic: 'S. 45 Nr. 3' }

  it('schreibt eine Zeile, die genau den Eintrag ergibt', () => {
    const line = entryLine(entry, SUBJECTS)
    expect(line).toBe('Mathe 1 h 30 min S. 45 Nr. 3 ab 15:30')
    expect(parse(line!)).toMatchObject(entry)
  })

  it('gibt auf, wenn die Zeile den Eintrag verfälschen würde', () => {
    expect(entryLine({ ...entry, start: '', topic: 'Test um 10:00' }, SUBJECTS)).toBeNull()
    expect(entryLine({ ...entry, topic: 'zwei  Leerzeichen' }, SUBJECTS)).toBeNull()
    expect(entryLine({ ...entry, subjectId: 'weg' }, SUBJECTS)).toBeNull()
  })
})
