const MANUAL_URL = 'https://github.com/terumitt-dev/kanji-note/blob/main/docs/setup.md'

export function SetupGuide() {
  return (
    <div className="space-y-3 text-sm">
      <p>
        最初の 1 回だけ、回答を保存するスプレッドシートを準備します。<b>パソコン</b>で、個人の Google アカウントを使ってください。
      </p>
      <ol className="list-decimal space-y-3 pl-5">
        <li>
          <b>スプシにコードを入れる</b>
          <p>
            <ManualLink>マニュアル</ManualLink>の手順 1 と 2 で、コードと設定ファイルを入れます。
          </p>
        </li>
        <li>
          <b>ウェブアプリとして公開する</b>
          <p>
            スプシの「拡張機能」→「Apps Script」→「デプロイ」→「新しいデプロイ」→ 種類は「ウェブアプリ」。実行するユーザーは「自分」、アクセスできるユーザーは「全員」にします。
          </p>
        </li>
        <li>
          <b>アクセスを許可する</b>
          <p>
            「確認されていません」という警告が出ます。進み方と、許可してよい権限は、<ManualLink>マニュアル</ManualLink>で確認してください。
          </p>
        </li>
        <li>
          <b>URL と鍵を、下の欄に入れる</b>
          <p>鍵は、スプシを再読み込みして、メニュー「幹事ノート」→「幹事の鍵を表示」で出します。</p>
        </li>
      </ol>
    </div>
  )
}

function ManualLink({ children }: { children: string }) {
  return (
    <a className="underline" href={MANUAL_URL} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}
