#!/bin/sh
# Cloudflare に公開する。レビューを通った main の内容だけを公開するための確認をする。
set -eu
cd "$(dirname "$0")/.."

fail() {
  echo "公開を中止しました: $1" >&2
  exit 1
}

[ "$(git rev-parse --abbrev-ref HEAD)" = "main" ] || fail "main ブランチではありません"
[ -z "$(git status --porcelain)" ] || fail "コミットしていない変更があります"
git fetch --quiet origin main || fail "GitHub の最新の状態を確認できません"
[ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] || fail "GitHub の main と一致していません"

npm ci --no-audit --no-fund
npm run lint
npm test
npm run build

printf '%s' 'kanji.go-lilaregard.com に公開します。よければ yes と入力してください: '
read -r answer
[ "$answer" = "yes" ] || fail "yes が入力されませんでした"

npx wrangler deploy
