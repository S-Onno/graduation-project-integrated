/* ============================================================
 * タスクのタグ(ジャンル分け)の決まり。画面とサーバーの両方で使う
 *
 * - タグはユーザーごとに作る。1つのタスクに、いくつでも付けられる(上限は MAX_TAGS_PER_TASK)
 * - 最初にタスク画面を開いたときに、テンプレート(勉強・生活・趣味)を作る。
 *   テンプレートも、ふつうのタグと同じように名前の変更・色の変更・削除ができる
 * - 色は TAG_COLORS の名前で保存する(画面の色を変えても、DB を直さなくて済むように)
 * ============================================================ */

export interface Tag {
  id: string
  name: string
  color: TagColor
  order: number
}

// 8色。文字の色(fg)と、札の背景(bg)
export const TAG_COLORS = {
  green: { label: '緑', fg: '#3f6526', bg: '#e3efd6' },
  blue: { label: '青', fg: '#375f82', bg: '#e1ebf4' },
  yellow: { label: '黄土', fg: '#7a521a', bg: '#f8ead0' },
  red: { label: '赤茶', fg: '#9c3f2b', bg: '#f7e1d8' },
  purple: { label: '紫', fg: '#5e4a8a', bg: '#ebe5f5' },
  pink: { label: '桃', fg: '#a3456b', bg: '#f8e1ea' },
  brown: { label: '茶', fg: '#6b4423', bg: '#efe2d2' },
  gray: { label: '灰', fg: '#5c5650', bg: '#ebe8e3' },
} as const
export type TagColor = keyof typeof TAG_COLORS
export const TAG_COLOR_NAMES = Object.keys(TAG_COLORS) as TagColor[]

// テンプレート(最初に作っておくタグ)
export const TEMPLATE_TAGS: { name: string; color: TagColor }[] = [
  { name: '勉強', color: 'blue' },
  { name: '生活', color: 'green' },
  { name: '趣味', color: 'red' },
]

export const TAG_NAME_MAX = 20 // タグの名前の長さ
export const MAX_TAGS = 30 // 1人が作れるタグの数
export const MAX_TAGS_PER_TASK = 10 // 1つのタスクに付けられるタグの数

export function isTagColor(value: unknown): value is TagColor {
  return typeof value === 'string' && value in TAG_COLORS
}

// 名前を整える(前後の空白を消す)。使えない名前なら、理由を返す
export function checkTagName(value: unknown): { name: string } | { error: string } {
  if (typeof value !== 'string') return { error: 'タグの名前を入れてください' }
  const name = value.trim()
  if (name.length === 0) return { error: 'タグの名前を入れてください' }
  if (name.length > TAG_NAME_MAX) return { error: `タグの名前は${TAG_NAME_MAX}文字以内にしてください` }
  return { name }
}

// まだ使っていない色(新しいタグに使う。全部使っていたら、順番にくり返す)
export function nextTagColor(tags: { color: string }[]): TagColor {
  const used = new Set(tags.map((t) => t.color))
  return TAG_COLOR_NAMES.find((c) => !used.has(c)) ?? TAG_COLOR_NAMES[tags.length % TAG_COLOR_NAMES.length]
}
