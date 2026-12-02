import { useEffect, useRef } from 'hono/jsx/dom'
import { useState } from './state.ts'
import type { Money } from './money.ts'
import { loadMoney, moneyStorageKey, readStoredMoney, removeMoney, saveMoney } from './storage.ts'

const UPDATED_ELSEWHERE = 'ほかのタブで内容が変わったので、最新の内容を表示しました。'
const REJECTED = 'ほかのタブで内容が変わっていたので、今の操作は保存していません。最新の内容を確認して、もう一度操作してください。'

/** この会の集金データ。ほかのタブの変更を、古い画面の内容で上書きしないようにする。 */
export function useStoredMoney(gasId: string, eventId: string) {
  const [money, setMoney] = useState(() => loadMoney(gasId, eventId))
  const [saveFailed, setSaveFailed] = useState(false)
  const [notice, setNotice] = useState('')
  // この画面が最後に読み書きしたときの、保存内容。
  const known = useRef(readStoredMoney(gasId, eventId))

  const reload = (message: string) => {
    known.current = readStoredMoney(gasId, eventId)
    setMoney(loadMoney(gasId, eventId))
    setSaveFailed(false)
    setNotice(message)
  }

  useEffect(() => {
    // storage イベントは、ほかのタブが保存したときだけ届く。key が null なのは、全消去のとき。
    const onStorage = (e: StorageEvent) => {
      if (e.key !== null && e.key !== moneyStorageKey(gasId, eventId)) return
      if (readStoredMoney(gasId, eventId) !== known.current) reload(UPDATED_ELSEWHERE)
    }
    addEventListener('storage', onStorage)
    return () => removeEventListener('storage', onStorage)
  })

  /** 変更を画面に反映する。ほかのタブと競合して受け付けなかったときは false。 */
  const update = (next: Money): boolean => {
    // イベントが届く前に操作された場合に備えて、保存の直前にも確かめる。
    if (readStoredMoney(gasId, eventId) !== known.current) {
      reload(REJECTED)
      return false
    }
    const saved = saveMoney(gasId, eventId, next)
    if (saved) known.current = readStoredMoney(gasId, eventId)
    setMoney(next)
    setSaveFailed(!saved)
    setNotice('')
    return true
  }

  const clear = () => {
    if (removeMoney(gasId, eventId)) reload('')
    else setSaveFailed(true)
  }

  return { money, update, clear, saveFailed, notice }
}
