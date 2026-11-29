import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { mockGas } from './mock/vitePlugin.js'

// 公開版では、通信先を自分自身と Apps Script に限定する。
// 開発サーバーは React の更新用スクリプトが必要なので、ビルド時だけ入れる。
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      {
        tag: 'meta',
        attrs: {
          'http-equiv': 'Content-Security-Policy',
          content:
            "default-src 'self'; connect-src 'self' https://script.google.com https://script.googleusercontent.com; base-uri 'none'; form-action 'none'",
        },
        injectTo: 'head-prepend',
      },
    ],
  }
}

export default defineConfig({
  // GitHub Pages の /kanji-note/ 配下でも動くよう、相対パスにする。
  base: './',
  plugins: [react(), mockGas(), contentSecurityPolicy()],
})
