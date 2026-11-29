import { createFakeGas } from './fakeGas.js'

export const MOCK_OWNER_KEY = 'dev-owner-key'

/** 開発サーバーに偽の GAS を足す。データはサーバーを止めると消える。 */
export function mockGas() {
  return {
    name: 'mock-gas',
    apply: 'serve',
    configureServer(server) {
      const gas = createFakeGas({ ownerKey: MOCK_OWNER_KEY })
      server.middlewares.use('/mock-gas/exec', (req, res) => {
        let body = ''
        req.setEncoding('utf8')
        req.on('data', (chunk) => (body += chunk))
        req.on('end', () => {
          res.setHeader('Content-Type', 'application/json')
          res.end(gas.post(body))
        })
      })
    },
  }
}
