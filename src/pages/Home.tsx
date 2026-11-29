import { type FormEvent, useRef, useState } from 'react'
import { callGas } from '../api.ts'
import { Button, Card, ErrorText } from '../components/ui.tsx'
import { dateLabel } from '../dates.ts'
import { MOCK_ID, parseGasInput } from '../gasUrl.ts'
import { randomId } from '../ids.ts'
import { eventHash } from '../route.ts'
import { addEvent, loadEvents, loadOwner, type Owner, saveOwner } from '../storage.ts'
import { useAsyncAction } from '../useAsyncAction.ts'

export function Home() {
  const [owner, setOwner] = useState(loadOwner)
  const events = loadEvents()

  const disconnect = () => {
    if (!confirm('この端末から幹事の設定を消しますか？ スプレッドシートの内容は残ります。')) return
    if (!saveOwner(null)) {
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

  const submit = (event: FormEvent) => {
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
      <form onSubmit={submit} className="space-y-3">
        {import.meta.env.DEV && (
          <p className="rounded-lg bg-amber-100 p-2 text-sm">
            開発用: URL に「{MOCK_ID}」、鍵に「dev-owner-key」を入れると、偽の GAS につながります。
          </p>
        )}
        <label className="block text-sm">
          ウェブアプリの URL
          <input value={url} onChange={(e) => setUrl(e.target.value)} required autoComplete="off" />
        </label>
        <label className="block text-sm">
          幹事の鍵
          <input type="password" value={ownerKey} onChange={(e) => setOwnerKey(e.target.value)} required />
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
  const [dates, setDates] = useState([{ key: randomId(), date: '', time: '' }])
  const [showResponses, setShowResponses] = useState(true)
  const { busy, error, run } = useAsyncAction()
  // 同じ内容の再送では同じ ID を使い、会が二重にできないようにする。
  const pending = useRef({ content: '', eventId: '' })

  const update = (key: string, patch: { date?: string; time?: string }) =>
    setDates(dates.map((d) => (d.key === key ? { ...d, ...patch } : d)))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    run(async () => {
      const content = {
        title: title.trim(),
        dates: dates.map((d) => dateLabel(d.date, d.time)),
        showResponses,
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
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="例：忘年会" maxLength={60} required />
        </label>
        <fieldset className="space-y-2">
          <legend className="text-sm">宴の候補日 (時間は省略できます)</legend>
          {dates.map((d, i) => (
            <div key={d.key} className="flex gap-2">
              <input
                type="date"
                aria-label={`候補${i + 1}の日付`}
                value={d.date}
                onChange={(e) => update(d.key, { date: e.target.value })}
                required
              />
              <input
                type="time"
                aria-label={`候補${i + 1}の時間`}
                value={d.time}
                onChange={(e) => update(d.key, { time: e.target.value })}
              />
              {dates.length > 1 && (
                <Button
                  variant="sub"
                  aria-label={`候補${i + 1}を消す`}
                  onClick={() => setDates(dates.filter((x) => x.key !== d.key))}
                >
                  ×
                </Button>
              )}
            </div>
          ))}
          {dates.length < 20 && (
            <Button variant="sub" onClick={() => setDates([...dates, { key: randomId(), date: '', time: '' }])}>
              候補を増やす
            </Button>
          )}
        </fieldset>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={showResponses} onChange={(e) => setShowResponses(e.target.checked)} />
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
