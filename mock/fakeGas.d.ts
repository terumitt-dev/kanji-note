export function createFakeGas(options?: { ownerKey?: string }): {
  sheets: Map<string, { rows: string[][] }>
  post(contents: string): string
}
