import { describe, expect, test } from 'vitest'
import app from '../worker/index.ts'

const env = {
  ASSETS: {
    // 本物の応答と同じく、ヘッダーを書き換えられない応答を返す。
    fetch: async (request: Request) => {
      const found = new URL(request.url).pathname === '/'
      const res = await fetch(`data:text/html,${found ? 'page' : ''}`)
      return found ? res : new Response('not found', { status: 404 })
    },
  },
}
const get = (path: string, init?: RequestInit) => app.request(`https://kanji.go-lilaregard.com${path}`, init, env)

describe('配信するサーバー', () => {
  test('画面のファイルをそのまま返す', async () => {
    const res = await get('/')
    expect(res.status).toBe(200)
    expect(await res.text()).toBe('page')
  })

  test.each(['/', '/missing'])('%s の応答にも安全用のヘッダーを付ける', async (path) => {
    const { headers } = await get(path)
    const csp = headers.get('content-security-policy')!
    expect(csp).toContain("default-src 'self'")
    expect(csp).toContain("connect-src 'self' https://script.google.com https://script.googleusercontent.com;")
    expect(csp).toContain("frame-ancestors 'none'")
    expect(csp).not.toContain('unsafe')
    expect(headers.get('x-frame-options')).toBe('DENY')
    expect(headers.get('x-content-type-options')).toBe('nosniff')
    expect(headers.get('referrer-policy')).toBe('no-referrer')
    expect(headers.get('strict-transport-security')).toBe('max-age=31536000')
    expect(headers.get('permissions-policy')).toBe('camera=(), microphone=(), geolocation=()')
  })

  test.each(['POST', 'PUT', 'DELETE'])('%s は受け付けない', async (method) => {
    expect((await get('/', { method })).status).toBe(404)
  })
})
