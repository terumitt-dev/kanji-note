import { expect, test } from 'vitest'
import { groupAltDates } from '../src/altDates.ts'

const response = (name: string, altDates: { date: string; time: string }[]) => ({
  responseId: name,
  name,
  answers: ['no' as const],
  altDates,
})

test('同じ日時を選んだ人をまとめ、日時の早い順に並べる', () => {
  const groups = groupAltDates(
    [
      response('たろう', [
        { date: '2026-12-26', time: '19:00' },
        { date: '2026-12-25', time: '' },
      ]),
      response('はなこ', [
        { date: '2026-12-26', time: '19:00' },
        { date: '2026-12-26', time: '18:30' },
      ]),
    ],
    [],
    '2026-12-08',
  )
  expect(groups.map((g) => [g.label, g.names])).toEqual([
    ['12/25(金)', ['たろう']],
    ['12/26(土) 18:30', ['はなこ']],
    ['12/26(土) 19:00', ['たろう', 'はなこ']],
  ])
})

test('もう候補日になった日時と、過ぎた日は出さない', () => {
  const groups = groupAltDates(
    [
      response('たろう', [
        { date: '2026-12-25', time: '19:00' },
        { date: '2026-12-07', time: '' },
        { date: '2026-12-08', time: '' },
      ]),
    ],
    ['12/25(金) 19:00'],
    '2026-12-08',
  )
  expect(groups.map((g) => g.label)).toEqual(['12/8(火)'])
})

test('古い Apps Script の回答 (都合の良い日がない) でも動く', () => {
  expect(groupAltDates([{ responseId: 'a', name: 'たろう', answers: ['no'] }], [], '2026-12-08')).toEqual([])
})

test('候補日が変わって × がなくなった人の日は出さない', () => {
  const r = { ...response('たろう', [{ date: '2026-12-25', time: '' }]), answers: ['yes' as const, '' as const] }
  expect(groupAltDates([r], [], '2026-12-08')).toEqual([])
})
