// Cloudflare Workers で画面を配るサーバー。
// 画面のファイルに安全用の応答ヘッダーを付けて返すだけで、回答や集金の情報は受け取らない
// (回答は、ブラウザから幹事の Apps Script に直接送る)。
import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'

/** wrangler.jsonc の assets で指定した、ビルド済みのファイル。 */
export type Env = { ASSETS: { fetch(request: Request): Promise<Response> } }

// no-transform は、Cloudflare が配信の途中で HTML を書き換えないようにする指定。
// ドメインの設定でアクセス解析が有効でも、解析用のプログラムを追加させない。
// 圧縮も止まるので、小さい HTML にだけ付ける。
const HTML_CACHE_CONTROL = 'public, max-age=0, must-revalidate, no-transform'

const app = new Hono<{ Bindings: Env }>()

app.use(
  secureHeaders({
    contentSecurityPolicy: {
      defaultSrc: ["'self'"],
      // 通信先は、自分自身と Apps Script だけにする。
      connectSrc: ["'self'", 'https://script.google.com', 'https://script.googleusercontent.com'],
      objectSrc: ["'none'"],
      baseUri: ["'none'"],
      formAction: ["'none'"],
      // ほかのサイトに埋め込んで操作させる手口を防ぐ。HTML の meta では指定できない。
      frameAncestors: ["'none'"],
    },
    xFrameOptions: 'DENY',
    referrerPolicy: 'no-referrer',
    // このホストだけに適用する。親ドメインのほかのサービスには影響させない。
    strictTransportSecurity: 'max-age=31536000',
    permissionsPolicy: { camera: [], microphone: [], geolocation: [] },
  }),
)

// 画面のファイルを返すだけなので、読み取り以外は受け付けない。
app.on(['GET', 'HEAD'], '*', async (c) => {
  const asset = await c.env.ASSETS.fetch(c.req.raw)
  // 取得した応答はヘッダーを書き換えられないので、作り直す。
  const response = new Response(asset.body, asset)
  if (response.headers.get('content-type')?.startsWith('text/html')) {
    response.headers.set('cache-control', HTML_CACHE_CONTROL)
  }
  return response
})

export default app
