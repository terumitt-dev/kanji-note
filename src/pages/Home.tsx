import { useRef } from 'hono/jsx/dom'
import { useState } from '../state.ts'
import { callGas } from '../api.ts'
import { candidateLabels, type Picked } from '../calendar.ts'
import { BudgetSelect } from '../components/BudgetSelect.tsx'
import { DatePicker } from '../components/DatePicker.tsx'
import { SetupGuide } from '../components/SetupGuide.tsx'
import { Button, Card, ErrorText } from '../components/ui.tsx'
import { MOCK_ID, parseGasInput } from '../gasUrl.ts'
import { randomId } from '../ids.ts'
import { eventHash } from '../route.ts'
import { addEvent, loadEvents, loadOwner, type Owner, removeAllMoney, saveOwner } from '../storage.ts'
import { useAsyncAction } from '../useAsyncAction.ts'
import { inputChecked, inputValue } from '../events.ts'

export function Home() {
  const [owner, setOwner] = useState(loadOwner)
  const events = loadEvents()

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
          {events.length > 0 && (
            <Card title="この端末で作った会">
              <ul className="space-y-2">
                {events.map((e) => (
                  <li key={e.eventId}>
                    <a className="underline" href={eventHash('admin', e.gasId, e.eventId)}>
                      {e.title}
                    </a>
                  </li>
                ))}
              </ul>
            </Card>
          )}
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
          max={20}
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
