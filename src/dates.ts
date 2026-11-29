const WEEKDAYS = '日月火水木金土'

/** "2026-12-18" と "19:00" を "12/18(金) 19:00" にする。表が横に広がらないよう、年は省く。 */
export function dateLabel(date: string, time: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(y, m - 1, d).getDay()]
  return `${m}/${d}(${weekday})${time ? ` ${time}` : ''}`
}
