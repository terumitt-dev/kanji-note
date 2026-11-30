import { useState } from 'hono/jsx/dom'
import { Button } from './ui.tsx'

export function CopyField({ label, value }: { label: string; value: string }) {
  const [status, setStatus] = useState('')
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setStatus('コピーしました')
    } catch {
      setStatus('コピーできませんでした。長押しで選択してください')
    }
  }
  return (
    <div className="space-y-2">
      <label className="block text-sm">
        {label}
        <input readOnly value={value} onFocus={(e) => (e.target as HTMLInputElement).select()} />
      </label>
      <Button variant="sub" onClick={copy}>
        コピー
      </Button>
      <span role="status" className="ml-2 text-sm">
        {status}
      </span>
    </div>
  )
}
