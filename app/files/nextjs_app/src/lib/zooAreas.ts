/* ============================================================
 * 動物園のエリアと動物の定義
 *
 * 動物園画面(PixiJS 版)と、育成パネルの両方で使う。
 * ============================================================ */

import type { ImageSize, WalkPoint } from '@/lib/zooWalk'
import { SPRITE_MANIFEST } from '@/lib/spriteManifest'

export type AreaType = 'JUNGLE' | 'SAVANNA' | 'SNOW' | 'WATER'
export type Stage = 'BABY' | 'CHILD' | 'ADULT'

// 歩く・止まる以外の、特別な動きの使い方
//   rest: 立ち止まっているときに、ときどきその場で見せる動き(例: 羽ばたく)
//   move: 遠くへ移動するときに、ときどき歩く代わりに使う動き(例: 飛ぶ。地面から浮き上がる)
export type SpecialMotion = 'rest' | 'move'

// スプライトのファイル名の「動作」の部分 → 使い方。
// ここにある動作のファイル(例: parrot/baby-flap.png)を置くと、自動で使われる
// (swim はここには入れない。水の中(エリアの waterArea)にいる間だけ使う)
export const SPECIAL_ACTIONS: Record<string, SpecialMotion> = {
  flap: 'rest',
  fly: 'move',
}

export interface SpecialSprite {
  action: string // ファイル名の動作の部分(flap, fly など)
  json: string // JSON のパス
  motion: SpecialMotion
}

// 成長段階1つ分のスプライト(JSON のパス。PNG は JSON の "image" の名前で、同じフォルダから読む)
export interface SpriteDef {
  walk: string // 歩くアニメーション
  idle?: string // 止まっているときのアニメーション。なければ walk の最初のコマで止まる
  specials?: SpecialSprite[] // 特別な動き(SPECIAL_ACTIONS にある動作のファイルがあるときだけ)
  swim?: string // 水の中(エリアの waterArea)にいる間のアニメーション(潜って泳ぐ)。なければ walk のまま
}

export interface AnimalDef {
  name: string
  slug?: string // スプライトのフォルダ名(public/sprites/animals/<slug>/)
  scale?: number // 大きさの倍率(1 が標準)。ゾウを大きめにする、などの調整用
  trainingScale?: number // 育成パネルだけの大きさの倍率。なければ scale を使う(1匹だけを大きく見せる画面なので、別に決められる)
  sprites?: Partial<Record<Stage, SpriteDef>> // 成長段階ごとのスプライト。ない段階は絵文字で表示する
  zooSprite?: SpriteDef // 動物園(PixiJS)で歩かせるスプライト。zooAnimalDef() が sprites.ADULT から作る
  label?: string // 動物園の名札に出す名前(同じ種類が2匹以上いるとき「ライオン②」のように分ける)。なければ name
  zooStage?: Stage // 動物園に出す姿(zooAnimalDef() が決める)。動物園の大きさは ZOO_STAGE_SCALE をかける
}

export interface AreaDef {
  type: AreaType
  name: string
  unlockHint: string
  wallpaper?: string // 壁紙の画像。なければ fallback の色を使う
  wallpaperSize?: ImageSize // 壁紙の画像の大きさ(px)。wallpaper を指定するときは必須
  walkArea?: WalkPoint[] // 動物の足元が歩ける範囲(壁紙に対する%)。なければ DEFAULT_WALK_AREA
  waterArea?: WalkPoint[] // 水の中の範囲(壁紙に対する%)。swim のスプライトがある動物は、ここで泳ぐ
  trainingGroundY?: number // 育成パネルで、足元を置く高さ(壁紙の上から%)。なければ TRAINING_GROUND_Y
  fallback: string // 壁紙がないエリア用の背景(CSSのグラデーション)
  sunbeams?: boolean // PixiJS 版で、木漏れ日の演出を出す
  portrait?: PortraitView // 縦長の画面用の背景(スマホなど)。なければ、縦長の画面でも横の背景を使う
  animals: AnimalDef[]
}

// 縦長の画面用の背景と範囲(どれも、縦の背景に対する%)
export interface PortraitView {
  wallpaper: string
  wallpaperSize: ImageSize
  walkArea: WalkPoint[]
  waterArea?: WalkPoint[]
}

// 縦長の画面に合わせた設定を返す(縦の背景があれば、背景・大きさ・歩ける範囲・水の範囲を差し替える)
// 動物園の画面で、スマホ用の並べ方(幅599px以下、または縦長の画面)のときに使う
// (同じエリアには同じ物を返す。毎回作り直すと、動物園の PixiJS の画面も作り直しになるため)
const portraitDefs = new Map<AreaType, AreaDef>()
export function areaForView(def: AreaDef, portrait: boolean): AreaDef {
  if (!portrait || !def.portrait) return def
  const cached = portraitDefs.get(def.type)
  if (cached) return cached
  const view = def.portrait
  const made: AreaDef = {
    ...def,
    wallpaper: view.wallpaper,
    wallpaperSize: view.wallpaperSize,
    walkArea: view.walkArea,
    waterArea: view.waterArea,
  }
  portraitDefs.set(def.type, made)
  return made
}

// ===== エリアが開園する順番(サーバーの src/lib/game.ts でも使う) =====
// 最初はサバンナだけが開園していて、そのエリアの全種類(3種)を大人まで育てると、次のエリアが開園する
// エリアの最初の3匹は、同じ種類が重ならないように選ぶ(src/lib/game.ts)
export const AREA_ORDER: AreaType[] = ['SAVANNA', 'JUNGLE', 'SNOW', 'WATER']
export const FIRST_AREA: AreaType = AREA_ORDER[0]
export const SPECIES_PER_AREA = 3 // 1つのエリアの動物の種類の数(開園の条件で使う)
// 1つのエリアに迎えられる動物の数(赤ちゃん〜大人。育成中も含む)。あとで変えるときは、ここだけ直す
export const MAX_ANIMALS_PER_AREA = 6

// 次の赤ちゃんを迎えるエリアを決める(サーバーの src/lib/game.ts と、育成パネルの表示で使う)
//   1. 選んだエリア(preferred)が開園していて、空きがあれば、そこ
//   2. なければ、空きのある開園済みのエリアのうち、いちばん新しく開園したエリア
//   3. どこにも空きがなければ null(新しい赤ちゃんは来ない)
// TODO: 全エリアが満員になったあとの扱いは未定(今は、新しい赤ちゃんが来ないだけ)
export function pickBabyArea(
  unlocked: AreaType[],
  counts: Partial<Record<AreaType, number>>,
  preferred: AreaType | null,
): AreaType | null {
  const hasRoom = (type: AreaType) => unlocked.includes(type) && (counts[type] ?? 0) < MAX_ANIMALS_PER_AREA
  if (preferred && hasRoom(preferred)) return preferred
  return [...AREA_ORDER].reverse().find(hasRoom) ?? null
}

// エリアごとの、迎えた動物の数(赤ちゃん〜大人)
export function countAnimalsByArea(userAnimals: { animal: { area_type: string } }[]): Partial<Record<AreaType, number>> {
  const counts: Partial<Record<AreaType, number>> = {}
  for (const a of userAnimals) {
    const type = a.animal.area_type as AreaType
    counts[type] = (counts[type] ?? 0) + 1
  }
  return counts
}

// エリアで、大人まで育てた種類の数(同じ種類を何匹育てても1と数える)
export function countAdultSpecies(
  userAnimals: { stage: string; animal: { name: string; area_type: string } }[],
  type: AreaType,
): number {
  const names = userAnimals
    .filter((a) => a.stage === 'ADULT' && a.animal.area_type === type)
    .map((a) => a.animal.name)
  return new Set(names).size
}

// ===== 動物の見た目・動きの設定 =====
// 動物園での動物の大きさ(px)。絵の 横×縦 の平方根がこの値になるように拡大・縮小する
// (元の画像の大きさは 128px〜335px とばらばらなので、倍率ではなく、表示する大きさで決める)
export const ZOO_SPRITE_SIZE = 130
export const PLACEHOLDER_BOX = 96 // 絵が読み込めない動物を「?」のシルエットで表示するときの大きさ(px)
// 動物園に出す姿(育成パネルで選ぶ。ZooPlacement.display_stage)ごとの大きさ。大人を1とする
export const ZOO_STAGE_SCALE: Record<Stage, number> = { BABY: 0.6, CHILD: 0.8, ADULT: 1 }
export const WALK_SPEED_PX = 60 // 歩く速さ(1秒あたりのpx)
export const COMMAND_SPEED_PX = 120 // タップで指示されたときの速さ(1秒あたりのpx)
export const COMMAND_PAUSE_MS = 5000 // 指示された場所に着いてから、また自由に歩き出すまでの時間
export const GATHER_RADIUS_PX = 110 // 集まるときの、タップした点からの距離(px)

// ===== スプライトの置き場所 =====
// public/sprites/animals/<slug>/<段階>-<動作>.png と、同じ名前の .json
// ファイルを置いたら npm run sprites を実行する(JSON と src/lib/spriteManifest.ts が更新される)
export const SPRITE_ROOT = '/sprites/animals'

const STAGE_FILE_PREFIX: Record<Stage, string> = { BABY: 'baby', CHILD: 'child', ADULT: 'adult' }

export function spritePath(slug: string, stage: Stage, action: string): string {
  return `${SPRITE_ROOT}/${slug}/${STAGE_FILE_PREFIX[stage]}-${action}.json`
}

// spriteManifest.ts を見て、ファイルがある段階だけスプライトを登録する
function spritesFor(slug: string): Partial<Record<Stage, SpriteDef>> {
  const sprites: Partial<Record<Stage, SpriteDef>> = {}
  for (const stage of ['BABY', 'CHILD', 'ADULT'] as const) {
    const actions = SPRITE_MANIFEST[slug]?.[stage] ?? []
    if (!actions.includes('walk')) continue
    const specials = actions
      .filter((action) => action in SPECIAL_ACTIONS)
      .map((action) => ({ action, json: spritePath(slug, stage, action), motion: SPECIAL_ACTIONS[action] }))
    sprites[stage] = {
      walk: spritePath(slug, stage, 'walk'),
      idle: actions.includes('idle') ? spritePath(slug, stage, 'idle') : undefined,
      specials: specials.length > 0 ? specials : undefined,
      swim: actions.includes('swim') ? spritePath(slug, stage, 'swim') : undefined,
    }
  }
  return sprites
}

// 動物の定義を作る(slug のフォルダにあるスプライトを自動で登録する)
function animal(
  name: string,
  slug: string,
  options: { scale?: number; trainingScale?: number } = {},
): AnimalDef {
  return { name, slug, scale: options.scale, trainingScale: options.trainingScale, sprites: spritesFor(slug) }
}

// 育成パネルで、足元を置く高さの標準(壁紙の上から%)。
// 育成パネルは壁紙の真ん中を正方形に切り取って表示するので、この高さの横の線の上を歩く
export const TRAINING_GROUND_Y = 70

// walkArea がないエリアで歩き回れる範囲(画面に対する%)
export const DEFAULT_WALK_AREA: WalkPoint[] = [
  { x: 8, y: 48 },
  { x: 92, y: 48 },
  { x: 92, y: 92 },
  { x: 8, y: 92 },
]

// ===== エリアと動物のデータ(4エリア × 3体、開園する順番に並べる) =====
export const AREA_DEFS: AreaDef[] = [
  {
    type: 'SAVANNA',
    sunbeams: true,
    name: 'サバンナ',
    unlockHint: '最初から開園しています',
    wallpaper: '/assets/areas/savanna/background.png',
    wallpaperSize: { w: 1376, h: 768 },
    // 木・茂み・岩を避けて、地面の部分を囲む(左上から時計回り)
    walkArea: [
      { x: 2.2, y: 41.7 },
      { x: 30.5, y: 39.7 },
      { x: 50.9, y: 37.1 },
      { x: 65.4, y: 35.2 },
      { x: 79.2, y: 41.7 },
      { x: 85.0, y: 44.9 },
      { x: 86.5, y: 61.2 },
      { x: 97.4, y: 65.1 },
      { x: 97.4, y: 74.9 },
      { x: 85.8, y: 80.7 },
      { x: 77.0, y: 88.5 },
      { x: 71.2, y: 96.4 },
      { x: 39.2, y: 97.0 },
      { x: 38.5, y: 88.5 },
      { x: 34.2, y: 80.7 },
      { x: 25.4, y: 74.2 },
      { x: 10.9, y: 67.1 },
      { x: 2.2, y: 65.8 },
    ],
    fallback: 'linear-gradient(#9fd4ff 0%, #9fd4ff 15%, #e7c867 15%, #d9b04a 100%)',
    portrait: {
      wallpaper: '/assets/areas/savanna/background-portrait.jpg',
      wallpaperSize: { w: 768, h: 1376 },
      // 真ん中の広場と、下へ続く道(木・茂み・岩を避ける。左上から時計回り)
      walkArea: [
        { x: 8, y: 43 },
        { x: 30, y: 41 },
        { x: 55, y: 40 },
        { x: 76, y: 43 },
        { x: 84, y: 50 },
        { x: 86, y: 60 },
        { x: 78, y: 66 },
        { x: 70, y: 70 },
        { x: 67, y: 80 },
        { x: 65, y: 91 },
        { x: 40, y: 92 },
        { x: 37, y: 82 },
        { x: 33, y: 72 },
        { x: 20, y: 64 },
        { x: 6, y: 61 },
        { x: 4, y: 50 },
      ],
    },
    animals: [
      animal('ライオン', 'lion'),
      animal('ゾウ', 'elephant', { scale: 1.2 }),
      animal('キリン', 'giraffe', { scale: 1.2 }),
    ],
  },
  {
    type: 'JUNGLE',
    sunbeams: true,
    name: 'ジャングル',
    unlockHint: 'サバンナの3種を大人まで育てると開園',
    wallpaper: '/assets/areas/jungle/background.png',
    wallpaperSize: { w: 1376, h: 768 },
    trainingGroundY: 60, // 育成パネルでは、岩と川より上の広場を歩く
    // 木・岩・川を避けて、真ん中の広場を囲む(左上から時計回り)
    walkArea: [
      { x: 10, y: 42 },
      { x: 22, y: 36 },
      { x: 35, y: 33 },
      { x: 50, y: 34 },
      { x: 56, y: 37 },
      { x: 66, y: 37 },
      { x: 75, y: 37 },
      { x: 85, y: 40 },
      { x: 89, y: 45 },
      { x: 88, y: 54 },
      { x: 80, y: 60 },
      { x: 70, y: 67 },
      { x: 60, y: 72 },
      { x: 45, y: 73 },
      { x: 33, y: 72 },
      { x: 25, y: 67 },
      { x: 13, y: 64 },
      { x: 10, y: 55 },
    ],
    fallback: 'linear-gradient(#86d0a8 0%, #86d0a8 18%, #3f9b4a 18%, #2b6e34 100%)',
    portrait: {
      wallpaper: '/assets/areas/jungle/background-portrait.jpg',
      wallpaperSize: { w: 768, h: 1376 },
      // 下の岩・川・倒木より上の広場(左上から時計回り)
      walkArea: [
        { x: 6, y: 40 },
        { x: 24, y: 37 },
        { x: 45, y: 34 },
        { x: 60, y: 38 },
        { x: 85, y: 40 },
        { x: 95, y: 43 },
        { x: 95, y: 60 },
        { x: 85, y: 64 },
        { x: 70, y: 66 },
        { x: 50, y: 66 },
        { x: 30, y: 67 },
        { x: 15, y: 66 },
        { x: 5, y: 63 },
      ],
    },
    animals: [
      animal('ゴリラ', 'gorilla', { scale: 1.05 }),
      // 絵の中の大きさがゴリラとほぼ同じなので、小さくする(動物園は約3分の1、育成パネルは少しだけ)
      animal('オウム', 'parrot', { scale: 0.33, trainingScale: 0.6 }),
      animal('サル', 'monkey', { scale: 0.75 }),
    ],
  },
  {
    type: 'SNOW',
    name: '雪',
    unlockHint: 'ジャングルの3種を大人まで育てると開園',
    wallpaper: '/assets/areas/snow/background.png',
    wallpaperSize: { w: 1376, h: 768 },
    trainingGroundY: 58, // 育成パネルでは、氷の島の上を歩く
    // 真ん中の氷の島の上だけを歩く(左上から時計回り)
    walkArea: [
      { x: 16, y: 40 },
      { x: 22, y: 33 },
      { x: 30, y: 27 },
      { x: 40, y: 24 },
      { x: 55, y: 23 },
      { x: 65, y: 24 },
      { x: 75, y: 27 },
      { x: 83, y: 31 },
      { x: 86, y: 38 },
      { x: 86, y: 48 },
      { x: 82, y: 58 },
      { x: 74, y: 66 },
      { x: 64, y: 71 },
      { x: 52, y: 73 },
      { x: 40, y: 71 },
      { x: 30, y: 67 },
      { x: 22, y: 60 },
      { x: 17, y: 52 },
    ],
    fallback: 'linear-gradient(#bfe3ff 0%, #bfe3ff 20%, #eaf4ff 20%, #cfe3f5 100%)',
    portrait: {
      wallpaper: '/assets/areas/snow/background-portrait.jpg',
      wallpaperSize: { w: 768, h: 1376 },
      // 真ん中の氷の島の上だけ(左上から時計回り)
      walkArea: [
        { x: 8, y: 42 },
        { x: 15, y: 37 },
        { x: 30, y: 34 },
        { x: 45, y: 33 },
        { x: 60, y: 33 },
        { x: 75, y: 35 },
        { x: 88, y: 39 },
        { x: 94, y: 45 },
        { x: 94, y: 53 },
        { x: 88, y: 58 },
        { x: 75, y: 61 },
        { x: 60, y: 62 },
        { x: 45, y: 62 },
        { x: 30, y: 60 },
        { x: 15, y: 57 },
        { x: 6, y: 51 },
      ],
    },
    animals: [
      animal('シロクマ', 'polar-bear', { scale: 1.1 }),
      animal('ペンギン', 'penguin', { scale: 0.8 }),
      animal('アザラシ', 'seal', { scale: 0.9 }),
    ],
  },
  {
    type: 'WATER',
    name: '水',
    unlockHint: '雪の3種を大人まで育てると開園',
    wallpaper: '/assets/areas/water/background.png',
    wallpaperSize: { w: 1376, h: 768 },
    // 池の水の部分(水際より少し内側。左上から時計回り)
    waterArea: [
      { x: 28, y: 41 },
      { x: 31, y: 36 },
      { x: 37, y: 33 },
      { x: 45, y: 32 },
      { x: 52, y: 30 },
      { x: 58, y: 29 },
      { x: 65, y: 30 },
      { x: 71, y: 33 },
      { x: 74, y: 38 },
      { x: 76, y: 45 },
      { x: 75, y: 53 },
      { x: 71, y: 60 },
      { x: 65, y: 66 },
      { x: 57, y: 72 },
      { x: 50, y: 75 },
      { x: 42, y: 77 },
      { x: 36, y: 74 },
      { x: 31, y: 68 },
      { x: 28, y: 62 },
      { x: 29, y: 56 },
      { x: 31, y: 51 },
      { x: 29, y: 46 },
    ],
    trainingGroundY: 68, // 育成パネルでは、池の中を歩く(水の動物なので、池に入れる)
    // 周りの木を避けて囲む。水の動物なので、池の中にも入れるようにしている(左上から時計回り)
    walkArea: [
      { x: 12, y: 26 },
      { x: 25, y: 22 },
      { x: 40, y: 18 },
      { x: 58, y: 16 },
      { x: 72, y: 15 },
      { x: 80, y: 22 },
      { x: 88, y: 26 },
      { x: 89, y: 40 },
      { x: 88, y: 55 },
      { x: 88, y: 70 },
      { x: 82, y: 80 },
      { x: 70, y: 84 },
      { x: 55, y: 87 },
      { x: 42, y: 85 },
      { x: 33, y: 82 },
      { x: 22, y: 82 },
      { x: 12, y: 77 },
      { x: 10, y: 62 },
      { x: 12, y: 50 },
      { x: 9, y: 44 },
    ],
    fallback: 'linear-gradient(#9fd4ff 0%, #9fd4ff 18%, #4f9fe0 18%, #2f6fb0 100%)',
    portrait: {
      wallpaper: '/assets/areas/water/background-portrait.jpg',
      wallpaperSize: { w: 768, h: 1376 },
      // 池のまわりの草地(木を避ける)。水の動物なので、池の中にも入れる(左上から時計回り)
      walkArea: [
        { x: 12, y: 32 },
        { x: 40, y: 30 },
        { x: 62, y: 30 },
        { x: 85, y: 33 },
        { x: 95, y: 40 },
        { x: 96, y: 60 },
        { x: 92, y: 68 },
        { x: 80, y: 70 },
        { x: 62, y: 72 },
        { x: 60, y: 85 },
        { x: 45, y: 90 },
        { x: 20, y: 88 },
        { x: 10, y: 82 },
        { x: 10, y: 70 },
        { x: 4, y: 58 },
        { x: 4, y: 42 },
      ],
      // 池の水の部分(水際より少し内側)
      waterArea: [
        { x: 16, y: 44 },
        { x: 24, y: 41 },
        { x: 40, y: 40 },
        { x: 60, y: 39.5 },
        { x: 78, y: 41 },
        { x: 88, y: 46 },
        { x: 90, y: 51 },
        { x: 86, y: 56 },
        { x: 76, y: 60 },
        { x: 60, y: 63 },
        { x: 45, y: 63.5 },
        { x: 30, y: 62 },
        { x: 17, y: 59 },
        { x: 14, y: 55 },
        { x: 17, y: 50 },
        { x: 15, y: 47 },
      ],
    },
    animals: [
      animal('カバ', 'hippo', { scale: 1.15 }),
      animal('ワニ', 'crocodile'), // 池(waterArea)の中では swim のスプライトで泳ぐ
      animal('フラミンゴ', 'flamingo', { scale: 0.95 }),
    ],
  },
]

// ===== 探すための関数 =====
export function findAreaDef(type: AreaType): AreaDef | undefined {
  return AREA_DEFS.find((a) => a.type === type)
}

export function findAnimalDef(name: string): AnimalDef | undefined {
  for (const area of AREA_DEFS) {
    const found = area.animals.find((a) => a.name === name)
    if (found) return found
  }
  return undefined
}

// 動物園(PixiJS)で歩かせる設定を作る。動物園にいるのは大人だが、出す姿(stage)は育成パネルで選べる。
// 選んだ姿のスプライトがなければ、大人のスプライトを使う
// その姿に特別な動き(飛ぶ・羽ばたくなど)の絵がないときは、ほかの段階の絵を借りる
// (例: 大人のオウムは飛ぶ絵がないので、子供の飛ぶ絵・赤ちゃんの羽ばたく絵を使う)
const BORROW_ORDER: Stage[] = ['CHILD', 'BABY', 'ADULT']
export function zooAnimalDef(def: AnimalDef, stage: Stage = 'ADULT'): AnimalDef {
  const base = def.sprites?.[stage] ?? def.sprites?.ADULT
  if (!base) return { ...def, zooSprite: base, zooStage: stage }
  const specials = [...(base.specials ?? [])]
  for (const motion of new Set(Object.values(SPECIAL_ACTIONS))) {
    if (specials.some((s) => s.motion === motion)) continue
    const borrowed = BORROW_ORDER.map((st) => def.sprites?.[st]?.specials?.find((s) => s.motion === motion)).find(Boolean)
    if (borrowed) specials.push(borrowed)
  }
  const sprite = specials.length > 0 ? { ...base, specials } : base
  return { ...def, zooSprite: sprite, zooStage: stage }
}
