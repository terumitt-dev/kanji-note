import { beforeEach, describe, expect, test } from 'vitest'
import { createFakeGas } from '../mock/fakeGas.js'
import { BUDGET_OPTIONS } from '../src/budget.ts'

const KEY = 'a'.repeat(64)
const EVENT = '1'.repeat(32)
const ALICE = { responseId: '2'.repeat(32), editToken: '3'.repeat(32) }
const BOB = { responseId: '4'.repeat(32), editToken: '5'.repeat(32) }

let gas: ReturnType<typeof createFakeGas>
const call = (action: string, params: object = {}) => JSON.parse(gas.post(JSON.stringify({ ...params, action })))
const create = (extra: object = {}) =>
  call('createEvent', {
    ownerKey: KEY,
    eventId: EVENT,
    title: '忘年会',
    dates: ['12/18', '12/19'],
    showResponses: true,
    ...extra,
  })
const vote = (who: typeof ALICE, extra: object = {}) =>
  call('submitResponse', { eventId: EVENT, ...who, name: 'たろう', answers: ['yes', 'no'], ...extra })
const view = (extra: object = {}) => call('getEvent', { eventId: EVENT, ...extra })

beforeEach(() => {
  gas = createFakeGas({ ownerKey: KEY })
})

describe('幹事の鍵', () => {
  const ownerActions = [
    'verifyOwner',
    'createEvent',
    'setClosed',
    'setBudget',
    'deleteResponse',
    'getEventAsOwner',
    'listEvents',
    'updateEvent',
    'deleteEvent',
    'createConnectCode',
    'connectCodeStatus',
  ]

  test.each(ownerActions)('%s は、鍵がないと拒否する', (action) => {
    create()
    const params = { eventId: EVENT, responseId: ALICE.responseId, title: 'x', dates: ['1/1'], closed: true }
    for (const ownerKey of [undefined, '', 'b'.repeat(64)]) {
      expect(call(action, { ...params, ownerKey })).toEqual({ ok: false, error: 'forbidden' })
    }
  })

  test('鍵が未作成の間は、何を送っても拒否する', () => {
    gas = createFakeGas()
    for (const ownerKey of [undefined, '', 'null', KEY]) {
      expect(call('verifyOwner', { ownerKey }).error).toBe('forbidden')
    }
  })

  test('正しい鍵は受け付ける', () => {
    expect(call('verifyOwner', { ownerKey: KEY }).ok).toBe(true)
  })
})

describe('会と回答', () => {
  beforeEach(() => {
    create()
  })

  test('作成の再送で、会は増えない', () => {
    create()
    expect(gas.sheets.get('events')!.rows).toHaveLength(2)
  })

  test('投票でき、同じ鍵で送り直すと上書きする', () => {
    expect(vote(ALICE).ok).toBe(true)
    expect(vote(ALICE, { answers: ['no', 'maybe'] }).ok).toBe(true)
    expect(view().data.responses).toEqual([
      { responseId: ALICE.responseId, name: 'たろう', answers: ['no', 'maybe'], altDates: [] },
    ])
  })

  test('編集用の鍵が違うと、他人の回答を書き換えられない', () => {
    vote(ALICE)
    expect(vote({ ...ALICE, editToken: BOB.editToken }).error).toBe('forbidden')
    expect(view().data.responses[0].answers).toEqual(['yes', 'no'])
  })

  test('編集用の鍵とそのハッシュは返さず、鍵はそのまま保存しない', () => {
    vote(ALICE)
    expect(JSON.stringify(view())).not.toContain('editToken')
    expect(JSON.stringify([...gas.sheets.get('responses')!.rows])).not.toContain(ALICE.editToken)
  })

  test('受付を終了すると、投票できない', () => {
    call('setClosed', { ownerKey: KEY, eventId: EVENT, closed: true })
    expect(vote(ALICE).error).toBe('closed')
    expect(view().data.event.closed).toBe(true)
  })

  test('幹事は回答を削除できる', () => {
    vote(ALICE)
    vote(BOB, { name: 'はなこ' })
    call('deleteResponse', { ownerKey: KEY, eventId: EVENT, responseId: ALICE.responseId })
    expect(view().data.responses.map((r: { name: string }) => r.name)).toEqual(['はなこ'])
  })

  test.each([
    { name: '' },
    { name: 'あ'.repeat(21) },
    { name: 123 },
    { answers: ['yes'] },
    { answers: ['yes', 'x'] },
    { responseId: 'short' },
  ])('不正な回答は拒否する: %j', (extra) => {
    expect(vote(ALICE, extra).error).toBe('invalid_request')
  })

  test.each(['=1+1', '+1', '-1', '@a', ' =1', 'a\nb'])('数式になりうる名前は拒否する: %j', (name) => {
    expect(vote(ALICE, { name }).error).toBe('invalid_text')
  })

  test.each(['', 'x', 'null', '[]', '{"action":"constructor"}', '{"action":"toString"}', 'a'.repeat(5001)])(
    '壊れた要求は拒否する',
    (body) => {
      expect(JSON.parse(gas.post(body))).toEqual({ ok: false, error: 'invalid_request' })
    },
  )
})

describe('回答を非公開にした会', () => {
  beforeEach(() => {
    create({ showResponses: false })
    vote(ALICE)
    vote(BOB, { name: 'はなこ' })
  })

  test('他の人の回答は返さず、自分の回答だけ返す', () => {
    expect(view().data).toMatchObject({ responses: null, mine: null })
    expect(view(ALICE).data.mine.name).toBe('たろう')
    expect(view({ ...ALICE, editToken: BOB.editToken }).data.mine).toBeNull()
    expect(JSON.stringify(view(ALICE))).not.toContain('はなこ')
  })

  test('幹事には全員分を返す', () => {
    expect(call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT }).data.responses).toHaveLength(2)
  })
})

describe('× を付けた人の都合の良い日', () => {
  const ALT = [
    { date: '2026-12-25', time: '19:00' },
    { date: '2026-12-26', time: '' },
  ]
  const altOf = (data: { responses: { altDates: unknown }[] }) => data.responses[0].altDates

  beforeEach(() => {
    create()
  })

  test('× がある回答なら保存し、参加者にも幹事にも返す', () => {
    expect(vote(ALICE, { altDates: ALT }).ok).toBe(true)
    expect(altOf(view().data)).toEqual(ALT)
    expect(view(ALICE).data.mine.altDates).toEqual(ALT)
    expect(altOf(call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT }).data)).toEqual(ALT)
  })

  test('画面が見分けられるように、保存できる版だという印を返す', () => {
    expect(view().data.acceptsAltDates).toBe(true)
  })

  test('× がない回答では、送られても保存しない (前に選んだ日も消える)', () => {
    vote(ALICE, { altDates: ALT })
    expect(vote(ALICE, { answers: ['yes', 'maybe'], altDates: ALT }).ok).toBe(true)
    expect(altOf(view().data)).toEqual([])
  })

  test('送らない前の版の画面からの回答は、空として保存する', () => {
    expect(vote(ALICE).ok).toBe(true)
    expect(altOf(view().data)).toEqual([])
  })

  test.each([
    { altDates: '2026-12-25' },
    { altDates: [{ date: '2026-12-25' }] },
    { altDates: [{ date: '12/25', time: '' }] },
    { altDates: [{ date: '2026-13-01', time: '' }] },
    { altDates: [{ date: '2026-12-25', time: '25:00' }] },
    // 画面の時間は 2 桁で、候補日と同じ書き方になる。1 桁は、候補日との重なりを見逃すので受け付けない。
    { altDates: [{ date: '2026-12-25', time: '9:00' }] },
    { altDates: [{ date: '2026-12-25', time: '=1+1' }] },
    { altDates: [ALT[0], ALT[0]] },
    { altDates: Array.from({ length: 6 }, (_, i) => ({ date: `2027-01-0${i + 1}`, time: '' })) },
  ])('不正な都合の良い日は拒否し、回答も保存しない: %j', (extra) => {
    expect(vote(ALICE, extra).error).toBe('invalid_request')
    expect(view().data.responses).toEqual([])
  })

  test('5 件までは受け付ける', () => {
    const five = Array.from({ length: 5 }, (_, i) => ({ date: `2027-01-0${i + 1}`, time: '' }))
    expect(vote(ALICE, { altDates: five }).ok).toBe(true)
    expect(altOf(view().data)).toEqual(five)
  })

  test('列がない前の版のシートも読め、回答すると見出しが付く', () => {
    vote(ALICE)
    const rows = gas.sheets.get('responses')!.rows
    for (const row of rows) row.length = 6
    expect(altOf(view().data)).toEqual([])
    vote(BOB, { name: 'はなこ', altDates: ALT })
    expect(rows[0][6]).toBe('altDates')
    expect(view().data.responses.map((r: { altDates: unknown }) => r.altDates)).toEqual([[], ALT])
  })

  test('手で書き換えられて読めない値は、空として返す', () => {
    vote(ALICE, { altDates: ALT })
    const rows = gas.sheets.get('responses')!.rows
    for (const broken of ['壊れた値', '{}', '[{"date":"x"}]']) {
      rows[1][6] = broken
      expect(altOf(view().data)).toEqual([])
    }
  })

  test('候補日を変えても、都合の良い日は残る', () => {
    vote(ALICE, { altDates: ALT })
    call('updateEvent', { ownerKey: KEY, eventId: EVENT, title: '忘年会', dates: ['12/18', '12/19', '12/25(金) 19:00'], previousDates: ['12/18', '12/19'] })
    expect(altOf(view().data)).toEqual(ALT)
  })
})

describe('一人当たりの予定金額', () => {
  const set = (budget: unknown) => call('setBudget', { ownerKey: KEY, eventId: EVENT, budget })
  const budgetNow = () => view().data.event.budget

  test('指定しなければ未定', () => {
    create()
    expect(budgetNow()).toBeNull()
  })

  test('作成時に指定でき、あとから変更と未定への取り消しができる', () => {
    create({ budget: 5000 })
    expect(budgetNow()).toBe(5000)
    expect(set(6000).ok).toBe(true)
    expect(budgetNow()).toBe(6000)
    expect(set(null).ok).toBe(true)
    expect(budgetNow()).toBeNull()
  })

  test('画面の選択肢は、すべて受け付ける', () => {
    create()
    for (const budget of BUDGET_OPTIONS) {
      expect(set(budget).ok).toBe(true)
      expect(budgetNow()).toBe(budget)
    }
  })

  test.each([0, -5000, 5500, '5000', '=1+1', true, {}, undefined])('選択肢にない値は拒否する: %j', (budget) => {
    create({ budget: 5000 })
    expect(set(budget).error).toBe('invalid_request')
    expect(budgetNow()).toBe(5000)
  })

  test('不正な金額では、会を作らない', () => {
    expect(create({ budget: 5500 }).error).toBe('invalid_request')
    expect(view().error).toBe('not_found')
  })

  test('金額の列がない前の版のシートも読め、変更すると見出しが付く', () => {
    create()
    const rows = gas.sheets.get('events')!.rows
    for (const row of rows) row.length = 6
    expect(budgetNow()).toBeNull()
    expect(view().data.event.title).toBe('忘年会')
    set(4000)
    expect(budgetNow()).toBe(4000)
    expect(rows[0][6]).toBe('budget')
  })

  test('金額を変えても、受付の状態や回答は変わらない', () => {
    create()
    vote(ALICE)
    call('setClosed', { ownerKey: KEY, eventId: EVENT, closed: true })
    set(5000)
    expect(view().data.event.closed).toBe(true)
    expect(view().data.responses).toHaveLength(1)
  })
})

describe('会の一覧・変更・削除 (どの端末からでも同じ)', () => {
  const OTHER = '6'.repeat(32)
  const list = () => call('listEvents', { ownerKey: KEY }).data.events
  // 画面と同じく、開いたときの候補日を previousDates に入れる。テストで指定したときはそれを使う。
  const update = (params: object) =>
    call('updateEvent', {
      ownerKey: KEY,
      eventId: EVENT,
      title: '忘年会',
      ...('previousDates' in params ? {} : { previousDates: view().data.event.dates }),
      ...params,
    })
  const answersOf = () => view().data.responses.map((r: { answers: string[] }) => r.answers)

  beforeEach(() => {
    create()
  })

  test('一覧は新しい順で、締め切りもわかる', () => {
    call('createEvent', { ownerKey: KEY, eventId: OTHER, title: '新年会', dates: ['1/8'], showResponses: true })
    call('setClosed', { ownerKey: KEY, eventId: EVENT, closed: true })
    expect(list()).toEqual([
      { id: OTHER, title: '新年会', closed: false },
      { id: EVENT, title: '忘年会', closed: true },
    ])
  })

  test('名前を変えられ、一覧にも出る', () => {
    expect(update({ title: '大忘年会', dates: ['12/18', '12/19'] }).ok).toBe(true)
    expect(view().data.event.title).toBe('大忘年会')
    expect(list()[0].title).toBe('大忘年会')
  })

  test('候補日を変えると、残った日の回答は残り、外した日の回答は消え、足した日は未回答', () => {
    vote(ALICE, { answers: ['yes', 'no'] })
    vote(BOB, { name: 'はなこ', answers: ['maybe', 'yes'] })
    expect(update({ dates: ['12/19', '12/25'] }).ok).toBe(true)
    expect(view().data.event.dates).toEqual(['12/19', '12/25'])
    expect(answersOf()).toEqual([
      ['no', ''],
      ['yes', ''],
    ])
  })

  test('候補日の並べ替えでも、回答は同じ日についていく', () => {
    vote(ALICE, { answers: ['yes', 'no'] })
    update({ dates: ['12/19', '12/18'] })
    expect(answersOf()).toEqual([['no', 'yes']])
  })

  test('足した日に答えれば、回答を書き直せる', () => {
    vote(ALICE)
    update({ dates: ['12/18', '12/19', '12/20'] })
    expect(vote(ALICE, { answers: ['yes', 'no', 'maybe'] }).ok).toBe(true)
    expect(answersOf()).toEqual([['yes', 'no', 'maybe']])
  })

  test('未回答のままでは送れない', () => {
    update({ dates: ['12/18', '12/19', '12/20'] })
    expect(vote(ALICE, { answers: ['yes', 'no', ''] }).error).toBe('invalid_request')
  })

  test('投票の画面を開いている間に候補日が変わったら、古い候補日の回答は保存しない', () => {
    update({ dates: ['12/19', '12/18'] })
    expect(vote(ALICE, { dates: ['12/18', '12/19'] }).error).toBe('dates_changed')
    expect(view().data.responses).toEqual([])
    expect(vote(ALICE, { dates: ['12/19', '12/18'] }).ok).toBe(true)
  })

  test.each([
    { dates: [] },
    { dates: ['12/18', '12/18'] },
    { dates: Array.from({ length: 21 }, (_, i) => `1/${i + 1}`) },
    { dates: '12/18' },
    { title: '' },
  ])('不正な変更は拒否し、何も変えない: %j', (params) => {
    vote(ALICE)
    expect(update({ dates: ['12/18'], ...params }).error).toBe('invalid_request')
    expect(view().data.event).toMatchObject({ title: '忘年会', dates: ['12/18', '12/19'] })
    expect(answersOf()).toEqual([['yes', 'no']])
  })

  test('数式になりうる名前や候補日は拒否する', () => {
    expect(update({ title: '=1+1', dates: ['12/18'] }).error).toBe('invalid_text')
    expect(update({ dates: ['=1+1'] }).error).toBe('invalid_text')
  })

  test('会を削除すると、その会の回答だけが消える', () => {
    call('createEvent', { ownerKey: KEY, eventId: OTHER, title: '新年会', dates: ['1/8'], showResponses: true })
    vote(ALICE)
    call('submitResponse', { eventId: OTHER, ...BOB, name: 'はなこ', answers: ['yes'] })
    vote(BOB, { name: 'はなこ' })
    expect(call('deleteEvent', { ownerKey: KEY, eventId: EVENT }).ok).toBe(true)
    expect(view().error).toBe('not_found')
    expect(list().map((e: { id: string }) => e.id)).toEqual([OTHER])
    const rows = gas.sheets.get('responses')!.rows
    expect(rows.slice(1).map((r) => r[0])).toEqual([OTHER])
    expect(call('deleteEvent', { ownerKey: KEY, eventId: EVENT }).error).toBe('not_found')
  })

  test('ほかの会の回答は、候補日を変えても書き換わらない', () => {
    call('createEvent', { ownerKey: KEY, eventId: OTHER, title: '新年会', dates: ['1/8'], showResponses: true })
    vote(ALICE)
    call('submitResponse', { eventId: OTHER, ...BOB, name: 'はなこ', answers: ['maybe'] })
    update({ dates: ['12/19'] })
    expect(call('getEvent', { eventId: OTHER }).data.responses[0].answers).toEqual(['maybe'])
    expect(answersOf()).toEqual([['no']])
  })

  test('候補日と回答を読む操作も、変更と同じロックの中で動く (変更の途中を返さない)', () => {
    gas.lockedActions.length = 0
    view()
    call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT })
    list()
    update({ dates: ['12/19'], previousDates: ['12/18', '12/19'] })
    expect(gas.lockedActions).toEqual(['getEvent', 'getEventAsOwner', 'listEvents', 'updateEvent'])
  })

  test('別の端末で候補日が変わったあとの古い画面からの変更は、保存しない', () => {
    vote(ALICE)
    update({ dates: ['12/18', '12/19', '12/25'] })
    const stale = update({ dates: ['12/18'], previousDates: ['12/18', '12/19'] })
    expect(stale.error).toBe('dates_changed')
    expect(view().data.event.dates).toEqual(['12/18', '12/19', '12/25'])
    expect(update({ previousDates: undefined, dates: ['12/18'] }).error).toBe('dates_changed')
  })

  test('削除した会には投票できない', () => {
    call('deleteEvent', { ownerKey: KEY, eventId: EVENT })
    expect(vote(ALICE).error).toBe('not_found')
  })
})

describe('食事のこと (アレルギー・苦手な食べ物・食べたいもの)', () => {
  const FOODS = { allergies: ['えび', '卵'], dislikes: 'ピーマン', wants: '刺身' }
  const ownerView = () => call('getEventAsOwner', { ownerKey: KEY, eventId: EVENT }).data.responses
  const foodsInSheet = () => gas.sheets.get('responses')!.rows.map((row) => row[7])

  beforeEach(() => {
    create()
  })

  test('保存して、会を作った人と本人にだけ返す。ほかの参加者には返さない', () => {
    expect(vote(ALICE, { foods: FOODS }).ok).toBe(true)
    expect(vote(BOB, { name: 'はなこ', foods: { allergies: [], dislikes: '', wants: 'うどん' } }).ok).toBe(true)
    // 会を作った人には、全員分。
    expect(ownerView().map((r: { foods: unknown }) => r.foods)).toEqual([
      FOODS,
      { allergies: [], dislikes: '', wants: 'うどん' },
    ])
    // 本人には、自分の分だけ。
    expect(view(ALICE).data.mine.foods).toEqual(FOODS)
    // 公開する会でも、一覧には食事のことを入れない。
    for (const r of view().data.responses) expect('foods' in r).toBe(false)
    expect(JSON.stringify(view(ALICE).data.responses)).not.toContain('えび')
    expect(JSON.stringify(view(ALICE).data.responses)).not.toContain('ピーマン')
    expect(JSON.stringify(view().data)).not.toContain('刺身')
  })

  test('他人の編集用の鍵では、本人の分も返さない', () => {
    vote(ALICE, { foods: FOODS })
    expect(view({ ...ALICE, editToken: BOB.editToken }).data.mine).toBeNull()
  })

  test('保存できる版だという印を返す', () => {
    expect(view().data.acceptsFoods).toBe(true)
  })

  test('書き直すと上書きされ、行は増えない', () => {
    vote(ALICE, { foods: FOODS })
    vote(ALICE, { foods: { allergies: null, dislikes: '', wants: 'そば' } })
    expect(ownerView()).toHaveLength(1)
    expect(ownerView()[0].foods).toEqual({ allergies: null, dislikes: '', wants: 'そば' })
  })

  test('食事のことを送らない前の画面から書き直されても、保存してある内容は消えない', () => {
    vote(ALICE, { foods: FOODS })
    expect(vote(ALICE, { answers: ['maybe', 'yes'] }).ok).toBe(true)
    expect(ownerView()[0].answers).toEqual(['maybe', 'yes'])
    expect(ownerView()[0].foods).toEqual(FOODS)
    // 今の画面は、何も答えていないことも送る。そのときは、消える。
    vote(ALICE, { foods: { allergies: null, dislikes: '', wants: '' } })
    expect(ownerView()[0].foods).toBeNull()
  })

  test('前の画面から書き直しても、まだ食事のことがない行はそのまま空', () => {
    vote(ALICE)
    vote(ALICE, { answers: ['no', 'no'] })
    expect(ownerView()[0].foods).toBeNull()
  })

  test('何も答えていなければ保存せず、null (答えていない) として返す', () => {
    vote(ALICE, { foods: { allergies: null, dislikes: ' ', wants: '' } })
    expect(ownerView()[0].foods).toBeNull()
    expect(foodsInSheet().at(-1)).toBe('')
  })

  test('前の画面が食事のことを送らなくても、回答は保存され、null になる', () => {
    expect(vote(ALICE).ok).toBe(true)
    expect(ownerView()[0].foods).toBeNull()
    expect(view(ALICE).data.mine.foods).toBeNull()
  })

  test('前の版で作った行 (食事のことの列がない) も読める', () => {
    vote(ALICE)
    const row = gas.sheets.get('responses')!.rows.at(-1)!
    row.length = 6
    expect(ownerView()[0].foods).toBeNull()
  })

  test('壊れた値や手で書き換えた値は、安全な形に直して返す', () => {
    vote(ALICE, { foods: FOODS })
    const row = gas.sheets.get('responses')!.rows.at(-1)!
    row[7] = JSON.stringify({ allergies: ['えび', 'ひみつ', 'えび'], dislikes: 5, wants: 'a'.repeat(300) })
    expect(ownerView()[0].foods).toEqual({ allergies: ['えび'], dislikes: '', wants: 'a'.repeat(100) })
    row[7] = '{こわれた'
    expect(ownerView()[0].foods).toBeNull()
    row[7] = '[1]'
    expect(ownerView()[0].foods).toBeNull()
  })

  test('見出しを書き足す', () => {
    vote(ALICE, { foods: FOODS })
    expect(gas.sheets.get('responses')!.rows[0][7]).toBe('foods')
  })

  test.each([
    ['選択肢にないアレルギー', { allergies: ['ひみつ'], dislikes: '', wants: '' }],
    ['アレルギーの重複', { allergies: ['えび', 'えび'], dislikes: '', wants: '' }],
    ['アレルギーが配列でない', { allergies: 'えび', dislikes: '', wants: '' }],
    ['アレルギーの項目がない', { dislikes: '', wants: '' }],
    ['長すぎる苦手な食べ物', { allergies: null, dislikes: 'あ'.repeat(101), wants: '' }],
    ['長すぎる食べたいもの', { allergies: null, dislikes: '', wants: 'あ'.repeat(101) }],
    ['改行を含む文', { allergies: null, dislikes: 'a\nb', wants: '' }],
    ['文でない値', { allergies: null, dislikes: 1, wants: '' }],
    ['配列', []],
    ['文字列', 'えび'],
  ])('形の違う値は拒否する: %s', (_name, foods) => {
    expect(vote(ALICE, { foods })).toEqual({ ok: false, error: 'invalid_request' })
    expect(ownerView()).toHaveLength(0)
  })

  test('100 文字までの文と、= で始まる文は受け付け、数式にならない形で保存する', () => {
    const foods = { allergies: null, dislikes: '=SUM(A1)', wants: 'あ'.repeat(100) }
    expect(vote(ALICE, { foods }).ok).toBe(true)
    expect(ownerView()[0].foods).toEqual(foods)
    expect(String(foodsInSheet().at(-1)).startsWith('{')).toBe(true)
  })

  test('候補日を変えても、食事のことは消えない', () => {
    vote(ALICE, { foods: FOODS })
    call('updateEvent', { ownerKey: KEY, eventId: EVENT, title: '忘年会', dates: ['12/18', '12/20'], previousDates: ['12/18', '12/19'] })
    expect(ownerView()[0].foods).toEqual(FOODS)
  })
})

describe('別の端末につなぐ合言葉', () => {
  const makeCode = () => call('createConnectCode', { ownerKey: KEY }).data.code as string
  const redeem = (code: unknown) => call('redeemConnectCode', { code })

  test('合言葉と引き換えに幹事の鍵がもらえ、同じ合言葉は 2 回使えない', () => {
    const code = makeCode()
    expect(code).toMatch(/^[0-9a-f]{64}$/)
    expect(redeem(code)).toEqual({ ok: true, data: { ownerKey: KEY } })
    expect(redeem(code)).toEqual({ ok: false, error: 'invalid_code' })
  })

  test('10 分たつと使えない', () => {
    const code = makeCode()
    gas.advanceTime(10 * 60 * 1000 + 1)
    expect(redeem(code).error).toBe('invalid_code')
  })

  test('10 分以内なら使える', () => {
    const code = makeCode()
    gas.advanceTime(10 * 60 * 1000 - 1000)
    expect(redeem(code).data.ownerKey).toBe(KEY)
  })

  test('鍵を作り直したあとは、前に出した合言葉は使えない', () => {
    const code = makeCode()
    gas.properties.set('OWNER_KEY', 'b'.repeat(64))
    expect(redeem(code).error).toBe('invalid_code')
  })

  test('有効な合言葉は 5 つまでで、超えると古いものから使えなくなる', () => {
    const codes = Array.from({ length: 6 }, (_, i) => {
      gas.advanceTime(1000 * (i + 1))
      return makeCode()
    })
    expect(redeem(codes[0]).error).toBe('invalid_code')
    for (const code of codes.slice(1)) expect(redeem(code).data.ownerKey).toBe(KEY)
  })

  test.each([undefined, '', 'x', 'c'.repeat(64), 'C'.repeat(64), 123, {}])(
    '知らない合言葉や形の違う値では、鍵を返さない: %j',
    (code) => {
      makeCode()
      expect(redeem(code)).toEqual({ ok: false, error: 'invalid_code' })
    },
  )

  describe('connectCodeStatus (つながったかの確認)', () => {
    const status = (code: unknown) => call('connectCodeStatus', { ownerKey: KEY, code })

    test('使われる前は waiting、使われたあとは used', () => {
      const code = makeCode()
      expect(status(code)).toEqual({ ok: true, data: { status: 'waiting' } })
      redeem(code)
      expect(status(code)).toEqual({ ok: true, data: { status: 'used' } })
    })

    test('使われた合言葉は、期限が切れるまで残っても、もう一度は使えない', () => {
      const code = makeCode()
      redeem(code)
      expect(redeem(code)).toEqual({ ok: false, error: 'invalid_code' })
      expect(status(code).data.status).toBe('used')
    })

    test('期限切れ、鍵の作り直し、知らない合言葉は gone', () => {
      const old = makeCode()
      gas.advanceTime(10 * 60 * 1000 + 1)
      expect(status(old).data.status).toBe('gone')
      expect(status('c'.repeat(64)).data.status).toBe('gone')
    })

    test.each([undefined, '', 'x', 123, {}])('形の違う値は拒否する: %j', (code) => {
      expect(status(code)).toEqual({ ok: false, error: 'invalid_request' })
    })

    test('使った合言葉も、有効な 5 つに数える', () => {
      const codes = Array.from({ length: 5 }, () => makeCode())
      redeem(codes[0])
      makeCode()
      expect(status(codes[0]).data.status).toBe('gone')
    })
  })

  test('合言葉そのものは保存しない (ハッシュだけ)', () => {
    const code = makeCode()
    expect([...gas.properties.values()].join('')).not.toContain(code)
  })

  test('合言葉の作成と引き換えは、ロックの中で動く (同時に使っても 1 回だけ)', () => {
    gas.lockedActions.length = 0
    redeem(makeCode())
    expect(gas.lockedActions).toEqual(['createConnectCode', 'redeemConnectCode'])
  })
})
