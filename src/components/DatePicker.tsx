import { useState } from '../state.ts'
import { type Month, monthCells, type Picked, shiftMonth, TIME_OPTIONS, toggleDate, toIsoDate } from '../calendar.ts'
import { dateLabel } from '../dates.ts'
import { Button } from './ui.tsx'
import { inputValue } from '../events.ts'

const WEEKDAYS = ['日', '月', '火', '水', '木', '金', '土']

export function DatePicker({
  picked,
  commonTime,
  max,
  legend = '宴の候補日 (タップで選ぶ・外す)',
  noun = '候補',
  onPickedChange,
  onCommonTimeChange,
}: {
  picked: Picked[]
  commonTime: string
  max: number
  /** 参加者が使うときは、「候補日」ではなく、その人の都合の良い日として見出しを変える。 */
  legend?: string
  noun?: string
  onPickedChange: (picked: Picked[]) => void
  onCommonTimeChange: (time: string) => void
}) {
  const today = toIsoDate(new Date())
  const thisMonth = { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }
  const [shown, setShown] = useState<Month>(thisMonth)
  const isFirstMonth = shown.year === thisMonth.year && shown.month === thisMonth.month
  const full = picked.length >= max

  return (
    <fieldset className="space-y-3">
      <legend className="mb-2 text-sm">{legend}</legend>

      <div className="flex items-center justify-between">
        <Button variant="sub" aria-label="前の月" disabled={isFirstMonth} onClick={() => setShown(shiftMonth(shown, -1))}>
          ‹
        </Button>
        <span aria-live="polite" className="font-bold">
          {shown.year}年{shown.month}月
        </span>
        <Button variant="sub" aria-label="次の月" onClick={() => setShown(shiftMonth(shown, 1))}>
          ›
        </Button>
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {WEEKDAYS.map((w) => (
          <span key={w} aria-hidden="true" className="text-xs text-stone-500">
            {w}
          </span>
        ))}
        {monthCells(shown).map((date, i) => {
          if (!date) return <span key={`blank-${i}`} />
          const selected = picked.some((p) => p.date === date)
          return (
            <button
              key={date}
              type="button"
              data-date={date}
              aria-label={dateLabel(date, '')}
              aria-pressed={selected ? 'true' : 'false'}
              disabled={date < today || (full && !selected)}
              onClick={() => onPickedChange(toggleDate(picked, date))}
              className={`h-11 touch-manipulation rounded-lg disabled:text-stone-300 ${
                selected ? 'bg-amber-700 font-bold text-white' : 'border border-stone-200 disabled:border-transparent'
              } ${date === today && !selected ? 'underline' : ''}`}
            >
              {Number(date.slice(8))}
            </button>
          )
        })}
      </div>

      <label className="flex items-center justify-between gap-2 text-sm">
        開始時間 (まとめて設定)
        <TimeSelect value={commonTime} onChange={onCommonTimeChange} />
      </label>

      {picked.length > 0 && (
        <div className="space-y-2">
          <p role="status" className="text-sm">
            選んだ{noun}：{picked.length}件{full && ` (上限は ${max} 件です)`}
          </p>
          <ul className="space-y-2">
            {picked.map((p) => {
              const label = dateLabel(p.date, '')
              return (
                <li key={p.date} className="flex items-center justify-between gap-2">
                  <span>{label}</span>
                  <span className="flex gap-2">
                    <TimeSelect
                      aria-label={`${label} の開始時間`}
                      value={p.time ?? commonTime}
                      onChange={(time) => onPickedChange(picked.map((x) => (x.date === p.date ? { ...x, time } : x)))}
                    />
                    <Button variant="sub" aria-label={`${label} を外す`} onClick={() => onPickedChange(toggleDate(picked, p.date))}>
                      ×
                    </Button>
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      )}
    </fieldset>
  )
}

function TimeSelect({
  value,
  onChange,
  ...props
}: {
  value: string
  onChange: (time: string) => void
  'aria-label'?: string
}) {
  return (
    <select value={value} onChange={(e) => onChange(inputValue(e))} {...props}>
      <option value="">指定なし</option>
      {TIME_OPTIONS.map((time) => (
        <option key={time} value={time}>
          {time}
        </option>
      ))}
    </select>
  )
}
