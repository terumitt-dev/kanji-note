import { About } from './pages/About.tsx'
import { Admin } from './pages/Admin.tsx'
import { Home } from './pages/Home.tsx'
import { Money } from './pages/Money.tsx'
import { Vote } from './pages/Vote.tsx'
import { type Route, useRoute } from './route.ts'

const EVENT_PAGES = { vote: Vote, admin: Admin, money: Money }

function EventPage({ page, gasId, eventId }: Extract<Route, { eventId: string }>) {
  const Page = EVENT_PAGES[page]
  return <Page gasId={gasId} eventId={eventId} />
}

export function App() {
  const route = useRoute()
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-2xl font-bold">幹事ノート</h1>
      {/*
        ページは必ず div で包む。hono/jsx/dom (4.13.23) は、複数の要素を返す部品の後ろに別の要素があると、
        更新のたびに中の要素を入れ直し、入力欄からカーソルが外れる (1 文字しか入力できない)。
      */}
      <div className="space-y-4">
        {route.page === 'home' ? (
          <Home />
        ) : route.page === 'about' ? (
          <About />
        ) : (
          // key により、別の会を開いたときに前の入力が残らない。
          <EventPage key={`${route.page}:${route.gasId}:${route.eventId}`} {...route} />
        )}
      </div>
      {route.page !== 'about' && (
        <footer className="pt-6 text-center text-sm">
          <a className="inline-block min-h-11 px-2 py-3 underline" href="#/about">
            このアプリとデータについて
          </a>
        </footer>
      )}
    </main>
  )
}
