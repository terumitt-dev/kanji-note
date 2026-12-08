import { dateLabel } from './dates.ts'

// 日付は "2026-12-04" の文字列で扱う。時差で日がずれないように、端末の日付をそのまま使う。
export type Month = { year: number; month: number } // month は 1〜12

const pad = (n: number) => String(n).padStart(2, '0')

export function toIsoDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

export function shiftMonth({ year, month }: Month, diff: number): Month {
  const date = new Date(year, month - 1 + diff, 1)
  return { year: date.getFullYear(), month: date.getMonth() + 1 }
}

/** 日曜始まりのカレンダーのマス。月の前の空きは null。 */
export function monthCells({ year, month }: Month): (string | null)[] {
  const blanks = new Date(year, month - 1, 1).getDay()
  const days = new Date(year, month, 0).getDate()
  return [
    ...Array<null>(blanks).fill(null),
    ...Array.from({ length: days }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`),
  ]
}

/** 開始時間の選択肢。10:00 から 23:30 まで、30 分きざみ。 */
export const TIME_OPTIONS = Array.from({ length: 28 }, (_, i) => `${10 + Math.floor(i / 2)}:${i % 2 ? '30' : '00'}`)

/** 選んだ日。time が undefined の日は、まとめて設定した時間を使う。'' は時間の指定なし。 */
export type Picked = { date: string; time?: string }

export function toggleDate(picked: Picked[], date: string): Picked[] {
  return picked.some((p) => p.date === date)
    ? picked.filter((p) => p.date !== date)
    : [...picked, { date }].sort((a, b) => a.date.localeCompare(b.date))
}

export function candidateLabels(picked: Picked[], commonTime: string): string[] {
  return picked.map((p) => dateLabel(p.date, p.time ?? commonTime))
}

/** 候補日は最大 20 件。Apps Script の LIMITS.dates とそろえる。 */
export const MAX_DATES = 20

/** × を付けた人が選べる「都合の良い日」は最大 5 件。Apps Script の LIMITS.altDates とそろえる。 */
export const MAX_ALT_DATES = 5

/** 変えたあとの候補日。残す日を前に、足す日を後ろに並べる。同じ候補日が 2 つあれば、エラーの文を返す。 */
export function editedDates(
  dates: string[],
  kept: boolean[],
  added: string[],
): { dates: string[]; error: string } {
  const next = [...dates.filter((_, i) => kept[i]), ...added]
  const duplicated = next.find((d, i) => next.indexOf(d) !== i)
  if (duplicated) return { dates: next, error: `「${duplicated}」は、すでに候補にあります。` }
  if (next.length === 0) return { dates: next, error: '候補日を 1 つ以上残すか、足してください。' }
  if (next.length > MAX_DATES) return { dates: next, error: `候補日は ${MAX_DATES} 件までです。` }
  return { dates: next, error: '' }
}
