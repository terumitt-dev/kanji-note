import { defineConfig } from 'vite'
import { mockGas } from './mock/vitePlugin.js'

export default defineConfig({
  // どの階層で配信しても動くよう、相対パスにする。
  base: './',
  oxc: { jsx: { runtime: 'automatic', importSource: 'hono/jsx/dom' } },
  // 公開版の通信先の制限などの応答ヘッダーは、worker/index.ts で付ける。
  plugins: [mockGas()],
})
