export function createFakeGas(options?: { ownerKey?: string }): {
  sheets: Map<string, { rows: string[][] }>
  /** スクリプトのプロパティ (幹事の鍵や、別の端末につなぐ合言葉)。 */
  properties: Map<string, string>
  /** Code.js から見た時計を進める (ミリ秒)。 */
  advanceTime(ms: number): void
  /** ロックの中で動いた操作の名前 (呼ばれた順)。 */
  lockedActions: string[]
  post(contents: string): string
}
