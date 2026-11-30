import { BUDGET_OPTIONS, budgetLabel } from '../budget.ts'
import { inputValue } from '../events.ts'

export function BudgetSelect({
  value,
  disabled,
  onChange,
}: {
  value: number | null
  disabled?: boolean
  onChange: (budget: number | null) => void
}) {
  return (
    <label className="flex items-center justify-between gap-2 text-sm">
      お一人いくらの予定？
      <select
        value={value ?? ''}
        disabled={disabled}
        onChange={(e) => onChange(inputValue(e) ? Number(inputValue(e)) : null)}
      >
        <option value="">未定</option>
        {BUDGET_OPTIONS.map((budget) => (
          <option key={budget} value={budget}>
            {budgetLabel(budget)}
          </option>
        ))}
      </select>
    </label>
  )
}
