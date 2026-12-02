import { useState } from 'hono/jsx/dom'
import { decisionMessage } from '../decision.ts'
import { inputValue } from '../events.ts'
import { Button, Card } from './ui.tsx'

/** 開催日を選んで、決まったことを知らせる連絡文をコピーする。選んだ日はどこにも保存しない。 */
export function DecisionMessage({ title, dates, budget }: { title: string; dates: string[]; budget?: number | null }) {
  const [index, setIndex] = useState('')
  const [status, setStatus] = useState('')
  const date = index === '' ? undefined : dates[Number(index)]
  const message = date === undefined ? '' : decisionMessage(title, date, budget)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message)
      setStatus('コピーしました')
    } catch {
      setStatus('コピーできませんでした。長押しで選択してください')
    }
  }

  return (
    <Card title="決まった日を知らせる">
      <label className="flex items-center justify-between gap-2 text-sm">
        開催日
        <select
          value={index}
          onChange={(e) => {
            setIndex(inputValue(e))
            setStatus('')
          }}
        >
          <option value="">選んでください</option>
          {dates.map((d, i) => (
            <option key={i} value={String(i)}>
              {d}
            </option>
          ))}
        </select>
      </label>
      {date === undefined ? (
        <p className="text-sm">日を選ぶと、参加者に送る連絡文ができます。選んだ日は保存しません。</p>
      ) : (
        <>
          <textarea aria-label="決まった日の連絡文" readOnly rows={message.split('\n').length + 1} value={message} />
          <p className="text-sm">招待状を送ったのと同じ場所 (LINE、メールなど) に貼って送ってください。</p>
          <Button variant="sub" onClick={copy}>
            コピー
          </Button>
          <span role="status" className="ml-2 text-sm">
            {status}
          </span>
        </>
      )}
    </Card>
  )
}
