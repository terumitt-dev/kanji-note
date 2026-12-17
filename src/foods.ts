import type { Foods, VoteResponse } from './api.ts'

/** アレルギーの選択肢。消費者庁が表示を義務づけている 8 品目。Apps Script の ALLERGENS とそろえる。 */
export const ALLERGENS = ['えび', 'かに', 'くるみ', '小麦', 'そば', '卵', '乳', '落花生'] as const

/** 苦手な食べ物・食べたいものの文字数の上限。Apps Script の LIMITS.foodText とそろえる。 */
export const MAX_FOOD_TEXT = 100

/** 投票の画面で入力中の食事のこと。none は「アレルギーは特になし」のチェック。 */
export type FoodsInput = { allergies: string[]; none: boolean; dislikes: string; wants: string }

export const emptyFoodsInput = (): FoodsInput => ({ allergies: [], none: false, dislikes: '', wants: '' })

/** 保存されている食事のことを、入力欄の状態にする。null (答えていない) は、何も選んでいない状態。 */
export function foodsToInput(foods: Foods | null | undefined): FoodsInput {
  if (!foods) return emptyFoodsInput()
  return {
    allergies: foods.allergies ?? [],
    none: foods.allergies !== null && foods.allergies.length === 0,
    dislikes: foods.dislikes,
    wants: foods.wants,
  }
}

/** 入力欄の状態を、送る値にする。アレルギーは、「特になし」なら []、何も選んでいなければ null (答えていない)。 */
export function inputToFoods(input: FoodsInput): Foods {
  const picked = ALLERGENS.filter((a) => input.allergies.includes(a))
  return {
    allergies: input.none ? [] : picked.length > 0 ? picked : null,
    dislikes: input.dislikes.trim(),
    wants: input.wants.trim(),
  }
}

/** 会を作った人の画面に出す、全員分のまとめ。 */
export type FoodsSummary = {
  /** アレルギーの品目ごとに、選んだ人。選ばれた品目だけ。ALLERGENS の順。 */
  allergies: { item: string; names: string[] }[]
  /** 「特になし」と答えた人。 */
  none: string[]
  /** アレルギーを答えていない人。 */
  unanswered: string[]
  dislikes: { name: string; text: string }[]
  wants: { name: string; text: string }[]
}

export function summarizeFoods(responses: VoteResponse[]): FoodsSummary {
  const summary: FoodsSummary = { allergies: [], none: [], unanswered: [], dislikes: [], wants: [] }
  const byItem = new Map<string, string[]>()
  for (const r of responses) {
    const foods = r.foods
    if (!foods || foods.allergies === null) summary.unanswered.push(r.name)
    else if (foods.allergies.length === 0) summary.none.push(r.name)
    else for (const item of foods.allergies) byItem.set(item, [...(byItem.get(item) ?? []), r.name])
    if (foods?.dislikes) summary.dislikes.push({ name: r.name, text: foods.dislikes })
    if (foods?.wants) summary.wants.push({ name: r.name, text: foods.wants })
  }
  summary.allergies = ALLERGENS.filter((item) => byItem.has(item)).map((item) => ({ item, names: byItem.get(item)! }))
  return summary
}

/** お店に伝えるための文。LINE やメールに貼って使う。 */
export function foodsMessage(title: string, summary: FoodsSummary): string {
  const lines = [`【${title}】食事のこと`, '(参加者が自分で答えた内容です。お店には、必ず直接確認してください)']
  if (summary.allergies.length > 0) {
    lines.push('', 'アレルギー')
    for (const a of summary.allergies) lines.push(`・${a.item}：${a.names.join('、')}`)
  }
  if (summary.none.length > 0) lines.push('', `アレルギーなし：${summary.none.join('、')}`)
  if (summary.unanswered.length > 0) lines.push('', `アレルギーは未回答：${summary.unanswered.join('、')}`)
  if (summary.dislikes.length > 0) {
    lines.push('', 'その他のアレルギー・苦手な食べ物')
    for (const d of summary.dislikes) lines.push(`・${d.name}：${d.text}`)
  }
  if (summary.wants.length > 0) {
    lines.push('', '食べたいもの')
    for (const w of summary.wants) lines.push(`・${w.name}：${w.text}`)
  }
  return lines.join('\n')
}
