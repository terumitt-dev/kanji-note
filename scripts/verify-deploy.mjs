// 公開した画面が、ビルドしたとおりに配られているかを確認する。使い方: node scripts/verify-deploy.mjs <URL>
// 直前に実行した npm run build の結果 (dist/) と比べる。
import { readFileSync } from 'node:fs'

const url = new URL(process.argv[2] ?? '')
const expected = readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8')
// 初回は証明書や DNS の準備に、更新のときは反映に時間がかかるので、くり返し確認する。
const attempts = Number(process.env.VERIFY_ATTEMPTS ?? 60)
const intervalMs = Number(process.env.VERIFY_INTERVAL_MS ?? 15_000)

// 解析用のプログラムは、ブラウザからの要求にだけ追加されることがあるので、ブラウザに似せる。
const browserHeaders = {
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Safari/605.1.15',
}
const get = (target) => fetch(target, { headers: browserHeaders, signal: AbortSignal.timeout(10_000) })

async function check() {
  const page = await get(url)
  if (page.status !== 200) return `画面の応答が ${page.status} です`
  const html = await page.text()
  if (html !== expected) return '配られた HTML が、ビルドした内容と違います (別の版か、何かが追加されています)'

  const required = {
    'content-security-policy': "frame-ancestors 'none'",
    'x-frame-options': 'DENY',
    'cache-control': 'no-transform',
    'strict-transport-security': 'max-age=',
  }
  for (const [name, value] of Object.entries(required)) {
    if (!page.headers.get(name)?.includes(value)) return `応答ヘッダー ${name} に ${value} がありません`
  }

  const assets = [...expected.matchAll(/(?:src|href)="\.\/(assets\/[^"]+)"/g)].map((m) => m[1])
  if (assets.length === 0) return 'ビルドした HTML に、読み込むファイルが見つかりません'
  for (const asset of assets) {
    const res = await get(new URL(asset, url))
    if (res.status !== 200) return `${asset} の応答が ${res.status} です`
  }
  return null
}

let problem = ''
for (let i = 1; i <= attempts; i++) {
  try {
    problem = await check()
  } catch (error) {
    problem = `接続できません (${error.cause?.code ?? error.name})`
  }
  if (problem === null) {
    console.log(`確認できました: ${url.href}`)
    process.exit(0)
  }
  console.log(`(${i}/${attempts}) ${problem}`)
  if (i < attempts) await new Promise((resolve) => setTimeout(resolve, intervalMs))
}
console.error(`公開した画面を確認できませんでした: ${problem}`)
process.exit(1)
