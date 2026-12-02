import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

// 参加者は会を作った人を「幹事」と呼ぶとは限らないので、参加者も開く画面では使わない。
test('参加者も開く画面の文に「幹事」を使わない', () => {
  for (const file of ['../src/pages/Vote.tsx', '../src/pages/About.tsx']) {
    expect(readFileSync(new URL(file, import.meta.url), 'utf8')).not.toContain('幹事')
  }
})
