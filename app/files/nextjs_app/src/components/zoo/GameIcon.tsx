/* ============================================================
 * ゲーム画面(動物園・育成パネル・図鑑)で使う、小さなアイコン
 *
 * - 絵文字の代わりに使う。ゲームの絵に合わせたドット絵を、SVG の四角で描く(画像ファイルは使わない)
 * - PixelIcon: ドット絵のアイコン。絵は下の ICONS に、1文字 = 1ドットで書く
 *     '.' は透明。'c' は文字と同じ色(currentColor)。ほかの文字は PALETTE の色
 * - AreaBadge: エリアの印。そのエリアの背景を、小さく丸く切り取って見せる
 * ============================================================ */

import type { CSSProperties } from 'react'
import { findAreaDef } from '@/lib/zooAreas'
import type { AreaType } from '@/lib/zooAreas'

// ===== 色 =====
const PALETTE: Record<string, string> = {
  k: '#2b2235', // 輪郭
  w: '#fffaf0', // 白
  y: '#f2c14e', // 黄色
  o: '#e8833a', // オレンジ
  b: '#8b5e34', // 茶色
  g: '#5fae4a', // 緑
  G: '#7bd85a', // 明るい緑
  u: '#4f8fd8', // 青
  p: '#ff7aa2', // ピンク
  r: '#d9473b', // 赤
  s: '#fff6b0', // 光(うすい黄色)
  n: '#4a4f6e', // 灰色
}

// ===== 絵(1文字 = 1ドット。行の長さはそろえる) =====
const ICONS = {
  // タスク(バインダー)
  tasks: [
    '...kkkkk...',
    '..kyyyyyk..',
    '.kkkkkkkkk.',
    '.kwwwwwwwk.',
    '.kwkkkkkwk.',
    '.kwwwwwwwk.',
    '.kwkkkkkwk.',
    '.kwwwwwwwk.',
    '.kwkkkwwwk.',
    '.kwwwwwwwk.',
    '.kkkkkkkkk.',
  ],
  // 育成(卵からのぞくひよこ)
  egg: [
    '...kkkkk...',
    '..kyyyyyk..',
    '.kyyykyyyk.',
    '.kyyyyyook.',
    '.kyyyyyyk..',
    'kwkwkwkwkwk',
    'kwwwwwwwwwk',
    'kwwwwwwwwwk',
    'kwwwwwwwwwk',
    '.kwwwwwwwk.',
    '..kkkkkkk..',
  ],
  // エリアマップ(折りたたんだ地図と、目印)
  map: [
    'kkkkkkkkkkkk',
    'kgggkuuuukgk',
    'kgggkuuuukgk',
    'kggrkuuuukgk',
    'kgrrrkuuukgk',
    'kggrkuuuukgk',
    'kgggkuuuukgk',
    'kgggkuuuukgk',
    'kkkkkkkkkkkk',
  ],
  // 図鑑(開いた本)
  book: [
    '.kkkk..kkkk.',
    'kwwwwkkwwwwk',
    'kwkkwkkwkkwk',
    'kwwwwkkwwwwk',
    'kwkkwkkwkkwk',
    'kwwwwkkwwwwk',
    'kwkwwkkwkkwk',
    'kwwwwkkwwwwk',
    'kbbbbbbbbbbk',
    'kkkkkkkkkkkk',
  ],
  // 足あと(動物)
  paw: [
    '.kk.....kk.',
    'kbbk...kbbk',
    'kbbk.k.kbbk',
    '.kk.kbk.kk.',
    '...kbbbk...',
    '..kbbbbbk..',
    '.kbbbbbbbk.',
    '.kbbbbbbbk.',
    '..kkbbbkk..',
    '....kkk....',
  ],
  // 鍵(まだ開園していない)
  lock: [
    '...kkkk...',
    '..kk..kk..',
    '..k....k..',
    '..k....k..',
    '.kkkkkkkk.',
    '.kyyyyyyk.',
    '.kyyykyyk.',
    '.kyyykyyk.',
    '.kyyyyyyk.',
    '.kkkkkkkk.',
  ],
  // 星
  star: [
    '....k....',
    '...kyk...',
    'kkkkyykkk',
    'kyyyyyyyk',
    '.kyyyyyk.',
    '..kyyyk..',
    '.kyykyyk.',
    '.kyk.kyk.',
    '.kk...kk.',
  ],
  // きらきら
  sparkle: [
    '...s...',
    '...s...',
    '..sss..',
    'sssssss',
    '..sss..',
    '...s...',
    '...s...',
  ],
  // チェック
  check: [
    '.......kk',
    '......kGk',
    'kk...kGk.',
    'kGk.kGk..',
    '.kGkGk...',
    '..kGk....',
    '...k.....',
  ],
  // 閉じる(文字と同じ色)
  close: [
    'cc....cc',
    'ccc..ccc',
    '.cccccc.',
    '..cccc..',
    '..cccc..',
    '.cccccc.',
    'ccc..ccc',
    'cc....cc',
  ],
  // 右向きの矢印(文字と同じ色)
  arrow: [
    '....c...',
    '....cc..',
    'ccccccc.',
    'cccccccc',
    'ccccccc.',
    '....cc..',
    '....c...',
  ],
  // ハート
  heart: [
    '.kk...kk.',
    'kppk.kppk',
    'kpwpkpppk',
    'kpppppppk',
    '.kpppppk.',
    '..kpppk..',
    '...kpk...',
    '....k....',
  ],
  // スマートフォン(画面を回す案内)
  phone: [
    'kkkkkkk',
    'knnnnnk',
    'kuuuuuk',
    'kuuuuuk',
    'kuuuuuk',
    'kuuuuuk',
    'kuuuuuk',
    'knnnnnk',
    'knnwnnk',
    'kkkkkkk',
  ],
} satisfies Record<string, string[]>

export type PixelIconName = keyof typeof ICONS

// ドット絵の四角の一覧(同じ色が横に続くところは、1つの四角にまとめる)
function pixelRects(rows: string[]): { x: number; y: number; w: number; fill: string }[] {
  const rects: { x: number; y: number; w: number; fill: string }[] = []
  rows.forEach((row, y) => {
    let x = 0
    while (x < row.length) {
      const ch = row[x]
      if (ch === '.' || ch === ' ') {
        x++
        continue
      }
      let end = x + 1
      while (end < row.length && row[end] === ch) end++
      rects.push({ x, y, w: end - x, fill: ch === 'c' ? 'currentColor' : (PALETTE[ch] ?? 'currentColor') })
      x = end
    }
  })
  return rects
}

// ドット絵のアイコン。size は高さ(px)。横は絵の縦横比に合わせる
export function PixelIcon({
  name,
  size = 16,
  className,
  style,
  label,
}: {
  name: PixelIconName
  size?: number
  className?: string
  style?: CSSProperties
  label?: string // 読み上げ用の名前。なければ飾りとして扱う
}) {
  const rows = ICONS[name]
  const h = rows.length
  const w = Math.max(...rows.map((r) => r.length))
  return (
    <svg
      className={`pixel-icon${className ? ` ${className}` : ''}`}
      width={(size * w) / h}
      height={size}
      viewBox={`0 0 ${w} ${h}`}
      shapeRendering="crispEdges"
      style={{ display: 'inline-block', verticalAlign: '-0.15em', flexShrink: 0, ...style }}
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {pixelRects(rows).map((r, i) => (
        <rect key={i} x={r.x} y={r.y} width={r.w} height={1} fill={r.fill} />
      ))}
    </svg>
  )
}

// PixiJS などで、同じ絵を自分で描くときに使う(1ドットごとの色。透明は null)
export function pixelIconDots(name: PixelIconName): { width: number; height: number; dots: (string | null)[][] } {
  const rows = ICONS[name]
  return {
    width: Math.max(...rows.map((r) => r.length)),
    height: rows.length,
    dots: rows.map((row) => [...row].map((ch) => (ch === '.' || ch === ' ' ? null : (PALETTE[ch] ?? '#ffffff')))),
  }
}

// エリアの印。そのエリアの背景(壁紙)を、小さく丸く切り取って見せる
export function AreaBadge({ type, size = 18, label }: { type: AreaType; size?: number; label?: string }) {
  const def = findAreaDef(type)
  return (
    <span
      className="area-badge"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      style={{
        display: 'inline-block',
        width: size,
        height: size,
        flexShrink: 0,
        verticalAlign: '-0.2em',
        borderRadius: '50%',
        border: '2px solid #2b2235',
        backgroundImage: def?.wallpaper ? `url(${def.wallpaper}), ${def.fallback}` : def?.fallback,
        backgroundSize: 'cover',
        backgroundPosition: 'center 65%', // 地面が見えるあたり
        imageRendering: 'pixelated',
      }}
    />
  )
}
