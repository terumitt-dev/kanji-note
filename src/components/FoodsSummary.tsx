import { useState } from '../state.ts'
import { foodsMessage, type FoodsSummary as Summary } from '../foods.ts'
import { Button, Card } from './ui.tsx'

/** 会を作った人の画面に出す、全員分の食事のことと、お店に伝える文のコピー。 */
export function FoodsSummary({ title, summary }: { title: string; summary: Summary }) {
  const [status, setStatus] = useState('')
  const empty =
    summary.allergies.length + summary.none.length + summary.dislikes.length + summary.wants.length === 0

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(foodsMessage(title, summary))
      setStatus('コピーしました')
    } catch {
      setStatus('コピーできませんでした')
    }
  }

  return (
    <Card title="食事のこと">
      {empty ? (
        <p className="text-sm">まだ、食事のことを答えた人はいません。</p>
      ) : (
        <div className="space-y-3 text-sm">
          {summary.allergies.length > 0 && (
            <div>
              <h3 className="font-bold">アレルギー</h3>
              <ul className="space-y-1">
                {summary.allergies.map((a) => (
                  <li key={a.item} className="break-all">
                    <span className="font-bold">{a.item}</span>：{a.names.join('、')} ({a.names.length}人)
                  </li>
                ))}
              </ul>
            </div>
          )}
          {summary.none.length > 0 && <p className="break-all">アレルギーなし：{summary.none.join('、')}</p>}
          {summary.dislikes.length > 0 && (
            <div>
              <h3 className="font-bold">その他のアレルギー・苦手な食べ物</h3>
              <ul className="space-y-1">
                {summary.dislikes.map((d, i) => (
                  <li key={i} className="break-all">
                    {d.name}：{d.text}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {summary.wants.length > 0 && (
            <div>
              <h3 className="font-bold">食べたいもの</h3>
              <ul className="space-y-1">
                {summary.wants.map((w, i) => (
                  <li key={i} className="break-all">
                    {w.name}：{w.text}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
      {summary.unanswered.length > 0 && (
        <p className="text-sm break-all">アレルギーは未回答：{summary.unanswered.join('、')}</p>
      )}
      <p className="text-sm">参加者が自分で答えた内容です。お店には、必ず直接確認してください。</p>
      {!empty && (
        <>
          <Button variant="sub" onClick={copy}>
            お店に伝える文をコピー
          </Button>
          <span role="status" className="ml-2 text-sm">
            {status}
          </span>
        </>
      )}
    </Card>
  )
}
