import { useCallback, useEffect } from 'hono/jsx/dom'
import { useState } from '../state.ts'
import { callGas } from '../api.ts'
import { BudgetSelect } from '../components/BudgetSelect.tsx'
import { CopyField } from '../components/CopyField.tsx'
import { DecisionMessage } from '../components/DecisionMessage.tsx'
import { ResultTable } from '../components/ResultTable.tsx'
import { Button, Card, ErrorText } from '../components/ui.tsx'
import { eventHash } from '../route.ts'
import { loadOwner } from '../storage.ts'
import { useAsyncAction } from '../useAsyncAction.ts'

type Loaded = Awaited<ReturnType<typeof callGas<'getEventAsOwner'>>>

export function Admin({ gasId, eventId }: { gasId: string; eventId: string }) {
  const [data, setData] = useState<Loaded | null>(null)
  const { busy, error, run } = useAsyncAction()
  // 鍵は、設定した接続先と一致するときだけ使う。別の送り先には送らない。
  const owner = loadOwner()
  const ownerKey = owner?.gasId === gasId ? owner.ownerKey : null

  const load = useCallback(async () => {
    if (!ownerKey) return
    setData(await callGas(gasId, 'getEventAsOwner', { ownerKey, eventId }))
  }, [gasId, eventId, ownerKey])

  useEffect(() => {
    run(load)
    // 初回と、開く会が変わったときだけ読み込む。
  }, [load])

  if (!ownerKey) {
    return (
      <p>
        この端末には、この会の幹事の設定がありません。<a className="underline" href="#/">幹事の画面</a>
        で接続してください。
      </p>
    )
  }

  const change = (task: () => Promise<unknown>) =>
    run(async () => {
      await task()
      await load()
    })

  const shareUrl = `${location.origin}${location.pathname}${eventHash('vote', gasId, eventId)}`

  return (
    <>
      <a className="text-sm underline" href="#/">
        ← 幹事の画面に戻る
      </a>
      {data && (
        <>
          <h2 className="text-xl font-bold">{data.event.title}</h2>
          <Card title="お一人の予定金額">
            {data.event.budget === undefined ? (
              <p role="alert" className="text-sm text-red-700">
                Apps Script が古いため、金額を保存できません。マニュアルの「コードを更新するとき」の手順で更新してください。
              </p>
            ) : (
              <>
                <BudgetSelect
                  value={data.event.budget}
                  disabled={busy}
                  onChange={(budget) => change(() => callGas(gasId, 'setBudget', { ownerKey, eventId, budget }))}
                />
                <p className="text-sm">選ぶと、すぐに保存されます。参加者の画面にも表示されます。</p>
              </>
            )}
          </Card>
          <a className="block underline" href={eventHash('money', gasId, eventId)}>
            💰 この会の集金へ
          </a>
          <Card title="招待状">
            <CopyField label="参加者に配る URL" value={shareUrl} />
          </Card>
          <Card title={data.event.closed ? '回答 (締め切り)' : '回答 (受付中)'}>
            <ResultTable
              dates={data.event.dates}
              responses={data.responses}
              action={(r) => (
                <Button
                  variant="sub"
                  disabled={busy}
                  onClick={() => {
                    if (!confirm(`${r.name} の回答を削除しますか？`)) return
                    change(() => callGas(gasId, 'deleteResponse', { ownerKey, eventId, responseId: r.responseId }))
                  }}
                >
                  削除
                </Button>
              )}
            />
          </Card>
          <Button
            variant="sub"
            disabled={busy}
            onClick={() => change(() => callGas(gasId, 'setClosed', { ownerKey, eventId, closed: !data.event.closed }))}
          >
            {data.event.closed ? '受付を再開する' : '受付を締め切る'}
          </Button>
          <DecisionMessage key={eventId} title={data.event.title} dates={data.event.dates} budget={data.event.budget} />
        </>
      )}
      <Button variant="sub" disabled={busy} onClick={() => run(load)}>
        {busy ? '通信中…' : '最新の状態にする'}
      </Button>
      <ErrorText message={error} />
    </>
  )
}
