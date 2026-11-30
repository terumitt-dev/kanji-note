// Hono のイベントは対象の型が決まらないので、取り出すところで指定する。
export const inputValue = (e: Event) => (e.target as HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).value
export const inputChecked = (e: Event) => (e.target as HTMLInputElement).checked
