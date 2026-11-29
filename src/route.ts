import { useEffect, useState } from 'react'

export type Route = { page: 'home' } | { page: 'vote' | 'admin'; gasId: string; eventId: string }

export function parseRoute(hash: string): Route {
  const [path, query = ''] = hash.replace(/^#/, '').split('?')
  const params = new URLSearchParams(query)
  const gasId = params.get('g')
  const eventId = params.get('e')
  if ((path === '/e' || path === '/admin') && gasId && eventId) {
    return { page: path === '/e' ? 'vote' : 'admin', gasId, eventId }
  }
  return { page: 'home' }
}

export function eventHash(page: 'vote' | 'admin', gasId: string, eventId: string): string {
  const path = page === 'vote' ? '/e' : '/admin'
  return `#${path}?${new URLSearchParams({ g: gasId, e: eventId })}`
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
