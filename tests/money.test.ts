import { describe, expect, test } from 'vitest'
import { collectionMessage, type Member, type Money, parseYen, sanitizeMoney, shares, splitNames, summarize, type Weight } from '../src/money.ts'

const member = (name: string, weight: Weight = 'normal', paid: number | null = null): Member => ({ id: name, name, weight, paid })
const money = (total: number, members: Member[], roundUnit = 500): Money => ({ total, roundUnit, members })

describe('割り勘', () => {
  test('多め 1.5 : 普通 1 : 少なめ 0.5 で分ける', () => {
    const m = money(30000, [member('a', 'more'), member('b'), member('c', 'less')], 100)
    expect(shares(m)).toEqual({ more: 15000, normal: 10000, less: 5000 })
    expect(summarize(m).surplus).toBe(0)
  })

  test('割り切れないときは切り上げて、余りを出す', () => {
    const m = money(10000, [member('a'), member('b'), member('c')])
    expect(shares(m).normal).toBe(3500)
    expect(summarize(m)).toMatchObject({ collect: 10500, surplus: 500, remaining: 10500, unpaidCount: 3 })
  })

  test('どの組み合わせでも、集める合計は会計の金額以上になる', () => {
    for (const total of [1, 999, 32000, 33333, 10_000_000]) {
      for (const unit of [100, 500, 1000]) {
        const m = money(total, [member('a', 'more'), member('b'), member('c'), member('d', 'less')], unit)
        expect(summarize(m).collect).toBeGreaterThanOrEqual(total)
        for (const amount of Object.values(shares(m))) expect(amount % unit).toBe(0)
      }
    }
  })

  test('人がいなければ 0', () => {
    expect(shares(money(5000, []))).toEqual({ more: 0, normal: 0, less: 0 })
  })
})

describe('支払い', () => {
  test('支払ったあとで金額が上がると、差額を残りに数える', () => {
    const m = money(12000, [member('a', 'normal', 5000), member('b')])
    expect(summarize(m)).toMatchObject({ remaining: 7000, unpaidCount: 2, refund: 0, received: 5000 })
  })

  test('金額が下がると、返す額を出す。他の人の残りとは相殺しない', () => {
    const m = money(8000, [member('a', 'normal', 5000), member('b')])
    expect(summarize(m)).toMatchObject({ remaining: 4000, unpaidCount: 1, refund: 1000 })
  })
})

describe('連絡文', () => {
  const m = money(10000, [member('たろう', 'normal', 5000), member('はなこ')])

  test('名前を載せる版は、支払い状況と残りを出す', () => {
    expect(collectionMessage('忘年会', m, true)).toBe(
      '【忘年会の集金】\nたろう：5,000円 ✅\nはなこ：5,000円\n未払いは1人、残り5,000円です',
    )
  })

  test('名前を載せない版には、名前も支払い状況も入らない', () => {
    const text = collectionMessage('忘年会', m, false)
    expect(text).toBe('【忘年会の集金】\n普通：5,000円\nよろしくお願いします！')
    expect(text).not.toMatch(/たろう|はなこ|未払い/)
  })

  test('差額があるときは、あと払う額やお返しを書く', () => {
    expect(collectionMessage('会', money(12000, [member('a', 'normal', 5000), member('b', 'normal', 7000)]), true)).toContain(
      'a：6,000円 (受け取り済み 5,000円、あと 1,000円)\nb：6,000円 ✅ (1,000円お返しします)',
    )
  })
})

test('金額は、全角の数字やカンマ、「円」が混ざっても読み取り、上限で止める', () => {
  expect([parseYen('３２，０００円'), parseYen('32,000'), parseYen(''), parseYen('999999999')]).toEqual([32000, 32000, 0, 10_000_000])
})

test('名前は改行や読点で分け、空は除き、20 文字までにする', () => {
  expect(splitNames('部長\nたろう、はなこ, じろう，\n\n')).toEqual(['部長', 'たろう', 'はなこ', 'じろう'])
  expect(splitNames('あ'.repeat(30))[0]).toHaveLength(20)
})

describe('保存されていた内容の確認', () => {
  test('正しい内容はそのまま読める', () => {
    const m = money(5000, [member('a', 'more', 3000), { ...member('b'), responseId: 'r1' }], 100)
    expect(sanitizeMoney(JSON.parse(JSON.stringify(m)))).toEqual(m)
  })

  test.each([null, 1, 'x', [], {}, { members: 'x' }])('形が違えば空にする: %j', (value) => {
    expect(sanitizeMoney(value)).toEqual({ total: 0, roundUnit: 500, members: [] })
  })

  test('壊れた金額や区分は、計算を崩さない値にする', () => {
    const result = sanitizeMoney({
      total: 'たくさん',
      roundUnit: 0,
      members: [
        null,
        { id: 'a', name: 'a', weight: 'toString', paid: 0 },
        { id: 'b', weight: 'normal' },
        { id: 'c', name: 'c', weight: 'less', paid: -1 },
      ],
    })
    expect(result).toEqual({ total: 0, roundUnit: 500, members: [member('c', 'less')] })
    expect(shares(result)).toEqual({ more: 0, normal: 0, less: 0 })
  })
})
