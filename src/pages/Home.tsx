import { useEffect, useRef } from 'hono/jsx/dom'
import { useState } from '../state.ts'
import { callGas, type EventSummary, GasError } from '../api.ts'
import { candidateLabels, MAX_DATES, type Picked } from '../calendar.ts'
import { BudgetSelect } from '../components/BudgetSelect.tsx'
import { DatePicker } from '../components/DatePicker.tsx'
import { SetupGuide } from '../components/SetupGuide.tsx'
import { Button, Card, ErrorText } from '../components/ui.tsx'
import { MOCK_ID, parseGasInput } from '../gasUrl.ts'
import { randomId } from '../ids.ts'
import { eventHash } from '../route.ts'
import { addEvent, loadEvents, loadOwner, type Owner, removeAllMoney, replaceEvents, saveOwner } from '../storage.ts'
import { useAsyncAction } from '../useAsyncAction.ts'
import { inputChecked, inputValue } from '../events.ts'

export function Home() {
  const [owner, setOwner] = useState(loadOwner)

  const disconnect = () => {
    const message =
      'この端末から幹事の設定を消しますか？\nすべての会の集金データも消えます。元に戻せません。\nスプレッドシートの内容は残ります。'
    if (!confirm(message)) return
    // 集金データを先に消す。消せないまま設定だけ消えたように見せないため。
    if (!removeAllMoney() || !saveOwner(null)) {
      alert('設定を消せませんでした。ブラウザの設定から、このサイトのデータを削除してください。')
      return
    }
    setOwner(null)
  }

  return (
    <>
      <p className="text-sm">
        参加者の方は、幹事から届いた URL を開いてください。ここは幹事用の画面です。
      </p>
      {owner ? (
        <>
          <CreateEvent owner={owner} />
          <EventList owner={owner} />
          <Button variant="sub" onClick={disconnect}>
            この端末の幹事設定を消す
          </Button>
        </>
      ) : (
        <Setup onDone={setOwner} />
      )}
    </>
  )
}

type Listed = { events: EventSummary[]; note: string }

/**
 * 作った会の一覧。スプレッドシートから読むので、どの端末でも同じ一覧になる。
 * 読めないときは、この端末の控えを出す。
 */
function EventList({ owner }: { owner: Owner }) {
  const [listed, setListed] = useState<Listed | null>(null)
  const { busy, run } = useAsyncAction()

  const load = () =>
    run(async () => {
      try {
        const { events } = await callGas(owner.gasId, 'listEvents', { ownerKey: owner.ownerKey })
        replaceEvents(
          owner.gasId,
          events.map((e) => ({ gasId: owner.gasId, eventId: e.id, title: e.title })),
        )
        setListed({ events, note: '' })
      } catch (e) {
        // 一覧の処理がない古い Apps Script は、知らない操作として invalid_request を返す。
        const note =
          e instanceof GasError && e.code === 'invalid_request'
            ? 'Apps Script が古いため、この端末で作った会だけを表示しています。マニュアルの「コードを更新するとき」の手順で更新すると、ほかの端末で作った会も出ます。'
            : `一覧を読み込めなかったので、この端末に残っている控えを表示しています。${e instanceof Error ? e.message : ''}`
        const saved = loadEvents()
          .filter((s) => s.gasId === owner.gasId)
          .map((s) => ({ id: s.eventId, title: s.title, closed: false }))
        setListed({ events: saved, note })
      }
    })

  useEffect(() => {
    load()
    // 開いたときに 1 回だけ読み込む。
  }, [])

  return (
    <Card title="作った会">
      {/* 中身の数が変わっても、後ろのボタンが入れ直されないように div で包む。 */}
      <div className="space-y-2">
        {listed === null ? (
          <p className="text-sm">{busy ? '読み込み中…' : ''}</p>
        ) : (
          <>
            {listed.note && (
              <p role="alert" className="text-sm text-red-700">
                {listed.note}
              </p>
            )}
            {listed.events.length === 0 ? (
              <p className="text-sm">まだ会はありません。</p>
            ) : (
              <ul className="space-y-2">
                {listed.events.map((e) => (
                  <li key={e.id}>
                    <a className="underline" href={eventHash('admin', owner.gasId, e.id)}>
                      {e.title}
                    </a>
                    {e.closed && <span className="ml-2 text-sm text-stone-500">(締め切り)</span>}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </div>
      <Button variant="sub" disabled={busy} onClick={load}>
        {busy ? '通信中…' : '最新の状態にする'}
      </Button>
    </Card>
  )
}

function Setup({ onDone }: { onDone: (owner: Owner) => void }) {
  const [url, setUrl] = useState('')
  const [ownerKey, setOwnerKey] = useState('')
  const { busy, error, run } = useAsyncAction()

  const submit = (event: Event) => {
    event.preventDefault()
    run(async () => {
      const gasId = parseGasInput(url, import.meta.env.DEV)
      if (!gasId) throw new Error('「https://script.google.com/macros/s/…/exec」の形の URL を貼ってください。')
      const owner = { gasId, ownerKey: ownerKey.trim() }
      await callGas(gasId, 'verifyOwner', { ownerKey: owner.ownerKey })
      if (!saveOwner(owner)) throw new Error('この端末に保存できません。ブラウザの設定を確認してください。')
      onDone(owner)
    })
  }

  return (
    <Card title="幹事の初回設定">
      <SetupGuide />
      <form onSubmit={submit} className="space-y-3">
        {import.meta.env.DEV && (
          <p className="rounded-lg bg-amber-100 p-2 text-sm">
            開発用: URL に「{MOCK_ID}」、鍵に「dev-owner-key」を入れると、偽の GAS につながります。
          </p>
        )}
        <label className="block text-sm">
          ウェブアプリの URL (デプロイ ID でも可)
          <input value={url} onChange={(e) => setUrl(inputValue(e))} required autoComplete="off" />
        </label>
        <label className="block text-sm">
          幹事の鍵
          <input type="password" value={ownerKey} onChange={(e) => setOwnerKey(inputValue(e))} required />
        </label>
        <p className="text-sm">鍵はこの端末に保存します。共用の端末では設定しないでください。</p>
        <ErrorText message={error} />
        <Button type="submit" disabled={busy}>
          {busy ? '確認中…' : '接続する'}
        </Button>
      </form>
    </Card>
  )
}

function CreateEvent({ owner }: { owner: Owner }) {
  const [title, setTitle] = useState('')
  const [picked, setPicked] = useState<Picked[]>([])
  const [commonTime, setCommonTime] = useState('')
  const [budget, setBudget] = useState<number | null>(null)
  const [showResponses, setShowResponses] = useState(true)
  const { busy, error, run, clearError } = useAsyncAction()
  // 同じ内容の再送では同じ ID を使い、会が二重にできないようにする。
  const pending = useRef({ content: '', eventId: '' })

  const submit = (event: Event) => {
    event.preventDefault()
    run(async () => {
      if (picked.length === 0) throw new Error('候補日をカレンダーから選んでください。')
      const content = {
        title: title.trim(),
        dates: candidateLabels(picked, commonTime),
        showResponses,
        budget,
      }
      const signature = JSON.stringify(content)
      if (pending.current.content !== signature) pending.current = { content: signature, eventId: randomId() }
      const { eventId } = pending.current
      await callGas(owner.gasId, 'createEvent', { ownerKey: owner.ownerKey, eventId, ...content })
      addEvent({ gasId: owner.gasId, eventId, title: content.title })
      location.hash = eventHash('admin', owner.gasId, eventId)
    })
  }

  return (
    <Card title="幹事、はじめます">
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-sm">
          宴の名は
          <input value={title} onChange={(e) => setTitle(inputValue(e))} placeholder="例：忘年会" maxLength={60} required />
        </label>
        <DatePicker
          picked={picked}
          commonTime={commonTime}
          max={MAX_DATES}
          onPickedChange={(next) => {
            setPicked(next)
            clearError()
          }}
          onCommonTimeChange={setCommonTime}
        />
        <BudgetSelect value={budget} onChange={setBudget} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showResponses} onChange={(e) => setShowResponses(inputChecked(e))} />
          参加者にも全員の回答を見せる
        </label>
        <ErrorText message={error} />
        <Button type="submit" disabled={busy}>
          {busy ? '準備中…' : 'この内容ではじめる'}
        </Button>
      </form>
    </Card>
  )
}
