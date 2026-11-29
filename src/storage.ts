import { type Money, sanitizeMoney } from './money.ts'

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

function remove(key: string): boolean {
  try {
    localStorage.removeItem(`kanji-note:${key}`)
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

export const moneyStorageKey = (gasId: string, eventId: string) => `kanji-note:money:${gasId}:${eventId}`

export const loadMoney = (gasId: string, eventId: string) =>
  sanitizeMoney(read<unknown>(`money:${gasId}:${eventId}`, null))

/** 保存されている文字列そのもの。ほかのタブで変わっていないかを調べるために使う。 */
export function readStoredMoney(gasId: string, eventId: string): string | null {
  try {
    return localStorage.getItem(moneyStorageKey(gasId, eventId))
  } catch {
    return null
  }
}
export const saveMoney = (gasId: string, eventId: string, money: Money) => write(`money:${gasId}:${eventId}`, money)
export const removeMoney = (gasId: string, eventId: string) => remove(`money:${gasId}:${eventId}`)

/** すべての会の集金データを消す。 */
export function removeAllMoney(): boolean {
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith('kanji-note:money:')) localStorage.removeItem(key)
    }
    return true
  } catch {
    return false
  }
}
