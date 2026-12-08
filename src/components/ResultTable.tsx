import type { Child } from 'hono/jsx/dom'
import type { Answer, VoteResponse } from '../api.ts'

/** 回答の呼び方。丸・三角・バツの記号は冷たく感じるという声があったので、短い言葉にしている。保存する値は yes / maybe / no のまま。 */
export const MARKS: Record<Answer, string> = { yes: 'OK', maybe: '調整中', no: 'ごめん' }

export function ResultTable({
  dates,
  responses,
  action,
}: {
  dates: string[]
  responses: VoteResponse[]
  action?: (response: VoteResponse) => Child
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
          </tr>
        </thead>
        <tbody>
          {responses.map((r) => (
            <tr key={r.responseId} className="border-b border-stone-100">
              <td className="p-2 text-left">
                {/* 長い名前は折り返し、操作のボタンは名前の下に置く。右端の列だと画面の外に出るため。 */}
                <div className="w-max max-w-28 break-all whitespace-normal">{r.name}</div>
                {action && <div className="mt-1">{action(r)}</div>}
              </td>
              {dates.map((_, i) => {
                // あとから足した候補日には、回答し直すまで印がない。
                const answer = r.answers[i]
                return (
                  <td key={i} className="p-2">
                    {answer ? MARKS[answer] : <span aria-label="未回答">−</span>}
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
        <tfoot>
          {(['yes', 'maybe', 'no'] as const).map((answer) => (
            <tr key={answer}>
              {/* 「調整中 の数」は長いので、空白の所でだけ折り返す (スマホの幅で表が右にはみ出さないように)。 */}
              <th className="p-1 text-left break-keep whitespace-normal">{MARKS[answer]} の数</th>
              {dates.map((_, i) => (
                <td key={i}>{count(i, answer)}</td>
              ))}
            </tr>
          ))}
        </tfoot>
      </table>
    </div>
  )
}
