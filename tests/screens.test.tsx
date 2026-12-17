// @vitest-environment jsdom
/** @jsxImportSource hono/jsx/dom */
import { createRoot } from 'hono/jsx/dom/client'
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
const BOB = { responseId: '4'.repeat(32), editToken: '5'.repeat(32) }
const CAROL = { responseId: '6'.repeat(32), editToken: '7'.repeat(32) }

let gas: ReturnType<typeof createFakeGas>
const call = (action: string, params: object) => JSON.parse(gas.post(JSON.stringify({ ...params, action })))
const tick = () => new Promise((resolve) => setTimeout(resolve, 30))
const container = document.createElement('div')
document.body.append(container)

// hono の render() は、前に出した画面を片付けない (useEffect の後始末が走らず、タイマーが残る)。
// 前のテストの画面が動き続けないように、createRoot で出して、毎回 unmount する。
type Root = ReturnType<typeof createRoot>
let root: Root | null = null
function mount(node: Parameters<Root['render']>[0]) {
  root?.unmount()
  root = createRoot(container)
  root.render(node)
}
function unmount() {
  root?.unmount()
  root = null
}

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

afterEach(async () => {
  unmount()
  await tick()
  container.replaceChildren()
  vi.unstubAllGlobals()
  location.hash = ''
})

test('ほかの端末で作った会が、一覧に出る', async () => {
  location.hash = '#/'
  mount(<App />)
  await waitFor(() => container.textContent!.includes('忘年会'))
  expect(container.querySelector('a[href*="/admin"]')?.textContent).toBe('忘年会')
})

test('ほかの端末で作った会の名前と候補日を変えられ、残した日の回答は残る', async () => {
  location.hash = `#/admin?g=mock&e=${EVENT}`
  mount(<App />)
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
  mount(<App />)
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
  mount(<App />)
  await waitFor(() => container.textContent!.includes('控えの会'))
  expect(container.textContent).toContain('Apps Script が古いため')
})

/** PC で QR コードを出して、画面に描かれた QR コードを読み取った URL を返す。 */
async function showQrOnPc(): Promise<string> {
  location.hash = '#/'
  mount(<App />)
  await waitFor(() => !!buttonByText('QR コードを出す'))
  buttonByText('QR コードを出す').click()
  await waitFor(() => !!container.querySelector('svg[role="img"]'))
  const url = decodeModules(modulesFromSvg(container.querySelector('svg[role="img"]') as SVGSVGElement))
  expect(url).not.toBeNull()
  unmount()
  await tick()
  return url!
}

test('PC で出した QR コードをスマホで読むと、URL と鍵を入れずにつながり、アドレスから合言葉が消える', async () => {
  const url = await showQrOnPc()
  // QR コードには、鍵そのものは入れない。
  expect(url).not.toContain(KEY)

  // スマホ (何も保存していないブラウザ) で開く。
  localStorage.clear()
  location.hash = new URL(url).hash
  mount(<App />)
  expect(location.hash).toBe('#/')
  await waitFor(() => !!buttonByText('この端末をつなぐ'))
  buttonByText('この端末をつなぐ').click()
  await waitFor(() => container.textContent!.includes('この端末をつなぎました'))
  expect(JSON.parse(localStorage.getItem('kanji-note:owner')!)).toEqual({ gasId: 'mock', ownerKey: KEY })
  // つないだあとは、PC で作った会が見える。
  await waitFor(() => container.textContent!.includes('忘年会'))
  expect(location.hash).toBe('#/')

  // 同じ QR コードは、2 回目は使えない。
  unmount()
  localStorage.clear()
  location.hash = new URL(url).hash
  mount(<App />)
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
  mount(<App />)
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
  mount(<App />)
  await waitFor(() => !!buttonByText('接続する'))
  // 開いた画面が、アドレスの変化を待ち受けはじめてから読み取る。
  await tick()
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
    mount(<App />)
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

test.each([
  ['失敗', false],
  ['成功', true],
])('自動更新の通信中に閉じて出し直すと、古い通信が%sしても、新しい QR コードが残る', async (_name, succeeds) => {
  const realNow = Date.now.bind(Date)
  let shift = 0
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + shift)
  // 次の合言葉の通信だけを止めておき、あとで成功か失敗にする。
  let holdNext = false
  let release: (() => void) | null = null
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    if (holdNext && JSON.parse(init.body).action === 'createConnectCode') {
      holdNext = false
      const body = gas.post(init.body)
      return new Promise<Response>((resolve, reject) => {
        release = () => (succeeds ? resolve(new Response(body)) : reject(new TypeError('network')))
      })
    }
    return new Response(gas.post(init.body))
  })
  try {
    location.hash = '#/'
    mount(<App />)
    await waitFor(() => !!buttonByText('QR コードを出す'))
    buttonByText('QR コードを出す').click()
    await waitFor(() => !!container.querySelector('svg[role="img"]'))
    const read = () => decodeModules(modulesFromSvg(container.querySelector('svg[role="img"]') as SVGSVGElement))
    const first = read()

    // 10 分たって自動更新が始まり、その通信が止まっている間に、閉じて出し直す。
    holdNext = true
    shift = 10 * 60 * 1000 + 1000
    for (let i = 0; i < 150 && !release; i++) await tick()
    expect(release).not.toBeNull()
    buttonByText('閉じる').click()
    await waitFor(() => !!buttonByText('QR コードを出す'))
    buttonByText('QR コードを出す').click()
    await waitFor(() => !!container.querySelector('svg[role="img"]'))
    const second = read()
    expect(second).not.toBe(first)

    release!()
    for (let i = 0; i < 5; i++) await tick()
    expect(container.querySelector('svg[role="img"]')).not.toBeNull()
    expect(read()).toBe(second)
    expect(container.textContent).not.toContain('QR コードを新しくできませんでした')
  } finally {
    vi.restoreAllMocks()
  }
})

test('QR コードを閉じたあとは、10 分たっても合言葉を作りに行かない。出している間も 10 分に 1 回だけ', async () => {
  const realNow = Date.now.bind(Date)
  let shift = 0
  vi.spyOn(Date, 'now').mockImplementation(() => realNow() + shift)
  let issued = 0
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    if (JSON.parse(init.body).action === 'createConnectCode') issued++
    return new Response(gas.post(init.body))
  })
  const waitSeconds = async (seconds: number) => {
    for (let i = 0; i < (seconds * 1000) / 30; i++) await tick()
  }
  try {
    location.hash = '#/'
    mount(<App />)
    await waitFor(() => !!buttonByText('QR コードを出す'))
    buttonByText('QR コードを出す').click()
    await waitFor(() => !!container.querySelector('svg[role="img"]'))
    expect(issued).toBe(1)

    // 10 分たつと 1 回だけ新しくし、そのあとは次の 10 分まで作らない。
    shift = 10 * 60 * 1000 + 1000
    for (let i = 0; i < 150 && issued < 2; i++) await tick()
    await waitSeconds(3)
    expect(issued).toBe(2)

    // 閉じたら、さらに 10 分たっても作らない。
    buttonByText('閉じる').click()
    await waitFor(() => !!buttonByText('QR コードを出す'))
    shift = 25 * 60 * 1000
    await waitSeconds(3)
    expect(issued).toBe(2)
  } finally {
    vi.restoreAllMocks()
  }
}, 15_000)

test('スマホが QR コードを読み取ってつながると、PC の QR コードが閉じて、つながったと出る', async () => {
  location.hash = '#/'
  mount(<App />)
  await waitFor(() => !!buttonByText('QR コードを出す'))
  buttonByText('QR コードを出す').click()
  await waitFor(() => !!container.querySelector('svg[role="img"]'))
  const url = decodeModules(modulesFromSvg(container.querySelector('svg[role="img"]') as SVGSVGElement))!
  const code = new URLSearchParams(new URL(url).hash.split('?')[1]).get('c')
  // 読み取る前は、閉じない。
  for (let i = 0; i < 120; i++) await tick()
  expect(container.querySelector('svg[role="img"]')).not.toBeNull()
  expect(container.textContent).toContain('※ この画面を開いたままにすると')
  expect(call('redeemConnectCode', { code }).ok).toBe(true)
  for (let i = 0; i < 200 && container.querySelector('svg[role="img"]'); i++) await tick()
  expect(container.querySelector('svg[role="img"]')).toBeNull()
  expect(container.textContent).toContain('スマホがつながりました')
}, 20_000)

/** 今日から days 日後の日付 ("2026-12-20")。過ぎた日は出さないので、テストでは先の日を使う。 */
function daysLater(days: number) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** 投票の画面で、名前を入れて OK と ごめん を選ぶ。 */
async function answerYesNo(name: string) {
  const input = container.querySelector('input[maxlength="20"]') as HTMLInputElement
  input.value = name
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await tick()
  const fieldsets = [...container.querySelectorAll('form fieldset')] as HTMLFieldSetElement[]
  ;[...fieldsets[0].querySelectorAll('button')].find((b) => b.textContent === 'OK')!.click()
  await tick()
  ;[...fieldsets[1].querySelectorAll('button')].find((b) => b.textContent === 'ごめん')!.click()
  await tick()
}

test('× を選んだ人は、都合の良い日をカレンダーで選んで送れ、みんなにも見える', async () => {
  localStorage.clear()
  location.hash = `#/e?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('返事を送る'))
  // 回答のボタンは、記号ではなく短い言葉。
  const firstChoices = [...container.querySelectorAll('form fieldset')][0].querySelectorAll('button')
  expect([...firstChoices].map((b) => b.textContent)).toEqual(['OK', '調整中', 'ごめん'])
  // × を選ぶまでは、都合の良い日を聞かない。
  expect(container.textContent).not.toContain('都合の良い日 (タップで選ぶ・外す)')

  await answerYesNo('はなこ')
  await waitFor(() => container.textContent!.includes('都合の良い日 (タップで選ぶ・外す)'))
  ;(container.querySelector('button[aria-label="次の月"]') as HTMLButtonElement).click()
  await tick()
  const firstDay = container.querySelector('button[data-date$="-01"]') as HTMLButtonElement
  const picked = firstDay.dataset.date!
  firstDay.click()
  await tick()

  buttonByText('返事を送る').click()
  await waitFor(() => container.textContent!.includes('しかと承りました'))

  const saved = call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT }).data.responses
  expect(saved.find((r: { name: string }) => r.name === 'はなこ').altDates).toEqual([{ date: picked, time: '' }])
  await waitFor(() => container.textContent!.includes('「ごめん」の人の都合の良い日'))
  // 書き直す画面でも、選んだ日が残っている。
  expect(container.querySelector(`button[data-date="${picked}"]`)?.getAttribute('aria-pressed')).toBe('true')
})

test('もう候補にある日時を都合の良い日に選ぶと、送らずに知らせる', async () => {
  const date = daysLater(20)
  const [, m, d] = date.split('-').map(Number)
  const weekday = '日月火水木金土'[new Date(date + 'T00:00').getDay()]
  const label = `${m}/${d}(${weekday})`
  call('updateEvent', { ownerKey: KEY, eventId: EVENT, title: '忘年会', dates: ['12/18', label], previousDates: ['12/18', '12/19'] })
  localStorage.clear()
  location.hash = `#/e?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('返事を送る'))
  await answerYesNo('はなこ')
  await waitFor(() => !!container.querySelector('button[aria-label="次の月"]'))
  for (let i = 0; i < 3 && !container.querySelector(`button[data-date="${date}"]`); i++) {
    ;(container.querySelector('button[aria-label="次の月"]') as HTMLButtonElement).click()
    await tick()
  }
  ;(container.querySelector(`button[data-date="${date}"]`) as HTMLButtonElement).click()
  await tick()
  buttonByText('返事を送る').click()
  await waitFor(() => container.textContent!.includes('もう候補日にあります'))
  expect(call('getEvent', { eventId: EVENT }).data.responses.map((r: { name: string }) => r.name)).toEqual(['たろう'])
})

test('古い Apps Script では、都合の良い日を聞かない', async () => {
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const result = JSON.parse(gas.post(init.body))
    if (result.data) delete result.data.acceptsAltDates
    return new Response(JSON.stringify(result))
  })
  localStorage.clear()
  location.hash = `#/e?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('返事を送る'))
  await answerYesNo('はなこ')
  expect(container.textContent).not.toContain('都合の良い日')
  buttonByText('返事を送る').click()
  await waitFor(() => container.textContent!.includes('しかと承りました'))
})

test('幹事の画面で、「ごめん」の人の都合の良い日を候補日に足せる', async () => {
  const date = daysLater(10)
  call('submitResponse', {
    eventId: EVENT,
    responseId: '4'.repeat(32),
    editToken: '5'.repeat(32),
    name: 'はなこ',
    answers: ['no', 'no'],
    altDates: [{ date, time: '19:00' }],
  })
  location.hash = `#/admin?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('候補日に足す'))
  expect(container.textContent).toContain('はなこ (1人)')
  buttonByText('候補日に足す').click()
  await waitFor(() => !buttonByText('候補日に足す'))

  const event = call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT }).data
  expect(event.event.dates).toHaveLength(3)
  expect(event.event.dates[2]).toMatch(/^\d+\/\d+\(.\) 19:00$/)
  // 足した日は、全員が未回答になる。
  expect(event.responses.map((r: { answers: string[] }) => r.answers[2])).toEqual(['', ''])
  expect(container.textContent).not.toContain('「ごめん」の人の都合の良い日')
})

test('都合の良い日が候補日に足されたあとも、選び直さずに答え直せる', async () => {
  const date = daysLater(10)
  call('submitResponse', { eventId: EVENT, ...BOB, name: 'はなこ', answers: ['yes', 'no'], altDates: [{ date, time: '19:00' }] })
  const added = call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT }).data
  const [, m, d] = date.split('-').map(Number)
  const label = `${m}/${d}(${'日月火水木金土'[new Date(date + 'T00:00').getDay()]}) 19:00`
  call('updateEvent', { ownerKey: KEY, eventId: EVENT, title: '忘年会', dates: [...added.event.dates, label], previousDates: added.event.dates })

  // はなこのブラウザで、投票の画面を開き直す。
  localStorage.clear()
  localStorage.setItem(`kanji-note:edit:mock:${EVENT}`, JSON.stringify(BOB))
  location.hash = `#/e?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('返事を書き直す'))
  const fieldsets = [...container.querySelectorAll('form fieldset')] as HTMLFieldSetElement[]
  ;[...fieldsets[2].querySelectorAll('button')].find((b) => b.textContent === 'OK')!.click()
  await tick()
  // 前の × は残っているので、カレンダーは出るが、足された日は選んだ日に入っていない。
  expect(container.textContent).toContain('都合の良い日 (タップで選ぶ・外す)')
  expect(container.textContent).not.toContain('選んだ日：')
  buttonByText('返事を書き直す').click()
  await waitFor(() => container.textContent!.includes('しかと承りました'))
  const saved = call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT }).data.responses.find((r: { name: string }) => r.name === 'はなこ')
  expect(saved.answers).toEqual(['yes', 'no', 'yes'])
  expect(saved.altDates).toEqual([])
})

/** ラベルの文字で入力欄 (チェック欄、文の欄) を探す。 */
const fieldByLabel = (text: string) =>
  [...container.querySelectorAll('label')].find((l) => l.textContent?.trim().startsWith(text))!.querySelector('input') as HTMLInputElement

async function typeInto(label: string, value: string) {
  const input = fieldByLabel(label)
  input.value = value
  input.dispatchEvent(new Event('input', { bubbles: true }))
  await tick()
}

const foodsOf = (name: string) =>
  call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT }).data.responses.find((r: { name: string }) => r.name === name)
    ?.foods

test('食事のことを答えて送れ、書き直す画面にも残り、ほかの人の画面には出ない', async () => {
  localStorage.clear()
  location.hash = `#/e?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('返事を送る'))
  await answerYesNo('はなこ')
  expect(container.textContent).toContain('食事のこと (答えなくても送れます)')
  expect(container.textContent).toContain('この会を作った人にだけ伝わります')

  fieldByLabel('えび').click()
  await tick()
  fieldByLabel('卵').click()
  await tick()
  await typeInto('その他のアレルギー・苦手な食べ物', 'ピーマン')
  await typeInto('食べたいもの', '刺身')
  buttonByText('返事を送る').click()
  await waitFor(() => container.textContent!.includes('しかと承りました'))

  expect(foodsOf('はなこ')).toEqual({ allergies: ['えび', '卵'], dislikes: 'ピーマン', wants: '刺身' })
  // 書き直す画面に、送った内容が残っている。
  await waitFor(() => !!buttonByText('返事を書き直す'))
  expect(fieldByLabel('えび').checked).toBe(true)
  expect(fieldByLabel('卵').checked).toBe(true)
  expect(fieldByLabel('小麦').checked).toBe(false)
  expect(fieldByLabel('その他のアレルギー・苦手な食べ物').value).toBe('ピーマン')
  expect(fieldByLabel('食べたいもの').value).toBe('刺身')
  // 公開する会でも、画面の表や一覧に食事のことは出ない。
  expect(container.textContent).not.toContain('刺身')
  const afterForm = container.textContent!.split('みんなの都合')[1]
  expect(afterForm).not.toContain('ピーマン')
  expect(afterForm).not.toContain('えび')
})

test('「アレルギーは特になし」を選ぶと、ほかの選択は外れ、品目を選ぶと特になしは外れる', async () => {
  localStorage.clear()
  location.hash = `#/e?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('返事を送る'))
  await answerYesNo('はなこ')
  fieldByLabel('えび').click()
  await tick()
  fieldByLabel('アレルギーは特になし').click()
  await tick()
  expect(fieldByLabel('アレルギーは特になし').checked).toBe(true)
  expect(fieldByLabel('えび').checked).toBe(false)
  fieldByLabel('小麦').click()
  await tick()
  expect(fieldByLabel('アレルギーは特になし').checked).toBe(false)
  fieldByLabel('小麦').click()
  await tick()
  fieldByLabel('アレルギーは特になし').click()
  await tick()
  buttonByText('返事を送る').click()
  await waitFor(() => container.textContent!.includes('しかと承りました'))
  expect(foodsOf('はなこ')).toEqual({ allergies: [], dislikes: '', wants: '' })
})

test('食事のことを何も答えなくても送れる。品目を選んで外すと、答えていないに戻る', async () => {
  localStorage.clear()
  location.hash = `#/e?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('返事を送る'))
  await answerYesNo('はなこ')
  fieldByLabel('えび').click()
  await tick()
  fieldByLabel('えび').click()
  await tick()
  expect(fieldByLabel('アレルギーは特になし').checked).toBe(false)
  buttonByText('返事を送る').click()
  await waitFor(() => container.textContent!.includes('しかと承りました'))
  expect(foodsOf('はなこ')).toBeNull()
})

test('幹事の画面に、全員分の食事のことと、お店に伝える文のコピーが出る', async () => {
  call('submitResponse', {
    eventId: EVENT,
    ...ALICE,
    name: 'たろう',
    answers: ['yes', 'no'],
    foods: { allergies: ['えび'], dislikes: 'ピーマン', wants: '刺身' },
  })
  call('submitResponse', {
    eventId: EVENT,
    ...BOB,
    name: 'はなこ',
    answers: ['yes', 'yes'],
    foods: { allergies: [], dislikes: '', wants: '' },
  })
  call('submitResponse', { eventId: EVENT, ...CAROL, name: 'じろう', answers: ['yes', 'yes'] })
  let copied = ''
  vi.stubGlobal('navigator', { clipboard: { writeText: async (t: string) => void (copied = t) } })
  location.hash = `#/admin?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => container.textContent!.includes('食事のこと'))
  const text = container.textContent!
  expect(text).toContain('えび：たろう (1人)')
  expect(text).toContain('アレルギーなし：はなこ')
  expect(text).toContain('アレルギーは未回答：じろう')
  expect(text).toContain('たろう：ピーマン')
  expect(text).toContain('たろう：刺身')
  expect(text).toContain('お店には、必ず直接確認してください')

  buttonByText('お店に伝える文をコピー').click()
  await waitFor(() => copied !== '')
  expect(copied).toContain('【忘年会】食事のこと')
  expect(copied).toContain('・えび：たろう')
  expect(copied).toContain('アレルギーなし：はなこ')
})

test('古い Apps Script では、食事のことを聞かず、幹事の画面にも欄を出さない', async () => {
  vi.stubGlobal('fetch', async (_url: string, init: { body: string }) => {
    const result = JSON.parse(gas.post(init.body))
    if (result.data) {
      delete result.data.acceptsFoods
      for (const r of result.data.responses ?? []) delete r.foods
      if (result.data.mine) delete result.data.mine.foods
    }
    return new Response(JSON.stringify(result))
  })
  localStorage.clear()
  location.hash = `#/e?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('返事を送る'))
  expect(container.textContent).not.toContain('食事のこと')
  unmount()

  asAnotherDevice()
  location.hash = `#/admin?g=mock&e=${EVENT}`
  mount(<App />)
  await waitFor(() => !!buttonByText('この会を削除する'))
  expect(container.textContent).not.toContain('食事のこと')
})
