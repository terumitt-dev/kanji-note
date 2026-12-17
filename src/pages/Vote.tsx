import { useCallback, useEffect } from 'hono/jsx/dom'
import { useState } from '../state.ts'
import { altDateLabel, groupAltDates } from '../altDates.ts'
import { type Answer, callGas } from '../api.ts'
import { budgetLabel } from '../budget.ts'
import { MAX_ALT_DATES, type Picked, toIsoDate } from '../calendar.ts'
import { AltDateList } from '../components/AltDateList.tsx'
import { DatePicker } from '../components/DatePicker.tsx'
import { FoodsForm } from '../components/FoodsForm.tsx'
import { MARKS, ResultTable } from '../components/ResultTable.tsx'
import { Button, Card, ErrorText } from '../components/ui.tsx'
import { emptyFoodsInput, type FoodsInput, foodsToInput, inputToFoods } from '../foods.ts'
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
  // × を付けた人が選ぶ、都合の良い日。
  const [altPicked, setAltPicked] = useState<Picked[]>([])
  const [altTime, setAltTime] = useState('')
  // アレルギー・苦手な食べ物・食べたいもの。
  const [foods, setFoods] = useState<FoodsInput>(emptyFoodsInput())
  const [sent, setSent] = useState(false)
  const loading = useAsyncAction()
  const sending = useAsyncAction()

  const load = useCallback(async () => {
    const loaded = await callGas(gasId, 'getEvent', { eventId, ...loadEditKey(gasId, eventId) })
    setData(loaded)
    setName(loaded.mine?.name ?? '')
    setAnswers(loaded.mine?.answers ?? loaded.event.dates.map(() => ''))
    // 会を作った人が候補日に足した日は、もう上の候補日として答えるので、選んだ日から外す。
    // 残すと「もう候補日にあります」で送れなくなる。
    setAltPicked(
      (loaded.mine?.altDates ?? [])
        .filter((a) => !loaded.event.dates.includes(altDateLabel(a)))
        .map((a) => ({ date: a.date, time: a.time })),
    )
    setAltTime('')
    setFoods(foodsToInput(loaded.mine?.foods))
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
  const { event, mine, responses, acceptsAltDates, acceptsFoods } = data
  const hasNo = answers.includes('no')
  // 古い Apps Script は都合の良い日を保存しないので、選ぶ欄を出さない。
  const asksAltDates = acceptsAltDates === true && hasNo
  const altGroups = responses ? groupAltDates(responses, event.dates, toIsoDate(new Date())) : []

  const submit = (e: Event) => {
    e.preventDefault()
    setSent(false)
    sending.run(async () => {
      if (answers.some((a) => !a)) throw new Error('すべての候補日に OK・調整中・ごめん のどれかを選んでください。')
      // × がなければ、都合の良い日は送らない (前に選んだ日も消す)。
      const altDates = hasNo ? altPicked.map((p) => ({ date: p.date, time: p.time ?? altTime })) : []
      const already = altDates.map(altDateLabel).find((label) => event.dates.includes(label))
      if (already) throw new Error(`「${already}」は、もう候補日にあります。上の候補日で答えてください。`)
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
        ...(acceptsAltDates ? { altDates } : {}),
        ...(acceptsFoods ? { foods: inputToFoods(foods) } : {}),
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
              候補日が増えました。新しい日にも OK・調整中・ごめん のどれかを選んで、「返事を書き直す」を押してください。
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
            {asksAltDates && (
              // 入力欄のある部品を含むので div で包む (App.tsx の注意と同じ理由)。
              <div className="space-y-2 rounded-lg bg-stone-100 p-3">
                <p className="text-sm">「ごめん」の日の代わりに、都合の良い日があれば選んでください (選ばなくても送れます)。</p>
                <DatePicker
                  picked={altPicked}
                  commonTime={altTime}
                  max={MAX_ALT_DATES}
                  legend="都合の良い日 (タップで選ぶ・外す)"
                  noun="日"
                  onPickedChange={setAltPicked}
                  onCommonTimeChange={setAltTime}
                />
              </div>
            )}
            {/* 古い Apps Script は食事のことを保存しないので、答える欄を出さない。 */}
            {acceptsFoods === true && <FoodsForm value={foods} onChange={setFoods} />}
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
      {altGroups.length > 0 && (
        <Card title="「ごめん」の人の都合の良い日">
          <AltDateList groups={altGroups} />
        </Card>
      )}
      <Button variant="sub" disabled={loading.busy} onClick={() => loading.run(load)}>
        最新の状態にする
      </Button>
      <ErrorText message={loading.error} />
    </>
  )
}
