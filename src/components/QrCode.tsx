import { encode } from 'uqr'

/**
 * QR コードを、この端末の中だけで作って描く。中身 (つなぐための合言葉) を外のサービスに送らないため。
 * 部品は uqr (MIT ライセンス)。
 */
export function QrCode({ text, label }: { text: string; label: string }) {
  const { data, size } = qrModules(text)
  const path = data
    .flatMap((row, y) => row.map((dark, x) => (dark ? `M${x} ${y}h1v1h-1z` : '')))
    .join('')
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${size} ${size}`}
      className="h-64 w-64 max-w-full bg-white"
      shape-rendering="crispEdges"
    >
      <path d={path} fill="#000" />
    </svg>
  )
}

/** 白黒のマスの並び。周りの白い余白は、読み取りに必要な 4 マス分にする。テストで読み取り直すのにも使う。 */
export const qrModules = (text: string) => encode(text, { ecc: 'M', border: 4 })
