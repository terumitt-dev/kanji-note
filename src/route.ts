import { useEffect } from 'hono/jsx/dom'
import { useState } from './state.ts'

type EventPage = 'vote' | 'admin' | 'money'
const PATHS: Record<EventPage, string> = { vote: '/e', admin: '/admin', money: '/money' }

export type Route = { page: 'home' } | { page: 'about' } | { page: EventPage; gasId: string; eventId: string }

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?')
  if (path === '/about') return { page: 'about' }
  const params = new URLSearchParams(query)
  const gasId = params.get('g')
  const eventId = params.get('e')
  const page = (Object.keys(PATHS) as EventPage[]).find((key) => PATHS[key] === path)
  if (page && gasId && eventId) return { page, gasId, eventId }
  return { page: 'home' }
}

/** アプリの名前。幹事の画面だけに出し、参加者が開く画面 (投票と説明) には出さない。 */
export const APP_NAME = '幹事ノート'

const PARTICIPANT_PAGES: Route['page'][] = ['vote', 'about']

/** 参加者も開く画面か。説明ページは投票ページのフッターから開ける。 */
export function isParticipantPage(page: Route['page']): boolean {
  return PARTICIPANT_PAGES.includes(page)
}

export function eventHash(page: EventPage, gasId: string, eventId: string): string {
  return `#${PATHS[page]}?${new URLSearchParams({ g: gasId, e: eventId })}`
}

/** 別の端末につなぐための QR コードに入れる内容。鍵そのものではなく、使い捨ての合言葉を入れる。 */
export type ConnectLink = { gasId: string; code: string }
const CONNECT_PATH = '/connect'

export function connectHash(gasId: string, code: string): string {
  return `#${CONNECT_PATH}?${new URLSearchParams({ g: gasId, c: code })}`
}

/** つなぐための URL なら、その中身を返す。形が違えば null。 */
export function parseConnectLink(hash: string): ConnectLink | null {
  const [path, query = ''] = hash.replace(/^#/, '').split('?')
  if (path !== CONNECT_PATH) return null
  const params = new URLSearchParams(query)
  const gasId = params.get('g')
  const code = params.get('c')
  return gasId && code && /^[0-9a-f]{64}$/.test(code) ? { gasId, code } : null
}

type Located = { hash: string; link: ConnectLink | null }

/**
 * 今のアドレスを読む。つなぐための URL なら、合言葉をアドレス欄から消して、最初の画面にする。
 * ブックマークに合言葉が残らないようにするため (合言葉は使い捨てなので、残っても使えないが、念のため)。
 */
function locate(): Located {
  const [path] = location.hash.replace(/^#/, '').split('?')
  if (path !== CONNECT_PATH) return { hash: location.hash, link: null }
  const link = parseConnectLink(location.hash)
  history.replaceState(history.state, '', `${location.pathname}${location.search}#/`)
  return { hash: '#/', link }
}

/** 今の画面と、QR コードから開いたときのつなぐ内容。 */
export function useRoute(): { route: Route; link: ConnectLink | null } {
  const [located, setLocated] = useState(locate)
  useEffect(() => {
    const update = () => setLocated(locate())
    addEventListener('hashchange', update)
    return () => removeEventListener('hashchange', update)
  }, [])
  return { route: parseRoute(located.hash), link: located.link }
}
