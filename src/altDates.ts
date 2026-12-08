import type { AltDate, VoteResponse } from './api.ts'
import { dateLabel } from './dates.ts'

/** 同じ日時を選んだ人を、まとめたもの。label は候補日と同じ書き方 ("12/20(日) 19:00")。 */
export type AltDateGroup = AltDate & { label: string; names: string[] }

export const altDateLabel = (a: AltDate) => dateLabel(a.date, a.time)

/** 並べるための分の数。時間の指定なしは、その日のいちばん前。 */
const minutes = (time: string) => {
  if (!time) return -1
  const [h, m] = time.split(':').map(Number)
  return h * 60 + m
}

/**
 * × を付けた人が選んだ都合の良い日を、日時ごとにまとめる。日時の早い順。
 * もう候補日になっている日時と、過ぎた日は出さない (候補日に足したあとや、会のあとに残らないように)。
 */
export function groupAltDates(responses: VoteResponse[], candidates: string[], today: string): AltDateGroup[] {
  const groups = new Map<string, AltDateGroup>()
  for (const r of responses) {
    // 幹事が候補日を変えて、その人の × がなくなった回答は出さない。
    if (!r.answers.includes('no')) continue
    for (const a of r.altDates ?? []) {
      const label = altDateLabel(a)
      if (a.date < today || candidates.includes(label)) continue
      const group = groups.get(label) ?? { date: a.date, time: a.time, label, names: [] }
      group.names.push(r.name)
      groups.set(label, group)
    }
  }
  return [...groups.values()].sort((x, y) => x.date.localeCompare(y.date) || minutes(x.time) - minutes(y.time))
}
