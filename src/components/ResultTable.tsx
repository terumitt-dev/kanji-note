import type { ReactNode } from 'react'
import type { Answer, VoteResponse } from '../api.ts'

export const MARKS: Record<Answer, string> = { yes: '○', maybe: '△', no: '×' }

export function ResultTable({
  dates,
  responses,
  action,
}: {
  dates: string[]
  responses: VoteResponse[]
  action?: (response: VoteResponse) => ReactNode
}) {
  if (responses.length === 0) return <p className="text-sm">まだ回答はありません。</p>
  const count = (index: number, answer: Answer) => responses.filter((r) => r.answers[index] === answer).length
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-center text-sm whitespace-nowrap">
        <thead>
          <tr className="border-b border-stone-300">
            <th className="p-2 text-left">名前</th>
            {dates.map((date, i) => (
              <th key={i} className="p-2">
                {date}
              </th>
            ))}
            {action && <th />}
          </tr>
        </thead>
        <tbody>
          {responses.map((r) => (
            <tr key={r.responseId} className="border-b border-stone-100">
              <td className="p-2 text-left">{r.name}</td>
              {dates.map((_, i) => (
                <td key={i} className="p-2 text-lg">
                  {MARKS[r.answers[i]]}
                </td>
              ))}
              {action && <td className="p-2">{action(r)}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {(['yes', 'maybe', 'no'] as const).map((answer) => (
            <tr key={answer}>
              <th className="p-1 text-left">{MARKS[answer]} の数</th>
              {dates.map((_, i) => (
                <td key={i}>{count(i, answer)}</td>
              ))}
              {action && <td />}
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  )
}
