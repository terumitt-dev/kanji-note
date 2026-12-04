// gas/Code.js を Node で動かすための、Apps Script の代役。
// 手元の開発サーバーとテストで使う。本物の Google の挙動を保証するものではない。
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import vm from 'node:vm'

// 本物のシートと同じく、先頭の ' は文字列の目印として取り除く。
// ' のない = 始まりは数式になるので、テストで気づけるように例外にする。
function store(value) {
  if (typeof value === 'string' && value.startsWith("'")) return value.slice(1)
  if (typeof value === 'string' && value.startsWith('=')) throw new Error('formula: ' + value)
  return value
}

function createSheet() {
  const rows = []
  return {
    rows,
    appendRow: (values) => void rows.push(values.map(store)),
    deleteRow: (n) => void rows.splice(n - 1, 1),
    getDataRange: () => ({ getValues: () => rows.map((r) => [...r]) }),
    getRange: (row, column) => ({
      setValues: (values) => {
        values.forEach((line, r) => line.forEach((v, i) => (rows[row - 1 + r][column - 1 + i] = store(v))))
      },
    }),
  }
}

export function createFakeGas({ ownerKey } = {}) {
  const sheets = new Map()
  const properties = new Map(ownerKey ? [['OWNER_KEY', ownerKey]] : [])
  /** ロックの中で動いた操作の名前。ロックが要る操作を、テストで確かめるため。 */
  const lockedActions = []
  let current = ''
  const context = vm.createContext({
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ({
        getSheetByName: (name) => sheets.get(name) ?? null,
        insertSheet: (name) => {
          const sheet = createSheet()
          sheets.set(name, sheet)
          return sheet
        },
      }),
      flush: () => {},
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => properties.get(k) ?? null,
        setProperty: (k, v) => void properties.set(k, v),
        deleteProperty: (k) => void properties.delete(k),
      }),
    },
    LockService: {
      getScriptLock: () => ({
        tryLock: () => {
          lockedActions.push(current)
          return true
        },
        releaseLock: () => {},
      }),
    },
    Utilities: {
      getUuid: () => randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      // 本物と同じく、符号付きバイトの配列を返す。
      computeDigest: (algorithm, text) => [...new Int8Array(createHash(algorithm).update(text, 'utf8').digest())],
    },
    ContentService: {
      MimeType: { JSON: 'application/json' },
      createTextOutput: (text) => ({
        text,
        setMimeType() {
          return this
        },
      }),
    },
  })
  vm.runInContext(readFileSync(fileURLToPath(import.meta.resolve('../gas/Code.js')), 'utf8'), context)
  // 期限を確かめるテストのため、Code.js から見た時計だけを進められるようにする。
  vm.runInContext('var __offset = 0; var __now = Date.now; Date.now = function () { return __now() + __offset; };', context)

  return {
    sheets,
    properties,
    lockedActions,
    /** Code.js から見た時計を進める (ミリ秒)。 */
    advanceTime: (ms) => {
      context.__offset += ms
    },
    /** 本文の文字列を渡し、応答の JSON 文字列を受け取る。 */
    post: (contents) => {
      try {
        current = JSON.parse(contents).action ?? ''
      } catch {
        current = ''
      }
      return context.doPost({ postData: { contents } }).text
    },
  }
}
