/** 一人当たりの予定金額 (円) の選択肢。gas/Code.js の BUDGETS とそろえる。 */
export const BUDGET_OPTIONS = [2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000, 10000, 12000, 15000, 20000]

export const budgetLabel = (budget: number) => `${budget.toLocaleString('ja-JP')}円くらい`
