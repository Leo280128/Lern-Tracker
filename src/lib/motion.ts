/** Wie lange eine Staffel insgesamt braucht, in Millisekunden. */
const SWEEP = 420

/**
 * Verzögerung für das `index`-te von `count` Elementen.
 *
 * Die Staffel dauert immer gleich lang, egal ob sieben Säulen oder
 * dreihundertfünfundsechzig Tagesbalken darin liegen. Ein fester Abstand
 * je Element — die naheliegende Lösung — liefe bei einem Jahr Daten über
 * eine Viertelstunde, und der letzte Balken wäre längst vergessen, bevor
 * er erscheint.
 */
export function stagger(index: number, count: number, sweep = SWEEP): string {
  if (count <= 1) return '0ms'
  return `${Math.round((Math.min(index, count - 1) / (count - 1)) * sweep)}ms`
}
