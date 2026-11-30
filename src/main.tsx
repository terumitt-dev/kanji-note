import { StrictMode } from 'hono/jsx/dom'
import { createRoot } from 'hono/jsx/dom/client'
import { App } from './App.tsx'
import './index.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
