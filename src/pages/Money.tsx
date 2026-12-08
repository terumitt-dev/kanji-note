import { useState } from '../state.ts'
import { callGas, type VoteResponse } from '../api.ts'
import { Button, Card, ErrorText } from '../components/ui.tsx'
import { randomId } from '../ids.ts'
import {
  collectionMessage,
  MAX_MEMBERS,
  type Member,
  type Money as MoneyData,
  parseYen,
  ROUND_UNITS,
  splitNames,
  summarize,
  type Weight,
  WEIGHTS,
  yen,
} from '../money.ts'
import { eventHash } from '../route.ts'
import { loadEvents, loadOwner } from '../storage.ts'
import { useAsyncAction } from '../useAsyncAction.ts'
import { useStoredMoney } from '../useStoredMoney.ts'
import { inputChecked, inputValue } from '../events.ts'

const formatTotal = (total: number) => (total ? total.toLocaleString('ja-JP') : '')

export function Money({ gasId, eventId }: { gasId: string; eventId: string }) {
  const { money, update, clear: clearStored, saveFailed, notice } = useStoredMoney(gasId, eventId)
  const title = loadEvents().find((e) => e.gasId === gasId && e.eventId === eventId)?.title ?? '飲み会'

  const updateMember = (id: string, patch: Partial<Member>) =>
    update({ ...money, members: money.members.map((m) => (m.id === id ? { ...m, ...patch } : m)) })
  const applyTotal = (input: HTMLInputElement) => {
    const total = parseYen(input.value)
    // hono/jsx/dom は、値が変わらないと欄の表示を戻さないので、ここで合わせる。
    input.value = formatTotal(money.total)
    if (update({ ...money, total })) input.value = formatTotal(total)
  }
  const addMembers = (added: Pick<Member, 'name' | 'responseId'>[]) => {
    const members = added.map((a) => ({ ...a, id: randomId(), weight: 'normal' as const, paid: null }))
    return update({ ...money, members: [...money.members, ...members] })
  }

  const clear = () => {
    if (confirm('この会の集金のデータを、すべて消しますか？ 元に戻せません。')) clearStored()
  }

  const summary = summarize(money)
  const ready = money.total > 0 && money.members.length > 0

  return (
    <>
      <a className="text-sm underline" href={eventHash('admin', gasId, eventId)}>
        ← 会の画面に戻る
      </a>
      <h2 className="text-xl font-bold">集金：{title}</h2>
      <p className="text-sm">集金の内容は、この端末のブラウザだけに保存します。スプレッドシートには送りません。ブラウザのデータを消すと、失われます。</p>
      {saveFailed && <ErrorText message="この端末に保存できませんでした。画面を閉じると、変更が失われます。" />}
      {notice && (
        // 下の方を操作していても気づけるように、画面の下に固定して表示する。
        <p role="alert" className="fixed inset-x-4 bottom-4 z-10 mx-auto max-w-xl rounded-lg bg-amber-100 p-3 text-sm shadow-lg">
          {notice}
        </p>
      )}

      <Card title="お会計">
        <label className="block text-sm">
          合計金額 (円)
          <input
            inputMode="numeric"
            value={formatTotal(money.total)}
            // 日本語入力の変換中に欄を書き換えると、文字が重なって金額が大きくずれる。確定してから読み取る。
            onChange={(e) => {
              if (!(e as InputEvent).isComposing) applyTotal(e.target as HTMLInputElement)
            }}
            onCompositionEnd={(e) => applyTotal(e.target as HTMLInputElement)}
            placeholder="例：32,000"
          />
        </label>
        <label className="flex items-center justify-between gap-2 text-sm">
          端数の切り上げ
          <select value={money.roundUnit} onChange={(e) => update({ ...money, roundUnit: Number(inputValue(e)) })}>
            {ROUND_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {yen(unit)}単位
              </option>
            ))}
          </select>
        </label>
        <p className="text-sm">多めは普通の 1.5 倍、少なめは半分で計算します。</p>
      </Card>

      <AddMembers gasId={gasId} eventId={eventId} members={money.members} onAdd={addMembers} />

      <Card title={`集める人 (${money.members.length}人)`}>
        {money.members.length === 0 && <p className="text-sm">まだ誰もいません。</p>}
        <ul className="space-y-3">
          {money.members.map((member) => {
            const due = summary.amount[member.weight]
            return (
              <li key={member.id} className="space-y-2 border-b border-stone-100 pb-3">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 break-all font-bold">{member.name}</span>
                  <span className="shrink-0 text-lg">{ready ? yen(due) : '—'}</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <select
                    aria-label={`${member.name} の負担`}
                    value={member.weight}
                    onChange={(e) => updateMember(member.id, { weight: inputValue(e) as Weight })}
                  >
                    {(Object.keys(WEIGHTS) as Weight[]).map((weight) => (
                      <option key={weight} value={weight}>
                        {WEIGHTS[weight].label}
                      </option>
                    ))}
                  </select>
                  <label className="flex min-h-11 items-center gap-2">
                    <input
                      type="checkbox"
                      disabled={!ready && member.paid === null}
                      checked={member.paid !== null}
                      onChange={(e) => {
                        const box = e.target as HTMLInputElement
                        const paid = box.checked ? due : null
                        // 先に保存済みの状態へ戻す。受け付けられたときだけ、再描画でチェックが変わる。
                        // (戻さないと、保存しなかったのにチェックが付いたままになる)
                        box.checked = member.paid !== null
                        updateMember(member.id, { paid })
                      }}
                    />
                    支払い済み
                  </label>
                  <Button
                    variant="sub"
                    aria-label={`${member.name} を外す`}
                    onClick={() => {
                      if (confirm(`${member.name} を集金の一覧から外しますか？`)) {
                        update({ ...money, members: money.members.filter((m) => m.id !== member.id) })
                      }
                    }}
                  >
                    ×
                  </Button>
                </div>
                {ready && member.paid !== null && member.paid !== due && (
                  <div className="space-y-2 rounded-lg bg-amber-100 p-2 text-sm">
                    <p>
                      金額が変わりました。受け取り済み {yen(member.paid)} →{' '}
                      {member.paid < due ? `あと ${yen(due - member.paid)} 集めます` : `${yen(member.paid - due)} 返します`}
                    </p>
                    <Button variant="sub" onClick={() => updateMember(member.id, { paid: due })}>
                      差額をやり取りした
                    </Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      </Card>

      {ready && (
        <>
          <Card title="集まり具合">
            <p role="status" className="font-bold">
              {summary.unpaidCount === 0 ? '全員分そろいました！ 🎉' : `未払い ${summary.unpaidCount}人・残り ${yen(summary.remaining)}`}
            </p>
            {summary.refund > 0 && <p className="font-bold">返すお金：{yen(summary.refund)}</p>}
            <p className="text-sm">
              受け取り済み {yen(summary.received)} / 集める合計 {yen(summary.collect)}
              <br />
              お会計との差 (余り)：{yen(summary.surplus)}
            </p>
          </Card>
          <Messages title={title} money={money} />
        </>
      )}

      <Button variant="sub" onClick={clear}>
        この会の集金データを消す
      </Button>
    </>
  )
}

function AddMembers({
  gasId,
  eventId,
  members,
  onAdd,
}: {
  gasId: string
  eventId: string
  members: Member[]
  onAdd: (added: Pick<Member, 'name' | 'responseId'>[]) => boolean
}) {
  const [text, setText] = useState('')
  const [votes, setVotes] = useState<{ dates: string[]; responses: VoteResponse[] } | null>(null)
  const [dateIndex, setDateIndex] = useState(0)
  const { busy, error, run } = useAsyncAction()
  const owner = loadOwner()

  const loadVotes = () =>
    run(async () => {
      if (owner?.gasId !== gasId) throw new Error('この端末には、この会の幹事の設定がありません。')
      const data = await callGas(gasId, 'getEventAsOwner', { ownerKey: owner.ownerKey, eventId })
      setVotes({ dates: data.event.dates, responses: data.responses })
      setDateIndex(0)
    })

  const imported = new Set(members.map((m) => m.responseId))
  const candidates = votes?.responses.filter((r) => r.answers[dateIndex] === 'yes' && !imported.has(r.responseId)) ?? []
  const room = MAX_MEMBERS - members.length
  const names = splitNames(text)
  const tooMany = (count: number) =>
    count > room ? `登録できるのは ${MAX_MEMBERS} 人までです。あと ${room} 人まで追加できます。` : ''

  return (
    <Card title="集める人を追加">
      {votes ? (
        <div className="space-y-2">
          <label className="flex items-center justify-between gap-2 text-sm">
            開催した日
            <select value={dateIndex} onChange={(e) => setDateIndex(Number(inputValue(e)))}>
              {votes.dates.map((date, i) => (
                <option key={i} value={i}>
                  {date}
                </option>
              ))}
            </select>
          </label>
          <Button
            disabled={candidates.length === 0 || candidates.length > room}
            onClick={() => onAdd(candidates.map((r) => ({ name: r.name, responseId: r.responseId })))}
          >
            OK の {candidates.length}人を追加
          </Button>
          <ErrorText message={tooMany(candidates.length)} />
          <p className="text-sm">調整中の人や、投票していない人は、下の欄から追加してください。</p>
        </div>
      ) : (
        <Button variant="sub" disabled={busy} onClick={loadVotes}>
          {busy ? '読み込み中…' : '投票から取り込む'}
        </Button>
      )}
      <ErrorText message={error} />
      <label className="block text-sm">
        名前を入力 (改行や「、」で区切って、まとめて追加できます)
        <textarea rows={2} value={text} onChange={(e) => setText(inputValue(e))} />
      </label>
      <ErrorText message={tooMany(names.length)} />
      <Button
        variant="sub"
        disabled={names.length === 0 || names.length > room}
        onClick={() => {
          // 受け付けられなかったときは、入力し直さずに済むように残す。
          if (onAdd(names.map((name) => ({ name })))) setText('')
        }}
      >
        追加する
      </Button>
    </Card>
  )
}

function Messages({ title, money }: { title: string; money: MoneyData }) {
  const [withNames, setWithNames] = useState(false)
  const [status, setStatus] = useState('')
  const message = collectionMessage(title, money, withNames)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(message)
      setStatus('コピーしました')
    } catch {
      setStatus('コピーできませんでした。長押しで選択してください')
    }
  }

  return (
    <Card title="連絡文">
      <label className="flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={withNames}
          onChange={(e) => {
            setWithNames(inputChecked(e))
            setStatus('')
          }}
        />
        名前と支払い状況を載せる
      </label>
      <textarea aria-label="連絡文" readOnly rows={message.split('\n').length + 1} value={message} />
      <Button variant="sub" onClick={copy}>
        コピー
      </Button>
      <span role="status" className="ml-2 text-sm">
        {status}
      </span>
    </Card>
  )
}
