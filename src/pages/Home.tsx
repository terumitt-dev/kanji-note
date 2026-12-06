import { useEffect, useRef } from 'hono/jsx/dom'
import { useState } from '../state.ts'
import { callGas, type EventSummary, GasError } from '../api.ts'
import { candidateLabels, MAX_DATES, type Picked } from '../calendar.ts'
import { BudgetSelect } from '../components/BudgetSelect.tsx'
import { DatePicker } from '../components/DatePicker.tsx'
import { QrCode } from '../components/QrCode.tsx'
import { SetupGuide } from '../components/SetupGuide.tsx'
import { Button, Card, ErrorText } from '../components/ui.tsx'
import { gasUrl, MOCK_ID, parseGasInput } from '../gasUrl.ts'
import { randomId } from '../ids.ts'
import { type ConnectLink, connectHash, eventHash } from '../route.ts'
import {
  addEvent,
  askToKeepData,
  loadEvents,
  loadOwner,
  type Owner,
  removeAllMoney,
  replaceEvents,
  saveOwner,
} from '../storage.ts'
import { useAsyncAction } from '../useAsyncAction.ts'
import { inputChecked, inputValue } from '../events.ts'

/** link は、PC で出した QR コードから開いたときの、つなぐ内容。 */
export function Home({ link = null }: { link?: ConnectLink | null }) {
  const [owner, setOwner] = useState(loadOwner)
  const [pendingLink, setPendingLink] = useState(link)
  const [notice, setNotice] = useState('')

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
    setNotice('')
  }

  const connected = (next: Owner) => {
    setOwner(next)
    setPendingLink(null)
    setNotice('この端末をつなぎました。この画面をブックマークしておくと、次からすぐ開けます。')
  }

  return (
    <>
      <p className="text-sm">
        参加者の方は、幹事から届いた URL を開いてください。ここは幹事用の画面です。
      </p>
      {pendingLink ? (
        <LinkConnect link={pendingLink} owner={owner} onConnected={connected} onCancel={() => setPendingLink(null)} />
      ) : owner ? (
        <>
          {notice && (
            <p role="status" className="rounded-lg bg-green-100 p-2 text-sm">
              {notice}
            </p>
          )}
          <CreateEvent owner={owner} />
          <EventList owner={owner} />
          <ConnectOtherDevice owner={owner} />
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
      askToKeepData()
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

/** 合言葉が使える時間。Apps Script の CONNECT_CODE_LIFETIME とそろえる。 */
const CONNECT_CODE_MINUTES = 10
/** 読み取られたかを調べる間隔 (秒)。 */
const CONNECT_CHECK_SECONDS = 3

/**
 * 別の端末 (スマホなど) をつなぐための QR コードを出す。
 * スマホのスプレッドシートのアプリでは「幹事の鍵を表示」のメニューが使えないため。
 * QR コードには鍵そのものではなく、10 分・1 回だけ使える合言葉を入れる。
 */
function ConnectOtherDevice({ owner }: { owner: Owner }) {
  const [url, setUrl] = useState('')
  const [now, setNow] = useState(0)
  const [note, setNote] = useState('')
  const { busy, error, run } = useAsyncAction()
  // 出すたび・閉じるたびに 1 増やす。前に出した QR コードの通信の返事 (成功も失敗も) を、今の表示に反映しないようにする。
  const generation = useRef(0)
  const refreshing = useRef(false)
  const deadline = useRef(0)
  // 今出している合言葉と、1 秒ごとの数え、読み取られたかを調べている最中か。
  const shownCode = useRef('')
  const seconds = useRef(0)
  const checking = useRef(false)
  // タイマーは useEffect では動かさず、出すときに始めて、閉じるときに止める。
  // hono/jsx/dom (4.13.23) では、useEffect が後始末なしで 2 回動くことがあり、
  // 残ったタイマーが、閉じたあとも Apps Script に合言葉を作りに行き続けていた。
  const timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined)
  const stopTimer = () => {
    clearInterval(timer.current)
    timer.current = undefined
  }

  const issue = async (mine: number) => {
    // 数え始めは通信の前にして、Apps Script の期限より後にならないようにする。
    const startedAt = Date.now()
    const { code } = await callGas(owner.gasId, 'createConnectCode', { ownerKey: owner.ownerKey })
    if (mine !== generation.current) return
    deadline.current = startedAt + CONNECT_CODE_MINUTES * 60 * 1000
    shownCode.current = code
    setNow(Date.now())
    setUrl(`${location.origin}${location.pathname}${connectHash(owner.gasId, code)}`)
    timer.current ??= setInterval(everySecond, 1000)
  }

  // 1 秒ごとに残り時間を更新し、期限が来たら新しい QR コードに変える。
  const everySecond = async () => {
    const t = Date.now()
    setNow(t)
    if (++seconds.current % CONNECT_CHECK_SECONDS === 0) void checkUsed()
    if (t < deadline.current || refreshing.current) return
    const mine = generation.current
    refreshing.current = true
    try {
      await issue(mine)
    } catch {
      // 閉じたり出し直したりしたあとなら、今の QR コードには関係ない。
      if (mine !== generation.current) return
      close()
      setNote('QR コードを新しくできませんでした。使うときは、もう一度出してください。')
    } finally {
      refreshing.current = false
    }
  }

  // 読み取られて (使われて) いたら、QR コードを閉じる。調べられなくても、期限が来れば新しくなるので何もしない。
  const checkUsed = async () => {
    if (checking.current || refreshing.current) return
    const mine = generation.current
    checking.current = true
    try {
      const { status } = await callGas(owner.gasId, 'connectCodeStatus', {
        ownerKey: owner.ownerKey,
        code: shownCode.current,
      })
      if (status !== 'used' || mine !== generation.current) return
      close()
      setNote('スマホがつながりました。QR コードは閉じました。')
    } catch {
      // 何もしない。
    } finally {
      checking.current = false
    }
  }

  const show = () =>
    run(async () => {
      setNote('')
      await issue(++generation.current)
    })

  const close = () => {
    generation.current++
    stopTimer()
    setUrl('')
  }

  // 画面を離れたら、タイマーを止め、通信中の返事も反映しない。
  useEffect(
    () => () => {
      generation.current++
      stopTimer()
    },
    [],
  )

  const left = Math.max(0, Math.ceil((deadline.current - now) / 1000))
  const remaining = `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`

  return (
    <Card title="別の端末につなぐ">
      <div className="space-y-3">
        {url ? (
          <>
            <p className="text-sm">
              つなぎたいスマホのカメラで読み取ってください。開いた画面で「この端末をつなぐ」を押すと、そのスマホでも幹事の操作ができます。
            </p>
            <QrCode text={url} label="別の端末につなぐための QR コード" />
            <p className="text-sm" role="timer">
              この QR コードが使えるのは、あと {remaining} です。{CONNECT_CODE_MINUTES} 分たつと、新しい QR コードに変わります。1 回読み取ると、その QR コードは使えなくなります。
            </p>
            <p className="text-sm">
              読み取られると幹事の操作ができてしまうので、人に見せたり、写真を撮って送ったりしないでください。
            </p>
            <p className="text-xs text-stone-500">
              ※ この画面を開いたままにすると、10 分ごとに新しい QR コードに変わり続けます。つなぎ終わったら「閉じる」を押してください。
            </p>
            <Button variant="sub" onClick={close}>
              閉じる
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm">
              スマホなど、ほかの端末でも幹事の操作をするときに使います。URL と鍵を入れなくても、QR コードを読み取るだけでつながります。
            </p>
            {note && <p className="text-sm">{note}</p>}
            <ErrorText message={error} />
            <Button variant="sub" disabled={busy} onClick={show}>
              {busy ? '準備中…' : 'QR コードを出す'}
            </Button>
          </>
        )}
        <p className="text-xs text-stone-500">QR コードは株式会社デンソーウェーブの登録商標です。</p>
      </div>
    </Card>
  )
}

/** QR コードから開いたときの画面。押してからつなぐ (知らない人のリンクで、勝手に別の窓口につながらないように)。 */
function LinkConnect({
  link,
  owner,
  onConnected,
  onCancel,
}: {
  link: ConnectLink
  owner: Owner | null
  onConnected: (owner: Owner) => void
  onCancel: () => void
}) {
  const { busy, error, run } = useAsyncAction()
  const valid = gasUrl(link.gasId, import.meta.env.DEV) !== null
  // 別の窓口につながっている端末は、上書きしない (今の窓口の集金データが、どの会のものかわからなくなるため)。
  const otherGas = owner !== null && owner.gasId !== link.gasId

  const connect = () =>
    run(async () => {
      const { ownerKey } = await callGas(link.gasId, 'redeemConnectCode', { code: link.code })
      const next = { gasId: link.gasId, ownerKey }
      if (!saveOwner(next)) throw new Error('この端末に保存できません。ブラウザの設定を確認してください。')
      askToKeepData()
      onConnected(next)
    })

  return (
    <Card title="この端末をつなぐ">
      <div className="space-y-3">
        {!valid ? (
          <p role="alert" className="text-sm text-red-700">
            QR コードの内容が正しくありません。PC の幹事ノートで QR コードを出し直してください。
          </p>
        ) : otherGas ? (
          <p role="alert" className="text-sm text-red-700">
            この端末は、別のスプレッドシートにつながっています。つなぎ直すときは、先に「この端末の幹事設定を消す」を押してから、もう一度 QR コードを読み取ってください。
          </p>
        ) : (
          <>
            <p className="text-sm">
              自分の PC の幹事ノートで出した QR コードから開いたときだけ、つないでください。人から送られてきたリンクでは、つながないでください。
            </p>
            <p className="text-sm">鍵はこの端末に保存します。共用の端末ではつながないでください。</p>
            <ErrorText message={error} />
            <Button disabled={busy} onClick={connect}>
              {busy ? '確認中…' : 'この端末をつなぐ'}
            </Button>
          </>
        )}
        <Button variant="sub" disabled={busy} onClick={onCancel}>
          やめる
        </Button>
      </div>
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
