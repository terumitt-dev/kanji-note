export function createFakeGas(options?: { ownerKey?: string }): {
  sheets: Map<string, { rows: string[][] }>
  /** ロックの中で動いた操作の名前 (呼ばれた順)。 */
  lockedActions: string[]
  post(contents: string): string
}
