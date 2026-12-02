// @vitest-environment jsdom
/** @jsxImportSource hono/jsx/dom */
import { render, useState as honoUseState } from 'hono/jsx/dom'
import { afterEach, expect, test } from 'vitest'
import { useState } from '../src/state.ts'

// 画面が消えたあとに状態を更新しても、消えた画面が復活しないこと。
// hono/jsx/dom は、消えた部品の最初の更新だけを無視し、2 回目以降は画面を描き直してしまう。

const tick = () => new Promise((resolve) => setTimeout(resolve, 20))
const container = document.createElement('div')
document.body.append(container)
afterEach(() => container.replaceChildren())

type Setters = { setText: (value: string | ((previous: string) => string)) => void; setBusy: (value: boolean) => void }

function mount(useStateHook: typeof useState) {
  const pages: Record<string, Setters> = {}
  let goto: (page: string) => void = () => {}

  function Page({ id }: { id: string }) {
    const [text, setText] = useStateHook('初期')
    const [busy, setBusy] = useStateHook(false)
    pages[id] = { setText, setBusy }
    return (
      <section>
        <p>
          {id}:{text}:{busy ? '通信中' : '待機'}
        </p>
        <input aria-label={id} />
      </section>
    )
  }

  function App() {
    const [page, setPage] = honoUseState('a')
    goto = setPage
    // 複数の要素を返す部品ではなく、実際の画面と同じく、後ろに別の要素がある形にする。
    return (
      <main>
        <div>{page === 'a' ? <Page key="a" id="a" /> : <Page key="b" id="b" />}</div>
        <footer>下部</footer>
      </main>
    )
  }

  render(<App />, container)
  return { pages, goto: (page: string) => goto(page) }
}

test('消えた画面の状態を、あとから更新しても、画面は復活しない', async () => {
  const { pages, goto } = mount(useState)
  await tick()
  expect(container.textContent).toContain('a:初期')

  goto('b')
  await tick()
  expect(container.textContent).not.toContain('a:')
  expect(container.textContent).toContain('b:初期')

  // 通信が終わったあとの更新を、何回か行う (読み込み結果、通信中の解除など)
  pages.a.setText('通信の結果')
  await tick()
  pages.a.setBusy(true)
  await tick()
  pages.a.setBusy(false)
  await tick()
  pages.a.setText('さらに更新')
  await tick()

  expect(container.querySelectorAll('section')).toHaveLength(1)
  expect(container.textContent).not.toContain('a:')
  expect(container.textContent).toContain('b:初期')
})

test('表示中の画面の状態は、これまでどおり更新できる', async () => {
  const { pages } = mount(useState)
  await tick()
  pages.a.setText('更新')
  await tick()
  pages.a.setBusy(true)
  await tick()
  expect(container.textContent).toContain('a:更新:通信中')
  pages.a.setText((previous: string) => `${previous}+`)
  await tick()
  expect(container.textContent).toContain('a:更新+:通信中')
})
