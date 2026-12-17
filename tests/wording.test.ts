import { readFileSync } from 'node:fs'
import { expect, test } from 'vitest'

// 参加者は会を作った人を「幹事」と呼ぶとは限らないので、参加者も開く画面では使わない。
test('参加者も開く画面の文に「幹事」を使わない', () => {
  for (const file of ['../src/pages/Vote.tsx', '../src/pages/About.tsx', '../src/components/FoodsForm.tsx']) {
    expect(readFileSync(new URL(file, import.meta.url), 'utf8')).not.toContain('幹事')
  }
})

// ○△× は冷たく感じるという声があったので、回答は「OK・調整中・ごめん」と呼ぶ。画面に記号を戻さない。
test('画面の文で、回答を ○△ の記号で呼ばない', () => {
  const files = [
    '../src/components/ResultTable.tsx',
    '../src/pages/Vote.tsx',
    '../src/pages/Admin.tsx',
    '../src/pages/Money.tsx',
    '../src/pages/About.tsx',
  ]
  for (const file of files) {
    const text = readFileSync(new URL(file, import.meta.url), 'utf8')
    expect(text).not.toMatch(/[○△]/)
  }
})
