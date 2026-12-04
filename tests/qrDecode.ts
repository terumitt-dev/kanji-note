import jsQR from 'jsqr'

/** 白黒のマスの並びを画像にして、本物の読み取りの部品 (jsQR) で読み直す。読めなければ null。 */
export function decodeModules(data: boolean[][]): string | null {
  const scale = 4
  const size = data.length * scale
  const pixels = new Uint8ClampedArray(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const value = data[Math.floor(y / scale)][Math.floor(x / scale)] ? 0 : 255
      pixels.set([value, value, value, 255], (y * size + x) * 4)
    }
  }
  return jsQR(pixels, size, size)?.data ?? null
}

/** 画面に描いた QR コード (svg の path) を、マスの並びに戻す。 */
export function modulesFromSvg(svg: SVGSVGElement): boolean[][] {
  const size = Number(svg.getAttribute('viewBox')!.split(' ')[2])
  const data = Array.from({ length: size }, () => Array<boolean>(size).fill(false))
  for (const [, x, y] of svg.querySelector('path')!.getAttribute('d')!.matchAll(/M(\d+) (\d+)/g)) {
    data[Number(y)][Number(x)] = true
  }
  return data
}
