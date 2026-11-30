// 通信先は ID だけを受け取り、URL はここで組み立てる。任意の送り先を指定できないようにするため。
const WEB_APP_URL = /^https:\/\/script\.google\.com\/macros\/s\/([A-Za-z0-9_-]{20,200})\/exec$/
const DEPLOYMENT_ID = /^[A-Za-z0-9_-]{20,200}$/
export const MOCK_ID = 'mock'

/** 幹事が貼り付けた URL から ID を取り出す。形式が違えば null。 */
export function parseGasInput(input: string, allowMock: boolean): string | null {
  const text = input.trim()
  if (allowMock && text === MOCK_ID) return MOCK_ID
  // デプロイの画面では ID と URL が並んでいるので、ID だけを貼った場合も受け付ける。
  if (text.startsWith('AKfy') && DEPLOYMENT_ID.test(text)) return text
  return WEB_APP_URL.exec(text)?.[1] ?? null
}

export function gasUrl(gasId: string, allowMock: boolean): string | null {
  if (allowMock && gasId === MOCK_ID) return '/mock-gas/exec'
  return DEPLOYMENT_ID.test(gasId) ? `https://script.google.com/macros/s/${gasId}/exec` : null
}
