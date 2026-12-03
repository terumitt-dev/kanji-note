import { useCallback, useEffect } from 'hono/jsx/dom'
import { useState } from '../state.ts'
import { type Answer, callGas } from '../api.ts'
import { budgetLabel } from '../budget.ts'
import { MARKS, ResultTable } from '../components/ResultTable.tsx'
import { Button, Card, ErrorText } from '../components/ui.tsx'
import { randomId } from '../ids.ts'
import { loadEditKey, saveEditKey } from '../storage.ts'
import { useAsyncAction } from '../useAsyncAction.ts'
import { inputValue } from '../events.ts'

// 会の名前を読み込むまでの見出しとタブ名。
const LOADING_TITLE = '日程調整'

type Loaded = Awaited<ReturnType<typeof callGas<'getEvent'>>>

export function Vote({ gasId, eventId }: { gasId: string; eventId: string }) {
  const [data, setData] = useState<Loaded | null>(null)
  const [name, setName] = useState('')
  const [answers, setAnswers] = useState<(Answer | '')[]>([])
  const [sent, setSent] = useState(false)
  const loading = useAsyncAction()
  const sending = useAsyncAction()

  const load = useCallback(async () => {
    const loaded = await callGas(gasId, 'getEvent', { eventId, ...loadEditKey(gasId, eventId) })
    setData(loaded)
    setName(loaded.mine?.name ?? '')
    setAnswers(loaded.mine?.answers ?? loaded.event.dates.map(() => ''))
  }, [gasId, eventId])

  const { run: runLoading } = loading
  useEffect(() => {
    runLoading(load)
    // 初回と、開く会が変わったときだけ読み込む。
  }, [load])

  // 参加者の画面にはアプリの名前を出さず、タブにも会の名前を出す。
  const title = data?.event.title
  useEffect(() => {
    document.title = title ?? LOADING_TITLE
  }, [title])

  if (!data) {
    return (
      <>
        <h1 className="text-2xl font-bold">{LOADING_TITLE}</h1>
        {loading.busy && <p>読み込み中…</p>}
        <ErrorText message={loading.error} />
        {loading.error && <Button onClick={() => loading.run(load)}>もう一度読み込む</Button>}
      </>
    )
  }
  const { event, mine, responses } = data

  const submit = (e: Event) => {
    e.preventDefault()
    setSent(false)
    sending.run(async () => {
      if (answers.some((a) => !a)) throw new Error('すべての候補日に ○△× を選んでください。')
      let key = loadEditKey(gasId, eventId)
      if (!key) {
        key = { responseId: randomId(), editToken: randomId() }
        // 送る前に保存する。送信後の通信が切れても、再送で同じ回答を更新できる。
        // 保存できないまま送ると、直せない回答が送るたびに増えるので中止する。
        if (!saveEditKey(gasId, eventId, key)) {
          throw new Error(
            'このブラウザに保存できないため、送信を中止しました。ブラウザの設定を確認するか、別のブラウザで開いてください。',
          )
        }
      }
      await callGas(gasId, 'submitResponse', {
        eventId,
        ...key,
        name,
        answers: answers as Answer[],
        dates: event.dates,
      })
      setSent(true)
      await load()
    })
  }

  return (
    <>
      <h1 className="text-2xl font-bold">{event.title}</h1>
      {event.budget && <p>💰 お一人 {budgetLabel(event.budget)}（予定）</p>}
      {event.closed ? (
        <p className="rounded-lg bg-stone-200 p-3">受付は締め切りました。また次の宴で！</p>
      ) : (
        <Card title={mine ? '予定、やっぱり変える' : '宴への参上、いつなら？'}>
          <p className="text-sm">
            回答は、この会を作った人の Google スプレッドシートに保存されます。心当たりのない URL では入力しないでください。
            {event.showResponses
              ? '名前と回答は、この URL を知っている人に見えます。'
              : '名前と回答は、この会を作った人にだけ見えます。'}
          </p>
          {mine?.answers.some((a) => !a) && (
            <p role="status" className="rounded-lg bg-amber-100 p-2 text-sm">
              候補日が増えました。新しい日にも ○△× を選んで、「返事を書き直す」を押してください。
            </p>
          )}
          <form onSubmit={submit} className="space-y-3">
            <label className="block text-sm">
              名乗り（ニックネームでOK）
              <input value={name} onChange={(e) => setName(inputValue(e))} maxLength={20} required />
            </label>
            {event.dates.map((date, i) => (
              <fieldset key={i}>
                <legend className="mb-1">{date}</legend>
                <div className="grid grid-cols-3 gap-2">
                  {(['yes', 'maybe', 'no'] as const).map((answer) => (
                    <Button
                      key={answer}
                      variant={answers[i] === answer ? 'primary' : 'sub'}
                      aria-pressed={answers[i] === answer ? 'true' : 'false'}
                      onClick={() => setAnswers(answers.map((a, j) => (j === i ? answer : a)))}
                    >
                      {MARKS[answer]}
                    </Button>
                  ))}
                </div>
              </fieldset>
            ))}
            <ErrorText message={sending.error} />
            <Button type="submit" disabled={sending.busy}>
              {sending.busy ? '送信中…' : mine ? '返事を書き直す' : '返事を送る'}
            </Button>
            {sent && (
              <p role="status" className="text-sm">
                しかと承りました！ このブラウザからは、あとで直せます。
              </p>
            )}
          </form>
        </Card>
      )}
      {responses && (
        <Card title="みんなの都合">
          <ResultTable dates={event.dates} responses={responses} />
        </Card>
      )}
      <Button variant="sub" disabled={loading.busy} onClick={() => loading.run(load)}>
        最新の状態にする
      </Button>
      <ErrorText message={loading.error} />
    </>
  )
}
