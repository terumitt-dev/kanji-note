import { expect, test } from 'vitest'
import { dateLabel } from '../src/dates.ts'
import { gasUrl, parseGasInput } from '../src/gasUrl.ts'
import { eventHash, parseRoute } from '../src/route.ts'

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
