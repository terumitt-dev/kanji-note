import { expect, test } from 'vitest'
import { decisionMessage } from '../src/decision.ts'

test('決まった日と予定金額を載せる', () => {
  expect(decisionMessage('忘年会', '12/18(金) 19:00', 5000)).toBe(
    '【忘年会】\n日程が決まりました！\n日時：12/18(金) 19:00\nお一人：5,000円くらい（予定）\nよろしくお願いします！',
  )
})

test('予定金額が未定なら、金額の行を入れない', () => {
  for (const budget of [null, undefined]) {
    expect(decisionMessage('忘年会', '12/18(金)', budget)).toBe('【忘年会】\n日程が決まりました！\n日時：12/18(金)\nよろしくお願いします！')
  }
})

// 参加者に送る文なので、参加者向けの画面と同じく「幹事」を使わない。どこに貼るかも決めつけない。
test('連絡文に「幹事」や特定のアプリの名前を入れない', () => {
  const text = decisionMessage('会', '1/1(金)', 3000)
  expect(text).not.toMatch(/幹事|LINE|メール/)
})
