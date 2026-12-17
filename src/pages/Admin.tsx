import { useCallback, useEffect } from 'hono/jsx/dom'
import { useState } from '../state.ts'
import { groupAltDates } from '../altDates.ts'
import { callGas, GasError } from '../api.ts'
import { summarizeFoods } from '../foods.ts'
import { MAX_DATES, toIsoDate } from '../calendar.ts'
import { AltDateList } from '../components/AltDateList.tsx'
import { BudgetSelect } from '../components/BudgetSelect.tsx'
import { CopyField } from '../components/CopyField.tsx'
import { FoodsSummary } from '../components/FoodsSummary.tsx'
import { DecisionMessage } from '../components/DecisionMessage.tsx'
import { EditEvent } from '../components/EditEvent.tsx'
import { ResultTable } from '../components/ResultTable.tsx'
import { Button, Card, ErrorText } from '../components/ui.tsx'
import { eventHash } from '../route.ts'
import { forgetEvent, loadOwner, rememberEvent, removeMoney } from '../storage.ts'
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
    const loaded = await callGas(gasId, 'getEventAsOwner', { ownerKey, eventId })
    // 集金の画面は、この控えから会の名前を出す。ほかの端末で名前を変えた場合も、ここでそろえる。
    rememberEvent({ gasId, eventId, title: loaded.event.title })
    setData(loaded)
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

  /** 失敗したら例外を投げる。エラーは、入力欄の近くに出すため、変更の画面で表示する。 */
  const saveEdit = async (title: string, dates: string[], previousDates: string[]) => {
    await callGas(gasId, 'updateEvent', { ownerKey, eventId, title, dates, previousDates })
    run(load)
  }

  /** × の人が選んだ都合の良い日を、候補日の最後に足す。回答は Apps Script が候補日の文字で対応させる。 */
  const addCandidate = (event: Loaded['event'], label: string) => {
    const message = `「${label}」を候補日に足しますか？\nこの日は全員が未回答 (−) になります。参加者に招待状の URL から答え直してもらってください。`
    if (!confirm(message)) return
    run(async () => {
      try {
        await callGas(gasId, 'updateEvent', {
          ownerKey,
          eventId,
          title: event.title,
          dates: [...event.dates, label],
          previousDates: event.dates,
        })
      } catch (e) {
        // 「やめる」を案内する文は、この操作には合わないので、読み直してから別の文にする。
        if (!(e instanceof GasError && e.code === 'dates_changed')) throw e
        await load()
        throw new Error('別の端末で候補日が変わっていたので、最新の状態にしました。もう一度確かめてから押してください。')
      }
      await load()
    })
  }

  const deleteEvent = (title: string) => {
    const message = `「${title}」を削除しますか？\n回答もすべて消えます。元に戻せません。\nこの端末の集金データも消えます。`
    if (!confirm(message)) return
    run(async () => {
      try {
        await callGas(gasId, 'deleteEvent', { ownerKey, eventId })
      } catch (e) {
        // ほかの端末で先に消していた場合も、この端末の後片付けをして戻る。
        if (!(e instanceof GasError && e.code === 'not_found')) throw e
      }
      // スプレッドシートからは消えたので、この端末の控えと集金データも消す。
      removeMoney(gasId, eventId)
      forgetEvent(gasId, eventId)
      location.hash = '#/'
    })
  }

  const altGroups = data ? groupAltDates(data.responses, data.event.dates, toIsoDate(new Date())) : []
  // 古い Apps Script は食事のことを返さない (foods の項目がない)。そのときは欄を出さない。
  const showFoods = !!data && data.responses.length > 0 && data.responses.some((r) => r.foods !== undefined)

  return (
    <>
      <a className="text-sm underline" href="#/">
        ← 幹事の画面に戻る
      </a>
      {data && (
        // 入力欄のある部品を含むので div で包む (App.tsx の注意と同じ理由)。
        <div className="space-y-4">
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
          {showFoods && <FoodsSummary title={data.event.title} summary={summarizeFoods(data.responses)} />}
          {altGroups.length > 0 && (
            <Card title="「ごめん」の人の都合の良い日">
              <AltDateList
                groups={altGroups}
                action={(g) => (
                  <Button
                    variant="sub"
                    className="shrink-0"
                    disabled={busy || data.event.dates.length >= MAX_DATES}
                    onClick={() => addCandidate(data.event, g.label)}
                  >
                    候補日に足す
                  </Button>
                )}
              />
              {data.event.dates.length >= MAX_DATES && (
                <p className="text-sm">候補日が {MAX_DATES} 件あるので、これ以上は足せません。</p>
              )}
            </Card>
          )}
          <Button
            variant="sub"
            disabled={busy}
            onClick={() => change(() => callGas(gasId, 'setClosed', { ownerKey, eventId, closed: !data.event.closed }))}
          >
            {data.event.closed ? '受付を再開する' : '受付を締め切る'}
          </Button>
          {/* 候補日が変わったら選び直す。選んだ番号のまま、別の日を指さないように。 */}
          <DecisionMessage
            key={`${eventId}:${JSON.stringify(data.event.dates)}`}
            title={data.event.title}
            dates={data.event.dates}
            budget={data.event.budget}
          />
          <EditEvent
            key={JSON.stringify([data.event.title, data.event.dates])}
            title={data.event.title}
            dates={data.event.dates}
            hasResponses={data.responses.length > 0}
            busy={busy}
            onSave={saveEdit}
          />
          <Button variant="sub" disabled={busy} onClick={() => deleteEvent(data.event.title)}>
            この会を削除する
          </Button>
        </div>
      )}
      <Button variant="sub" disabled={busy} onClick={() => run(load)}>
        {busy ? '通信中…' : '最新の状態にする'}
      </Button>
      <ErrorText message={error} />
    </>
  )
}
