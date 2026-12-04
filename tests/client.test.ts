import { expect, test } from 'vitest'
import { candidateLabels, editedDates, monthCells, shiftMonth, TIME_OPTIONS, toggleDate } from '../src/calendar.ts'
import { dateLabel } from '../src/dates.ts'
import { gasUrl, parseGasInput } from '../src/gasUrl.ts'
import { errorMessage } from '../src/api.ts'
import { connectHash, eventHash, isParticipantPage, parseConnectLink, parseRoute } from '../src/route.ts'
import { qrModules } from '../src/components/QrCode.tsx'
import { decodeModules } from './qrDecode.ts'

const ID = 'AKfycb' + 'x'.repeat(40)

test('正規のウェブアプリの URL だけを受け付ける', () => {
  expect(parseGasInput(` https://script.google.com/macros/s/${ID}/exec `, false)).toBe(ID)
  for (const bad of [
    `http://script.google.com/macros/s/${ID}/exec`,
    `https://script.google.com.example.com/macros/s/${ID}/exec`,
    `https://example.com/macros/s/${ID}/exec`,
    `https://script.google.com/macros/s/${ID}/dev`,
    'mock',
  ]) {
    expect(parseGasInput(bad, false)).toBeNull()
  }
})

test('デプロイ ID だけを貼っても受け付ける', () => {
  expect(parseGasInput(` ${ID} `, false)).toBe(ID)
  for (const bad of ['AKfyshort', 'x'.repeat(60), `${ID}/exec`, `${ID}?a=1`]) {
    expect(parseGasInput(bad, false)).toBeNull()
  }
})

test('ID から別の送り先は作れず、偽の GAS は開発時だけ使える', () => {
  expect(gasUrl(ID, false)).toBe(`https://script.google.com/macros/s/${ID}/exec`)
  expect(gasUrl('../../evil.example.com/aaaaaaaaaaaa', false)).toBeNull()
  expect(gasUrl('mock', false)).toBeNull()
  expect(gasUrl('mock', true)).toBe('/mock-gas/exec')
})

test('URL の組み立てと読み取りが一致する', () => {
  expect(parseRoute(eventHash('vote', ID, 'abc'))).toEqual({ page: 'vote', gasId: ID, eventId: 'abc' })
  expect(parseRoute(eventHash('admin', ID, 'abc'))).toEqual({ page: 'admin', gasId: ID, eventId: 'abc' })
  expect(parseRoute('#/e?g=only')).toEqual({ page: 'home' })
})

test('候補日に曜日を付ける', () => {
  expect(dateLabel('2026-12-18', '19:00')).toBe('12/18(金) 19:00')
  expect(dateLabel('2026-12-19', '')).toBe('12/19(土)')
})

test('カレンダーは日曜始まりで、月の日数だけマスがある', () => {
  const cells = monthCells({ year: 2026, month: 12 })
  expect(cells.slice(0, 3)).toEqual([null, null, '2026-12-01'])
  expect(cells.filter(Boolean)).toHaveLength(31)
  expect(monthCells({ year: 2028, month: 2 }).filter(Boolean)).toHaveLength(29)
})

test('月の移動は年をまたぐ', () => {
  expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 })
  expect(shiftMonth({ year: 2027, month: 1 }, -1)).toEqual({ year: 2026, month: 12 })
})

test('タップで追加と取り消しができ、日付順に並ぶ', () => {
  const picked = toggleDate(toggleDate([], '2026-12-11'), '2026-12-04')
  expect(picked.map((p) => p.date)).toEqual(['2026-12-04', '2026-12-11'])
  expect(toggleDate(picked, '2026-12-04')).toEqual([{ date: '2026-12-11' }])
})

test('個別の時間は、まとめて設定した時間より優先する', () => {
  const picked = [{ date: '2026-12-04' }, { date: '2026-12-11', time: '18:00' }, { date: '2026-12-18', time: '' }]
  expect(candidateLabels(picked, '19:00')).toEqual(['12/4(金) 19:00', '12/11(金) 18:00', '12/18(金)'])
})

test('時間の選択肢は 10:00 から 23:30 まで', () => {
  expect([TIME_OPTIONS[0], TIME_OPTIONS.at(-1), TIME_OPTIONS.length]).toEqual(['10:00', '23:30', 28])
})

test('説明ページを開ける', () => {
  expect(parseRoute('#/about')).toEqual({ page: 'about' })
})

test('アプリの名前「幹事ノート」は、参加者も開く画面には出さない', () => {
  expect(isParticipantPage('vote')).toBe(true)
  expect(isParticipantPage('about')).toBe(true)
  for (const page of ['home', 'admin', 'money'] as const) expect(isParticipantPage(page)).toBe(false)
})

test('参加者の回答が拒否されたとき、幹事の鍵の確認を求めない', () => {
  expect(errorMessage('submitResponse', 'forbidden')).not.toContain('幹事')
  expect(errorMessage('setClosed', 'forbidden')).toContain('幹事の鍵')
  expect(errorMessage('submitResponse', 'closed')).toBe('この会の受付は締め切られました。')
  expect(errorMessage('getEvent', undefined)).toBe('エラーが起きました。')
})

test('候補日の変更は、残す日を前に、足す日を後ろに並べる', () => {
  expect(editedDates(['12/18', '12/19'], [false, true], ['12/25'])).toEqual({ dates: ['12/19', '12/25'], error: '' })
})

test('候補日の変更で、同じ候補日や、0 件や、上限を超えるものは止める', () => {
  expect(editedDates(['12/18'], [true], ['12/18']).error).toContain('すでに候補にあります')
  expect(editedDates(['12/18'], [false], []).error).not.toBe('')
  const many = Array.from({ length: 20 }, (_, i) => `1/${i + 1}`)
  expect(editedDates(many, many.map(() => true), ['2/1']).error).toContain('20 件まで')
})

test('会の変更と削除が古い Apps Script で拒否されたら、更新を案内する', () => {
  expect(errorMessage('updateEvent', 'invalid_request')).toContain('コードを更新するとき')
  expect(errorMessage('deleteEvent', 'invalid_request')).toContain('コードを更新するとき')
  expect(errorMessage('submitResponse', 'dates_changed')).toContain('候補日が変わりました')
})

const CODE = 'c'.repeat(64)

test('つなぐための URL の組み立てと読み取りが一致し、形の違うものは受け付けない', () => {
  expect(parseConnectLink(connectHash(ID, CODE))).toEqual({ gasId: ID, code: CODE })
  for (const bad of [
    eventHash('admin', ID, 'abc'),
    `#/connect?g=${ID}`,
    `#/connect?c=${CODE}`,
    `#/connect?g=${ID}&c=${'c'.repeat(63)}`,
    `#/connect?g=${ID}&c=${'C'.repeat(64)}`,
  ]) {
    expect(parseConnectLink(bad)).toBeNull()
  }
  // つなぐための URL は、どの画面にもならない (最初の画面になる)。
  expect(parseRoute(connectHash(ID, CODE))).toEqual({ page: 'home' })
})

test('QR コードは、読み取ると元の URL に戻る', () => {
  const url = `https://kanji-note.example.com/${connectHash(ID, CODE)}`
  expect(decodeModules(qrModules(url).data)).toBe(url)
})

test('合言葉の誤りと古い Apps Script は、出し直しや更新を案内する', () => {
  expect(errorMessage('redeemConnectCode', 'invalid_code')).toContain('出し直して')
  expect(errorMessage('createConnectCode', 'invalid_request')).toContain('Apps Script が古い')
  expect(errorMessage('redeemConnectCode', 'invalid_request')).toContain('Apps Script が古い')
})
