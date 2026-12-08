import { useEffect } from 'hono/jsx/dom'
import { Button, Card } from '../components/ui.tsx'

const TITLE = 'このアプリとデータについて'

export function About() {
  useEffect(() => {
    document.title = TITLE
  }, [])
  return (
    <>
      <Button variant="sub" onClick={() => history.back()}>
        ← 前の画面に戻る
      </Button>
      <h1 className="text-2xl font-bold">{TITLE}</h1>
      <p className="text-sm">
        飲み会の日程調整と集金を手伝うアプリです。画面を配る仕組みは、入力された内容を受け取りません。画面には、利用状況を調べるプログラムを入れていません。
      </p>
      <p className="text-sm">
        画面の配信には Cloudflare を使っていて、アクセス数などの集計や通信の記録が扱われます。アプリの作者は、その集計を見ることがあります。回答の保存には Google のサービスを使い、そこにも通信の記録が残ることがあります。
      </p>

      <Card title="日程調整の回答">
        <List
          items={[
            '会の名前、候補日、予定金額、名前、出欠の返事 (OK・調整中・ごめん) は、会を作った人の Google スプレッドシートに保存します。',
            '会を作った人は、すべての回答を見られます。会の設定によっては、招待状の URL を知っている人にも、名前と回答が見えます。',
            '回答を消したいときは、会を作った人に依頼してください。参加者の画面からは消せません。',
            '回答を直すための情報は、参加者のブラウザに保存します。',
          ]}
        />
      </Card>

      <Card title="集金と、会を作る人の設定">
        <List
          items={[
            '集金の金額、名前、支払い状況は、会を作った人のブラウザだけに保存します。外部には送りません。',
            '会を作った人が「連絡文」をコピーして送った内容は、受け取った人に見えます。',
            'ブラウザのデータは消えることがあります。集金は早めに済ませ、控えが必要なら連絡文をコピーして残してください。',
            '会を作るための鍵もブラウザに保存します。共用の端末では、会を作る設定をしないでください。',
          ]}
        />
      </Card>

      <Card title="ご注意">
        <List
          items={[
            'ログインがないため、本人確認はできません。身内の飲み会向けです。',
            '招待状の URL は誰でも作れます。心当たりのない URL では入力しないでください。',
            '名前は本名でなくてかまいません。住所や電話番号などは入力しないでください。',
            '個人が作ったアプリで、動作の保証はありません。大事な内容は、会を作った人にも直接確認してください。',
          ]}
        />
      </Card>
    </>
  )
}

function List({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-2 pl-5 text-sm">
      {items.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  )
}
