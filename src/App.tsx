import { Admin } from './pages/Admin.tsx'
import { Home } from './pages/Home.tsx'
import { Vote } from './pages/Vote.tsx'
import { useRoute } from './route.ts'

export function App() {
  const route = useRoute()
  return (
    <main className="mx-auto max-w-xl space-y-4 p-4">
      <h1 className="text-2xl font-bold">幹事ノート</h1>
      {route.page === 'home' ? (
        <Home />
      ) : route.page === 'vote' ? (
        // key により、別の会を開いたときに前の入力が残らない。
        <Vote key={`${route.gasId}:${route.eventId}`} gasId={route.gasId} eventId={route.eventId} />
      ) : (
        <Admin key={`${route.gasId}:${route.eventId}`} gasId={route.gasId} eventId={route.eventId} />
      )}
    </main>
  )
}
