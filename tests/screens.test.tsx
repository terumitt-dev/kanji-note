// @vitest-environment jsdom
/** @jsxImportSource hono/jsx/dom */
import { render } from 'hono/jsx/dom'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { createFakeGas } from '../mock/fakeGas.js'
import { App } from '../src/App.tsx'
import { decodeModules, modulesFromSvg } from './qrDecode.ts'

// 画面を jsdom で動かし、偽の GAS (gas/Code.js そのもの) とつなぐ。
// 「PC で作った会を、別の端末 (保存データが空のブラウザ) で見て、変えて、消せる」ことを確かめる。
// 本物のブラウザやスマホでの見た目・操作感は、これでは確かめられない。

const KEY = 'a'.repeat(64)
const EVENT = '1'.repeat(32)
const ALICE = { responseId: '2'.repeat(32), editToken: '3'.repeat(32) }

let gas: ReturnType<typeof createFakeGas>
const call = (action: string, params: object) => JSON.parse(gas.post(JSON.stringify({ ...params, action })))
const tick = () => new Promise((resolve) => setTimeout(resolve, 30))
const container = document.createElement('div')
document.body.append(container)

async function waitFor(check: () => boolean) {
  for (let i = 0; i < 50; i++) {
    if (check()) return
    await tick()
  }
  throw new Error(`表示が変わりませんでした: ${container.textContent}`)
}

const buttonByText = (text: string) =>
  [...container.querySelectorAll('button')].find((b) => b.textContent?.includes(text)) as HTMLButtonElement

/** 別の端末として、幹事の設定だけがあるブラウザにする。会の一覧の控えはない。 */
function asAnotherDevice() {
  localStorage.clear()
  localStorage.setItem('kanji-note:owner', JSON.stringify({ gasId: 'mock', ownerKey: KEY }))
}

beforeEach(() => {
  gas = createFakeGas({ ownerKey: KEY })
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => new Response(gas.post(init.body)))
  vi.stubGlobal('confirm', () => true)
  // PC で会を作り、回答が 1 件ある状態。
  call('createEvent', { ownerKey: KEY, eventId: EVENT, title: '忘年会', dates: ['12/18', '12/19'], showResponses: true })
  call('submitResponse', { eventId: EVENT, ...ALICE, name: 'たろう', answers: ['yes', 'no'] })
  asAnotherDevice()
})

afterEach(() => {
  render(<p />, container)
  container.replaceChildren()
  vi.unstubAllGlobals()
  location.hash = ''
})

test('ほかの端末で作った会が、一覧に出る', async () => {
  location.hash = '#/'
  render(<App />, container)
  await waitFor(() => container.textContent!.includes('忘年会'))
  expect(container.querySelector('a[href*="/admin"]')?.textContent).toBe('忘年会')
})

test('ほかの端末で作った会の名前と候補日を変えられ、残した日の回答は残る', async () => {
  location.hash = `#/admin?g=mock&e=${EVENT}`
  render(<App />, container)
  await waitFor(() => !!buttonByText('会の名前と候補日を変える'))
  buttonByText('会の名前と候補日を変える').click()
  await tick()

  const title = container.querySelector('input[maxlength="60"]') as HTMLInputElement
  // 1 文字ずつ入れても、入力欄からカーソルが外れない (欄が入れ直されない) こと。
  title.focus()
  for (const text of ['大', '大忘', '大忘年会']) {
    title.value = text
    title.dispatchEvent(new Event('input', { bubbles: true }))
    await tick()
    expect(document.activeElement).toBe(title)
  }

  // 12/18 を外し、カレンダーで来月 1 日を足す。
  const checkboxes = [...container.querySelectorAll('input[type="checkbox"]')] as HTMLInputElement[]
  checkboxes[0].click()
  await tick()
  ;(container.querySelector('button[aria-label="次の月"]') as HTMLButtonElement).click()
  await tick()
  const firstDay = container.querySelector('button[data-date$="-01"]') as HTMLButtonElement
  firstDay.click()
  await tick()

  buttonByText('この内容で保存する').click()
  await waitFor(() => container.querySelector('h2')?.textContent === '大忘年会')

  const event = call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT }).data
  expect(event.event.title).toBe('大忘年会')
  expect(event.event.dates).toHaveLength(2)
  expect(event.event.dates[0]).toBe('12/19')
  expect(event.event.dates[1]).toMatch(/^\d+\/1\(/)
  expect(event.responses[0].answers).toEqual(['no', ''])
  // 足した日は、未回答の印になる。
  expect(container.querySelector('[aria-label="未回答"]')).not.toBeNull()
  // 集金の画面で使う控えの名前も、新しい名前になる。
  expect(localStorage.getItem('kanji-note:events')).toContain('大忘年会')
})

test('ほかの端末で作った会を削除でき、一覧からも消える', async () => {
  location.hash = `#/admin?g=mock&e=${EVENT}`
  render(<App />, container)
  await waitFor(() => !!buttonByText('この会を削除する'))
  buttonByText('この会を削除する').click()
  await waitFor(() => container.textContent!.includes('まだ会はありません'))
  expect(location.hash).toBe('#/')
  expect(call('getEvent', { eventId: EVENT }).error).toBe('not_found')
})

test('一覧の処理がない古い Apps Script では、この端末の控えを出して、更新を案内する', async () => {
  localStorage.setItem('kanji-note:events', JSON.stringify([{ gasId: 'mock', eventId: EVENT, title: '控えの会' }]))
  vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ ok: false, error: 'invalid_request' })))
  location.hash = '#/'
  render(<App />, container)
  await waitFor(() => container.textContent!.includes('控えの会'))
  expect(container.textContent).toContain('Apps Script が古いため')
})

/** PC で QR コードを出して、画面に描かれた QR コードを読み取った URL を返す。 */
async function showQrOnPc(): Promise<string> {
  location.hash = '#/'
  render(<App />, container)
  await waitFor(() => !!buttonByText('QR コードを出す'))
  buttonByText('QR コードを出す').click()
  await waitFor(() => !!container.querySelector('svg[role="img"]'))
  const url = decodeModules(modulesFromSvg(container.querySelector('svg[role="img"]') as SVGSVGElement))
  expect(url).not.toBeNull()
  render(<p />, container)
  return url!
}

test('PC で出した QR コードをスマホで読むと、URL と鍵を入れずにつながり、アドレスから合言葉が消える', async () => {
  const url = await showQrOnPc()
  // QR コードには、鍵そのものは入れない。
  expect(url).not.toContain(KEY)

  // スマホ (何も保存していないブラウザ) で開く。
  localStorage.clear()
  location.hash = new URL(url).hash
  render(<App />, container)
  expect(location.hash).toBe('#/')
  await waitFor(() => !!buttonByText('この端末をつなぐ'))
  buttonByText('この端末をつなぐ').click()
  await waitFor(() => container.textContent!.includes('この端末をつなぎました'))
  expect(JSON.parse(localStorage.getItem('kanji-note:owner')!)).toEqual({ gasId: 'mock', ownerKey: KEY })
  // つないだあとは、PC で作った会が見える。
  await waitFor(() => container.textContent!.includes('忘年会'))
  expect(location.hash).toBe('#/')

  // 同じ QR コードは、2 回目は使えない。
  render(<p />, container)
  localStorage.clear()
  location.hash = new URL(url).hash
  render(<App />, container)
  await waitFor(() => !!buttonByText('この端末をつなぐ'))
  buttonByText('この端末をつなぐ').click()
  await waitFor(() => container.textContent!.includes('この QR コードは使えません'))
  expect(localStorage.getItem('kanji-note:owner')).toBeNull()
})

test('別の窓口につながっている端末は、QR コードで上書きしない', async () => {
  const url = await showQrOnPc()
  const other = { gasId: 'AKfycb' + 'y'.repeat(40), ownerKey: 'b'.repeat(64) }
  localStorage.setItem('kanji-note:owner', JSON.stringify(other))
  location.hash = new URL(url).hash
  render(<App />, container)
  await waitFor(() => container.textContent!.includes('別のスプレッドシートにつながっています'))
  expect(buttonByText('この端末をつなぐ')).toBeUndefined()
  buttonByText('やめる').click()
  await waitFor(() => !!buttonByText('この端末の幹事設定を消す'))
  expect(JSON.parse(localStorage.getItem('kanji-note:owner')!)).toEqual(other)
  // 押さずにやめたので、合言葉はまだ使える。
  const code = new URLSearchParams(new URL(url).hash.split('?')[1]).get('c')
  expect(call('redeemConnectCode', { code }).data.ownerKey).toBe(KEY)
})

test('QR コードの読み取り中にアプリが開いていても (アドレスだけ変わっても) つなぐ画面になる', async () => {
  const url = await showQrOnPc()
  localStorage.clear()
  location.hash = '#/'
  render(<App />, container)
  await waitFor(() => !!buttonByText('接続する'))
  location.hash = new URL(url).hash
  await waitFor(() => !!buttonByText('この端末をつなぐ'))
  expect(location.hash).toBe('#/')
})

test('QR コードの残り時間が出て、10 分たつと新しい QR コードに変わる', async () => {
  const realNow = Date.now.bind(Date)
  let shift = 0
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + shift)
  try {
    location.hash = '#/'
    render(<App />, container)
    await waitFor(() => !!buttonByText('QR コードを出す'))
    buttonByText('QR コードを出す').click()
    await waitFor(() => !!container.querySelector('svg[role="img"]'))
    const read = () => decodeModules(modulesFromSvg(container.querySelector('svg[role="img"]') as SVGSVGElement))
    const first = read()
    expect(container.querySelector('[role="timer"]')!.textContent).toMatch(/あと (10:00|9:5\d)/)

    shift = 4 * 60 * 1000
    for (let i = 0; i < 100 && !/あと [5-6]:/.test(container.querySelector('[role="timer"]')?.textContent ?? ''); i++) await tick()
    expect(container.querySelector('[role="timer"]')!.textContent).toMatch(/あと [5-6]:\d\d/)
    expect(read()).toBe(first)

    shift = 10 * 60 * 1000 + 1000
    for (let i = 0; i < 150 && read() === first; i++) await tick()
    expect(read()).not.toBe(first)
    expect(container.querySelector('[role="timer"]')!.textContent).toMatch(/あと (10:00|9:5\d)/)
  } finally {
    vi.restoreAllMocks()
  }
})
