import { beforeEach, describe, expect, test } from 'vitest'
import { createFakeGas } from '../mock/fakeGas.js'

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
  const ownerActions = ['verifyOwner', 'createEvent', 'setClosed', 'deleteResponse', 'getEventAsOwner']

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
      { responseId: ALICE.responseId, name: 'たろう', answers: ['no', 'maybe'] },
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
