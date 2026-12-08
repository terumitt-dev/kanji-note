import type { Child } from 'hono/jsx/dom'
import type { AltDateGroup } from '../altDates.ts'

/** × を付けた人の都合の良い日の一覧。action は、日時ごとの操作 (候補日に足すなど)。 */
export function AltDateList({ groups, action }: { groups: AltDateGroup[]; action?: (group: AltDateGroup) => Child }) {
  return (
    <ul className="space-y-2">
      {groups.map((g) => (
        <li key={g.label} className="flex items-center justify-between gap-2">
          <span>
            <span className="font-bold">{g.label}</span>
            <span className="block text-sm break-all">
              {g.names.join('、')} ({g.names.length}人)
            </span>
          </span>
          {action?.(g)}
        </li>
      ))}
    </ul>
  )
}
