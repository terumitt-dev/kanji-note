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

export function useRoute(): Route {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const update = () => setHash(location.hash)
    addEventListener('hashchange', update)
    return () => removeEventListener('hashchange', update)
  }, [])
  return parseRoute(hash)
}
