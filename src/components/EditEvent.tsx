import { useState } from '../state.ts'
import { candidateLabels, editedDates, MAX_DATES, type Picked } from '../calendar.ts'
import { inputChecked, inputValue } from '../events.ts'
import { useAsyncAction } from '../useAsyncAction.ts'
import { DatePicker } from './DatePicker.tsx'
import { Button, Card, ErrorText } from './ui.tsx'

/**
 * 会の名前と候補日を変える。
 * 回答は Apps Script が候補日の文字で対応させる。残した日の回答は残り、外した日の回答は消える。
 */
export function EditEvent({
  title,
  dates,
  hasResponses,
  busy,
  onSave,
}: {
  title: string
  dates: string[]
  hasResponses: boolean
  busy: boolean
  onSave: (title: string, dates: string[], previousDates: string[]) => Promise<void>
}) {
  const [open, setOpen] = useState(false)
  const [newTitle, setNewTitle] = useState(title)
  const [kept, setKept] = useState<boolean[]>(() => dates.map(() => true))
  const [picked, setPicked] = useState<Picked[]>([])
  const [commonTime, setCommonTime] = useState('')
  const [error, setError] = useState('')
  const saving = useAsyncAction()
  const locked = busy || saving.busy

  if (!open) {
    return (
      <Button variant="sub" disabled={locked} onClick={() => setOpen(true)}>
        会の名前と候補日を変える
      </Button>
    )
  }

  const keptCount = kept.filter(Boolean).length
  const cancel = () => {
    setOpen(false)
    setNewTitle(title)
    setKept(dates.map(() => true))
    setPicked([])
    setError('')
    saving.clearError()
  }

  const submit = (event: Event) => {
    event.preventDefault()
    const result = editedDates(dates, kept, candidateLabels(picked, commonTime))
    if (result.error) {
      setError(result.error)
      return
    }
    const removed = dates.filter((_, i) => !kept[i])
    if (hasResponses && removed.length > 0) {
      const message = `外した候補日 (${removed.join('、')}) の回答は消えます。元に戻せません。続けますか？`
      if (!confirm(message)) return
    }
    setError('')
    saving.run(async () => {
      await onSave(newTitle.trim(), result.dates, dates)
      cancel()
    })
  }

  return (
    <Card title="会の名前と候補日を変える">
      <form onSubmit={submit} className="space-y-3">
        <label className="block text-sm">
          宴の名は
          <input value={newTitle} onChange={(e) => setNewTitle(inputValue(e))} maxLength={60} required />
        </label>
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm">今の候補日 (チェックを外すと、その日の回答も消えます)</legend>
          {dates.map((date, i) => (
            <label key={i} className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={kept[i]}
                onChange={(e) => setKept(kept.map((k, j) => (j === i ? inputChecked(e) : k)))}
              />
              {date}
            </label>
          ))}
        </fieldset>
        <p className="text-sm">足す候補日は、カレンダーで選びます。今の候補日の後ろに並びます。</p>
        <DatePicker
          picked={picked}
          commonTime={commonTime}
          max={Math.max(MAX_DATES - keptCount, 0)}
          onPickedChange={(next) => {
            setPicked(next)
            setError('')
          }}
          onCommonTimeChange={setCommonTime}
        />
        <ErrorText message={error || saving.error} />
        <div className="flex gap-2">
          <Button type="submit" disabled={locked}>
            {saving.busy ? '保存中…' : 'この内容で保存する'}
          </Button>
          <Button variant="sub" disabled={locked} onClick={cancel}>
            やめる
          </Button>
        </div>
      </form>
    </Card>
  )
}
