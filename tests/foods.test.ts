import { expect, test } from 'vitest'
import type { VoteResponse } from '../src/api.ts'
import { ALLERGENS, emptyFoodsInput, foodsMessage, foodsToInput, inputToFoods, summarizeFoods } from '../src/foods.ts'

const response = (name: string, foods: VoteResponse['foods']): VoteResponse => ({
  responseId: name,
  name,
  answers: ['yes'],
  foods,
})

test('何も選んでいない入力は、アレルギーは答えていない (null)、文は空で送る', () => {
  expect(inputToFoods(emptyFoodsInput())).toEqual({ allergies: null, dislikes: '', wants: '' })
})

test('「特になし」は空の配列、選んだ品目は決まった順で送る。文の前後の空白は取る', () => {
  expect(inputToFoods({ ...emptyFoodsInput(), none: true })).toEqual({ allergies: [], dislikes: '', wants: '' })
  expect(inputToFoods({ allergies: ['卵', 'えび'], none: false, dislikes: ' ピーマン ', wants: ' 刺身' })).toEqual({
    allergies: ['えび', '卵'],
    dislikes: 'ピーマン',
    wants: '刺身',
  })
  // 「特になし」と品目が両方あっても、特になしを優先する (画面では同時に選べない)。
  expect(inputToFoods({ allergies: ['えび'], none: true, dislikes: '', wants: '' }).allergies).toEqual([])
})

test('保存された値を入力欄の状態に戻せる', () => {
  expect(foodsToInput(null)).toEqual(emptyFoodsInput())
  expect(foodsToInput(undefined)).toEqual(emptyFoodsInput())
  expect(foodsToInput({ allergies: null, dislikes: 'a', wants: 'b' })).toEqual({
    allergies: [],
    none: false,
    dislikes: 'a',
    wants: 'b',
  })
  expect(foodsToInput({ allergies: [], dislikes: '', wants: '' }).none).toBe(true)
  expect(foodsToInput({ allergies: ['えび'], dislikes: '', wants: '' })).toMatchObject({ allergies: ['えび'], none: false })
})

test('アレルギーの選択肢は、表示が義務づけられている 8 品目', () => {
  expect([...ALLERGENS]).toEqual(['えび', 'かに', 'くるみ', '小麦', 'そば', '卵', '乳', '落花生'])
})

const RESPONSES = [
  response('たろう', { allergies: ['卵', 'えび'], dislikes: 'ピーマン', wants: '刺身' }),
  response('はなこ', { allergies: ['えび'], dislikes: '', wants: '' }),
  response('じろう', { allergies: [], dislikes: '', wants: 'うどん' }),
  response('さぶろう', null),
  response('しろう', { allergies: null, dislikes: 'パクチー', wants: '' }),
  response('ごろう', undefined),
]

test('全員分を、品目ごと・特になし・未回答・文に分けてまとめる', () => {
  expect(summarizeFoods(RESPONSES)).toEqual({
    allergies: [
      { item: 'えび', names: ['たろう', 'はなこ'] },
      { item: '卵', names: ['たろう'] },
    ],
    none: ['じろう'],
    unanswered: ['さぶろう', 'しろう', 'ごろう'],
    dislikes: [
      { name: 'たろう', text: 'ピーマン' },
      { name: 'しろう', text: 'パクチー' },
    ],
    wants: [
      { name: 'たろう', text: '刺身' },
      { name: 'じろう', text: 'うどん' },
    ],
  })
})

test('お店に伝える文は、答えのある項目だけを並べ、自己申告であることを書く', () => {
  const message = foodsMessage('忘年会', summarizeFoods(RESPONSES))
  expect(message).toBe(
    [
      '【忘年会】食事のこと',
      '(参加者が自分で答えた内容です。お店には、必ず直接確認してください)',
      '',
      'アレルギー',
      '・えび：たろう、はなこ',
      '・卵：たろう',
      '',
      'アレルギーなし：じろう',
      '',
      'アレルギーは未回答：さぶろう、しろう、ごろう',
      '',
      'その他のアレルギー・苦手な食べ物',
      '・たろう：ピーマン',
      '・しろう：パクチー',
      '',
      '食べたいもの',
      '・たろう：刺身',
      '・じろう：うどん',
    ].join('\n'),
  )
  expect(foodsMessage('会', summarizeFoods([response('a', { allergies: ['乳'], dislikes: '', wants: '' })]))).not.toContain(
    '食べたいもの',
  )
})
