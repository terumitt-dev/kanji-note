import { Admin } from './pages/Admin.tsx'
import { Home } from './pages/Home.tsx'
import { Money } from './pages/Money.tsx'
import { Vote } from './pages/Vote.tsx'
import { type Route, useRoute } from './route.ts'

const EVENT_PAGES = { vote: Vote, admin: Admin, money: Money }

function EventPage({ page, gasId, eventId }: Exclude<Route, { page: 'home' }>) {
  const Page = EVENT_PAGES[page]
  return <Page gasId={gasId} eventId={eventId} />
}

export function App() {
  const route = useRoute()
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-2xl font-bold">幹事ノート</h1>
      {route.page === 'home' ? (
        <Home />
      ) : (
        // key により、別の会を開いたときに前の入力が残らない。
        <EventPage key={`${route.page}:${route.gasId}:${route.eventId}`} {...route} />
      )}
    </main>
  )
}
