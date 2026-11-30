import { useEffect, useState } from 'hono/jsx/dom'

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
