// 集金の計算。お金の情報は幹事のブラウザだけに置き、Apps Script には送らない。

export type Weight = 'more' | 'normal' | 'less'

/** 割合は 多め 1.5 : 普通 1 : 少なめ 0.5。小数の誤差を避けるため、2 倍した整数で持つ。 */
export const WEIGHTS: Record<Weight, { label: string; units: number }> = {
  more: { label: '多め', units: 3 },
  normal: { label: '普通', units: 2 },
  less: { label: '少なめ', units: 1 },
}

export const ROUND_UNITS = [100, 500, 1000]
export const MAX_TOTAL = 10_000_000
export const MAX_MEMBERS = 100

export type Member = {
  id: string
  name: string
  weight: Weight
  /** 受け取った金額。null は未払い。あとで金額が変わっても、差が分かるように金額で持つ。 */
  paid: number | null
  /** 投票から取り込んだ人の回答 ID。同じ回答を二重に取り込まないために使う。 */
  responseId?: string
}

export type Money = { total: number; roundUnit: number; members: Member[] }

export const emptyMoney = (): Money => ({ total: 0, roundUnit: 500, members: [] })

const isYen = (value: unknown): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= MAX_TOTAL

/** 保存されていた内容を確かめる。壊れた項目は初期値にして、読めない人は除く。 */
export function sanitizeMoney(value: unknown): Money {
  const saved = (value ?? {}) as Partial<Record<keyof Money, unknown>>
  const members = Array.isArray(saved.members) ? (saved.members as (Partial<Member> | null)[]) : []
  return {
    total: isYen(saved.total) ? saved.total : 0,
    roundUnit: ROUND_UNITS.includes(saved.roundUnit as number) ? (saved.roundUnit as number) : 500,
    members: members
      .filter(
        (m): m is Member =>
          !!m && typeof m.id === 'string' && typeof m.name === 'string' && Object.hasOwn(WEIGHTS, m.weight ?? ''),
      )
      .slice(0, MAX_MEMBERS)
      .map(({ id, name, weight, paid, responseId }) => ({
        id,
        name,
        weight,
        paid: isYen(paid) ? paid : null,
        ...(typeof responseId === 'string' ? { responseId } : {}),
      })),
  }
}

/** 全角の数字やカンマを含む入力から、金額を取り出す。 */
export function parseYen(input: string): number {
  const digits = input.normalize('NFKC').replace(/\D/g, '')
  return Math.min(Number(digits), MAX_TOTAL)
}

/** 区分ごとの金額。切り上げるので、合計は会計の金額以上になる。 */
export function shares({ total, roundUnit, members }: Money): Record<Weight, number> {
  const allUnits = members.reduce((sum, m) => sum + WEIGHTS[m.weight].units, 0)
  const share = (weight: Weight) =>
    allUnits === 0 ? 0 : Math.ceil((total * WEIGHTS[weight].units) / (allUnits * roundUnit)) * roundUnit
  return { more: share('more'), normal: share('normal'), less: share('less') }
}

export function summarize(money: Money) {
  const amount = shares(money)
  let collect = 0 // 全員分の合計
  let received = 0
  let remaining = 0 // これから集める額
  let refund = 0 // 受け取りすぎていて、返す額
  let unpaidCount = 0
  for (const member of money.members) {
    const due = amount[member.weight]
    const diff = due - (member.paid ?? 0)
    collect += due
    received += member.paid ?? 0
    if (diff > 0) {
      remaining += diff
      unpaidCount++
    } else refund -= diff
  }
  return { amount, collect, surplus: collect - money.total, received, remaining, refund, unpaidCount }
}

export const yen = (value: number) => `${value.toLocaleString('ja-JP')}円`

/** LINE などに貼る連絡文。withNames が false なら、名前と支払い状況を載せない。 */
export function collectionMessage(title: string, money: Money, withNames: boolean): string {
  const { amount, remaining, unpaidCount } = summarize(money)
  const lines = [`【${title}の集金】`]
  if (withNames) {
    for (const member of money.members) {
      const due = amount[member.weight]
      const status =
        member.paid === null
          ? ''
          : member.paid === due
            ? ' ✅'
            : member.paid < due
              ? ` (受け取り済み ${yen(member.paid)}、あと ${yen(due - member.paid)})`
              : ` ✅ (${yen(member.paid - due)}お返しします)`
      lines.push(`${member.name}：${yen(due)}${status}`)
    }
    lines.push(unpaidCount === 0 ? '全員分そろいました。ありがとうございます！' : `未払いは${unpaidCount}人、残り${yen(remaining)}です`)
  } else {
    for (const weight of Object.keys(WEIGHTS) as Weight[]) {
      if (money.members.some((m) => m.weight === weight)) lines.push(`${WEIGHTS[weight].label}：${yen(amount[weight])}`)
    }
    lines.push('よろしくお願いします！')
  }
  return lines.join('\n')
}

/** 改行や読点で区切った名前の一覧を分ける。 */
export function splitNames(input: string): string[] {
  return input
    .split(/[\n,、，]/)
    .map((name) => name.trim().slice(0, 20))
    .filter(Boolean)
}
