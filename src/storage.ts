// localStorage は、プライベートモードなどで使えないことがあるので、必ず例外を受ける。
function read<T>(key: string, fallback: T): T {
  try {
    const value = localStorage.getItem(`kanji-note:${key}`)
    return value ? (JSON.parse(value) as T) : fallback
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(`kanji-note:${key}`, JSON.stringify(value))
    return true
  } catch {
    return false
  }
}

export type Owner = { gasId: string; ownerKey: string }
export type SavedEvent = { gasId: string; eventId: string; title: string }
export type EditKey = { responseId: string; editToken: string }

export const loadOwner = () => read<Owner | null>('owner', null)
export const saveOwner = (owner: Owner | null) => write('owner', owner)

export const loadEvents = () => read<SavedEvent[]>('events', [])
export const addEvent = (event: SavedEvent) =>
  write('events', [event, ...loadEvents().filter((e) => e.eventId !== event.eventId)])

export const loadEditKey = (gasId: string, eventId: string) =>
  read<EditKey | null>(`edit:${gasId}:${eventId}`, null)
export const saveEditKey = (gasId: string, eventId: string, key: EditKey) =>
  write(`edit:${gasId}:${eventId}`, key)
