/**
 * Winziger Event-Bus zwischen Store und Sync. Er existiert nur, damit die
 * beiden Module sich nicht gegenseitig importieren müssen.
 */
type Listener = () => void

const localChange = new Set<Listener>()
const remoteChange = new Set<Listener>()

export function onLocalChange(fn: Listener): () => void {
  localChange.add(fn)
  return () => localChange.delete(fn)
}

export function emitLocalChange(): void {
  for (const fn of localChange) fn()
}

export function onRemoteChange(fn: Listener): () => void {
  remoteChange.add(fn)
  return () => remoteChange.delete(fn)
}

export function emitRemoteChange(): void {
  for (const fn of remoteChange) fn()
}
