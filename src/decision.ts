import { budgetLabel } from './budget.ts'

/**
 * 開催日が決まったことを知らせる連絡文。LINE、メール、Slack など、どこに貼っても読める文にする。
 * 参加者の名前や回答は載せない (回答を参加者に見せない会もあるため)。
 */
export function decisionMessage(title: string, date: string, budget: number | null | undefined): string {
  const lines = [`【${title}】`, '日程が決まりました！', `日時：${date}`]
  if (budget) lines.push(`お一人：${budgetLabel(budget)}（予定）`)
  lines.push('よろしくお願いします！')
  return lines.join('\n')
}
