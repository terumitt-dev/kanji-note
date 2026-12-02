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
export type VoteResponse = { responseId: string; name: string; answers: Answer[] }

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
    { event: EventInfo; mine: VoteResponse | null; responses: VoteResponse[] | null },
  ]
  getEventAsOwner: [{ ownerKey: string; eventId: string }, { event: EventInfo; responses: VoteResponse[] }]
  submitResponse: [
    { eventId: string; responseId: string; editToken: string; name: string; answers: Answer[] },
    object,
  ]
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

// 参加者の操作で返るエラー。「幹事の鍵」は参加者は持っていないので、別の文にする。
const PARTICIPANT_MESSAGES: Partial<Record<keyof Actions, Record<string, string>>> = {
  submitResponse: {
    forbidden: 'この回答は、このブラウザからは直せません。会を作った人に、古い回答の削除を頼んでください。',
  },
}

/** Apps Script が返したエラーを、画面に出す文にする。 */
export function errorMessage(action: keyof Actions, error: string | undefined): string {
  const code = error ?? ''
  return PARTICIPANT_MESSAGES[action]?.[code] ?? MESSAGES[code] ?? 'エラーが起きました。'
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
  if (!result.ok) throw new Error(errorMessage(action, result.error))
  return result.data as Actions[K][1]
}
