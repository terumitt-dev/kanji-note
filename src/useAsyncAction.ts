import { useState } from 'hono/jsx/dom'

/** 通信中は二重に押せないようにして、失敗の内容を表示する。 */
export function useAsyncAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const run = async (task: () => Promise<void>) => {
    setBusy(true)
    setError('')
    try {
      await task()
    } catch (e) {
      setError(e instanceof Error ? e.message : 'エラーが起きました。')
    } finally {
      setBusy(false)
    }
  }
  const clearError = () => setError('')
  return { busy, error, run, clearError }
}
