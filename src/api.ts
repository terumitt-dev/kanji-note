import { gasUrl } from './gasUrl.ts'

export type Answer = 'yes' | 'maybe' | 'no'
export type EventInfo = {
  id: string
  title: string
  dates: string[]
  showResponses: boolean
  closed: boolean
  /** 一人当たりの予定金額。null は未定。古い Apps Script は、この項目を返さない。 */
  budget?: number | null
}
/** × を付けた人が選んだ「都合の良い日」。date は "2026-12-20"、time の '' は時間の指定なし。 */
export type AltDate = { date: string; time: string }
/**
 * 食事のこと。allergies の null は「答えていない」、[] は「特になし」。
 * 会を作った人と、回答した本人にだけ返る (ほかの参加者には返らない)。
 */
export type Foods = { allergies: string[] | null; dislikes: string; wants: string }
/**
 * '' は未回答。会を作ったあとに足した候補日では、回答し直すまで '' になる。
 * altDates と foods は、古い Apps Script では返らない。foods の null は、食事のことを答えていない。
 */
export type VoteResponse = {
  responseId: string
  name: string
  answers: (Answer | '')[]
  altDates?: AltDate[]
  foods?: Foods | null
}
export type EventSummary = { id: string; title: string; closed: boolean }

type Actions = {
  verifyOwner: [{ ownerKey: string }, object]
  createEvent: [
    {
      ownerKey: string
      eventId: string
      title: string
      dates: string[]
      showResponses: boolean
      budget: number | null
    },
    { eventId: string },
  ]
  getEvent: [
    { eventId: string; responseId?: string; editToken?: string },
    {
      event: EventInfo
      mine: VoteResponse | null
      responses: VoteResponse[] | null
      /** 都合の良い日を保存できる Apps Script なら true。古い Apps Script は返さない。 */
      acceptsAltDates?: boolean
      /** 食事のことを保存できる Apps Script なら true。古い Apps Script は返さない。 */
      acceptsFoods?: boolean
    },
  ]
  getEventAsOwner: [{ ownerKey: string; eventId: string }, { event: EventInfo; responses: VoteResponse[] }]
  submitResponse: [
    {
      eventId: string
      responseId: string
      editToken: string
      name: string
      answers: Answer[]
      /** 画面に出していた候補日。投票中に候補日が変わっていたら、保存しない。 */
      dates: string[]
      /** × がある回答だけ。× がなければ、Apps Script は保存しない。 */
      altDates?: AltDate[]
      /** 食事のこと。答えていなければ、全部空の値 (allergies は null) を送る。 */
      foods?: Foods
    },
    object,
  ]
  listEvents: [{ ownerKey: string }, { events: EventSummary[] }]
  updateEvent: [
    {
      ownerKey: string
      eventId: string
      title: string
      dates: string[]
      /** 変更の画面を開いたときの候補日。別の端末で変わっていたら、保存しない。 */
      previousDates: string[]
    },
    object,
  ]
  deleteEvent: [{ ownerKey: string; eventId: string }, object]
  /** 別の端末につなぐための、使い捨ての合言葉を作る (10 分・1 回だけ使える)。 */
  createConnectCode: [{ ownerKey: string }, { code: string; expiresAt: number }]
  /** 合言葉と引き換えに、幹事の鍵を受け取る。 */
  redeemConnectCode: [{ code: string }, { ownerKey: string }]
  /** 出した合言葉が使われたかを調べる (waiting: まだ / used: 使われた / gone: もう使えない)。 */
  connectCodeStatus: [{ ownerKey: string; code: string }, { status: 'waiting' | 'used' | 'gone' }]
  setClosed: [{ ownerKey: string; eventId: string; closed: boolean }, object]
  setBudget: [{ ownerKey: string; eventId: string; budget: number | null }, object]
  deleteResponse: [{ ownerKey: string; eventId: string; responseId: string }, object]
}

const MESSAGES: Record<string, string> = {
  forbidden: 'この操作はできません。幹事の鍵を確認してください。',
  not_found: '見つかりません。削除されたか、URL が違います。',
  closed: 'この会の受付は締め切られました。',
  invalid_request: '入力内容を確認してください。',
  invalid_text: '「= + - @」で始まる文字や、改行は使えません。',
  limit_reached: '登録できる件数の上限に達しました。',
  busy: '混み合っています。少し待ってからやり直してください。',
}

const OLD_GAS = 'できませんでした。Apps Script が古いかもしれません。マニュアルの「コードを更新するとき」の手順で更新してください。'

// 操作ごとに変える文。
// 参加者の操作: 「幹事の鍵」は参加者は持っていないので、別の文にする。
// 会の変更と削除: 画面で入力を確かめてから送るので、invalid_request は、ほぼ古い Apps Script (知らない操作)。
const ACTION_MESSAGES: Partial<Record<keyof Actions, Record<string, string>>> = {
  updateEvent: {
    invalid_request: OLD_GAS,
    dates_changed: '別の端末で候補日が変わっています。「やめる」を押して「最新の状態にする」を押してから、やり直してください。',
  },
  deleteEvent: { invalid_request: OLD_GAS },
  createConnectCode: { invalid_request: OLD_GAS },
  connectCodeStatus: { invalid_request: OLD_GAS },
  redeemConnectCode: {
    invalid_request: OLD_GAS,
    invalid_code:
      'この QR コードは使えません。使えるのは、出してから 10 分の間に 1 回だけです。PC の幹事ノートで QR コードを出し直してください。',
  },
  submitResponse: {
    forbidden: 'この回答は、このブラウザからは直せません。会を作った人に、古い回答の削除を頼んでください。',
    dates_changed: '候補日が変わりました。「最新の状態にする」を押して、選び直してから送ってください。',
  },
}

/** Apps Script が返したエラーを、画面に出す文にする。 */
export function errorMessage(action: keyof Actions, error: string | undefined): string {
  const code = error ?? ''
  return ACTION_MESSAGES[action]?.[code] ?? MESSAGES[code] ?? 'エラーが起きました。'
}

/** Apps Script が返したエラー。code で、古い Apps Script かどうかなどを見分ける。 */
export class GasError extends Error {
  readonly code: string
  constructor(message: string, code: string) {
    super(message)
    this.code = code
  }
}

export async function callGas<K extends keyof Actions>(
  gasId: string,
  action: K,
  params: Actions[K][0],
): Promise<Actions[K][1]> {
  const url = gasUrl(gasId, import.meta.env.DEV)
  if (!url) throw new Error('URL が正しくありません。')

  let result: { ok: boolean; data?: unknown; error?: string }
  try {
    // ヘッダーを指定しないことで text/plain になり、Apps Script が受け取れる。
    const res = await fetch(url, {
      method: 'POST',
      body: JSON.stringify({ ...params, action }),
      credentials: 'omit',
      signal: AbortSignal.timeout(30_000),
    })
    result = await res.json()
  } catch {
    throw new Error('通信できませんでした。電波の状態と、ウェブアプリの公開設定を確認してください。')
  }
  if (!result.ok) throw new GasError(errorMessage(action, result.error), result.error ?? '')
  return result.data as Actions[K][1]
}
