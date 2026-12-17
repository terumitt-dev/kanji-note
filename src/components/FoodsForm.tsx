import { ALLERGENS, type FoodsInput, MAX_FOOD_TEXT } from '../foods.ts'
import { inputChecked, inputValue } from '../events.ts'

/**
 * 参加者が、アレルギー・苦手な食べ物・食べたいものを答える欄。どれも答えなくてよい。
 * 参加者も開く画面なので、会を作った人のことは「この会を作った人」と呼ぶ。
 */
export function FoodsForm({ value, onChange }: { value: FoodsInput; onChange: (value: FoodsInput) => void }) {
  const toggle = (item: string, checked: boolean) =>
    onChange({
      ...value,
      allergies: checked ? [...value.allergies, item] : value.allergies.filter((a) => a !== item),
      // 何かを選んだら「特になし」は外す。
      none: checked ? false : value.none,
    })

  return (
    <div className="space-y-3 rounded-lg bg-stone-100 p-3">
      <p className="font-bold">食事のこと (答えなくても送れます)</p>
      <p className="text-sm">
        この内容は、この会を作った人にだけ伝わります。ほかの参加者には見えません。お店には、必ず直接確認してください。
      </p>
      <fieldset className="space-y-2">
        <legend className="mb-1 text-sm">アレルギー</legend>
        <div className="grid grid-cols-2 gap-x-2">
          {ALLERGENS.map((item) => (
            <label key={item} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={value.allergies.includes(item)}
                onChange={(e) => toggle(item, inputChecked(e))}
              />
              {item}
            </label>
          ))}
        </div>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.none}
            // 「特になし」を選んだら、ほかの選択は外す。
            onChange={(e) => onChange({ ...value, none: inputChecked(e), allergies: inputChecked(e) ? [] : value.allergies })}
          />
          アレルギーは特になし
        </label>
      </fieldset>
      <label className="block text-sm">
        その他のアレルギー・苦手な食べ物
        <input
          value={value.dislikes}
          onChange={(e) => onChange({ ...value, dislikes: inputValue(e) })}
          maxLength={MAX_FOOD_TEXT}
          autoComplete="off"
        />
      </label>
      <label className="block text-sm">
        食べたいもの
        <input
          value={value.wants}
          onChange={(e) => onChange({ ...value, wants: inputValue(e) })}
          maxLength={MAX_FOOD_TEXT}
          autoComplete="off"
        />
      </label>
    </div>
  )
}
