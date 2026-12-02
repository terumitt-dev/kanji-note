import { useLayoutEffect, useRef, useState as honoUseState } from 'hono/jsx/dom'

type Updater<T> = T | ((previous: T) => T)

/**
 * 部品が消えたあとの状態の更新を無視する useState。
 *
 * hono/jsx/dom は、消えた部品の「最初の」更新だけを無視し、2 回目以降は消えた画面を描き直す。
 * 通信の終了後に、結果と通信中の解除などを続けて更新すると、前の画面が復活して重なる。
 * 後片付けは、描画の直後に登録される useLayoutEffect で行う。useEffect は次の描画まで遅れるため、
 * 素早く移動した場合に間に合わない。
 *
 * 通信やクリップボードなど、await のあとに状態を更新する部品は、必ずこの useState を使う
 * (hono/jsx/dom の useState を直接読み込むことは、lint で禁止している)。
 */
export function useState<T>(initial: T | (() => T)): [T, (value: Updater<T>) => void] {
  const [value, set] = honoUseState(initial)
  const mounted = useRef(true)
  const setSafely = useRef<(value: Updater<T>) => void>(null as never)

  useLayoutEffect(() => {
    mounted.current = true
    return () => {
      mounted.current = false
    }
  }, [])

  // 呼び出し側が依存に入れても毎回変わらないよう、同じ関数を返す。
  setSafely.current ??= (next) => {
    if (mounted.current) set(next)
  }
  return [value, setSafely.current]
}
