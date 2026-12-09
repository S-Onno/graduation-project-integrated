'use client'

import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import {
  AREA_ORDER,
  FIRST_AREA,
  MAX_ANIMALS_PER_AREA,
  SPECIES_PER_AREA,
  TRAINING_GROUND_Y,
  countAdultSpecies,
  countAnimalsByArea,
  findAnimalDef,
  findAreaDef,
  pickBabyArea,
} from '@/lib/zooAreas'
import type { AreaType, Stage } from '@/lib/zooAreas'
import type { SpriteSheet } from '@/lib/spriteSheet'
import { isInsidePolygon } from '@/lib/zooWalk'
import type { ImageSize, WalkPoint } from '@/lib/zooWalk'
import { frameStyle, spriteWidth, useSpriteSheet } from '@/components/zoo/useSpriteSheet'
import { AreaBadge, PixelIcon } from '@/components/zoo/GameIcon'

// 絵が読み込めない動物の代わりに出す「?」のシルエット
const PLACEHOLDER_IMAGE = '/assets/ui/mystery_animal.png'

/* ============================================================
 * 育成パネル(タスク画面の右側 / 単独では /zoo/training)
 *
 * - 表示する内容は、すべて DB(/api/user-animals と /api/areas)から読み込む。
 * - 育てている動物は「大人になっていない動物のうち、いちばん古い1匹」。
 *   タスク完了の API(src/app/api/tasks/[id]/complete/route.ts)と同じ決め方。
 * - 成長のルールは src/lib/game.ts の calcStage と同じ
 *   (1〜3タスク: 赤ちゃん / 4〜8タスク: 子供 / 9タスク: 大人)。
 * - 動物は、エリアの地面の上をスプライト(歩くアニメーション)で歩き回る。
 *   水の中(エリアの waterArea)では、swim のスプライトがある動物(ワニ)は潜って泳ぐ。
 *   スプライトは src/lib/zooAreas.ts の sprites に、成長段階ごとに登録する。
 *   ない動物・段階は、絵文字で歩く。
 * - 地面の上に、ゲームの画面のように情報(HUD)を重ねる。
 *   左上: 動物の名前とレベル / 右上: エリアの開園状況 / 下: 成長ゲージ
 * - タスクを完了すると、タスク画面から reload() が呼ばれて読み直し、
 *   前回との違いを見て「+1」「LEVEL UP!」「NEW!」の演出を出す。
 * - 大人になった動物は、「動物園へ送る」で動物園に配置できる(/api/zoo/place)。
 * ============================================================ */

// ===== 型 =====
interface UserAnimal {
  id: string
  stage: Stage
  task_count: number
  is_placed: boolean
  animal: { name: string; area_type: AreaType; area: { name: string } }
  zooPlacement?: { id: string; display_stage?: Stage } | null // 動物園に置いた記録(出す姿も、ここに保存する)
}

interface AreaStatus {
  area_type: AreaType
  name: string
  order: number
  is_unlocked: boolean
  animal_count?: number // 迎えた動物の数(赤ちゃん〜大人)
  is_next?: boolean // 次の赤ちゃんを迎えるエリアに選んでいる
}

// タスク画面(src/app/tasks/layout.tsx)から呼ぶ操作
export interface IkuseiHandle {
  // 読み直す。confirmed は、仮で見せていた完了のうち、保存できた数(読み直したら、仮の分から引く)
  reload: (confirmed?: number) => void
  // 完了を押したときに +1、「元に戻す」・保存の失敗で -1。保存を待つ間、成長ゲージに仮で足して見せる
  preview: (delta: number) => void
}

interface IkuseiViewProps {
  isEmbedded?: boolean // タスク画面に埋め込むときは true
  // 動物園の「育成」ボタンから開いたときは true。大人になった動物の一覧(送る・動物園に出す姿を選ぶ)を出す。
  // false(タスク画面)では一覧を出さず、送れる大人がいるときだけ1行の案内を出す(育成中の動物を見やすくするため)
  inZoo?: boolean
  onClose?: () => void // あれば、見出しに「✕」を出す(動物園の上に重ねて開いたとき)
  onChanged?: () => void // 動物園に送った・出す姿を変えたときに呼ぶ(動物園の画面を読み直すため)
}

type CelebrationKind = 'acquired' | 'growUp'

interface Celebration {
  kind: CelebrationKind
  text: string
}

// ===== 成長のルール(src/lib/game.ts と同じ値にする) =====
const CHILD_AT = 4 // この数のタスクで子供になる
const ADULT_AT = 9 // この数のタスクで大人になる

const STAGE_LABEL: Record<Stage, string> = { BABY: '赤ちゃん', CHILD: '子供', ADULT: '大人' }
const STAGE_LEVEL: Record<Stage, number> = { BABY: 1, CHILD: 2, ADULT: 3 }

// 成長段階ごとの大きさ(舞台の横幅に対する%)。大きくなるほど、大きく表示する
// 絵の 横×縦 の平方根がこの値になるようにする(元の画像の大きさや余白が違っても、そろって見える)
const STAGE_SPRITE_SIZE: Record<Stage, number> = { BABY: 22, CHILD: 26, ADULT: 30 }
const STAGE_PLACEHOLDER_SIZE: Record<Stage, number> = { BABY: 15, CHILD: 19, ADULT: 23 } // 「?」のシルエットの横幅(cqw)

const WALK_SPEED = 9 // 歩く速さ(1秒あたり、舞台の横幅の何%か)
const WALK_MIN_X = 18 // 歩ける範囲(舞台の横幅に対する%)
const WALK_MAX_X = 82

// 特別な動き(src/lib/zooAreas.ts の SPECIAL_ACTIONS)の設定
const FLY_SPEED = 22 // 飛ぶ速さ(1秒あたり、舞台の横幅の何%か)
const FLY_HEIGHT = 14 // 飛ぶときに、いちばん高く浮く高さ(舞台の横幅の%)
const FLY_MIN_DISTANCE = 25 // これより遠くへ行くときだけ飛ぶ(舞台の横幅の%)
const FLY_CHANCE = 0.5 // 遠くへ行くときに、飛ぶ確率
const REST_TRICK_CHANCE = 0.6 // 立ち止まったときに、その場の動き(羽ばたくなど)を見せる確率
const REST_TRICK_LOOPS = 2 // その場の動きを、何周見せるか

// ===== 補助の関数 =====
function spriteOf(name: string, stage: Stage) {
  return findAnimalDef(name)?.sprites?.[stage]
}

// 成長段階と動物ごとの倍率から、表示する大きさ(cqw)を決める
// 育成パネル用の倍率(trainingScale)があればそれを、なければ動物園と同じ倍率(scale)を使う
function spriteSize(name: string, stage: Stage): number {
  const def = findAnimalDef(name)
  return STAGE_SPRITE_SIZE[stage] * (def?.trainingScale ?? def?.scale ?? 1)
}

function randomBetween(min: number, max: number): number {
  return Math.round(min + Math.random() * (max - min))
}

// エリアの背景(壁紙があれば壁紙、なければ色のグラデーション)
function sceneBackground(type: AreaType): CSSProperties {
  const def = findAreaDef(type)
  if (!def) return {}
  return { backgroundImage: def.wallpaper ? `url(${def.wallpaper}), ${def.fallback}` : def.fallback }
}

// 前回の読み込みと比べて、何が起きたかを調べる(最初の読み込みでは、演出を出さない)
function findChange(
  prev: UserAnimal[] | null,
  next: UserAnimal[],
): { celebration: Celebration | null; progressed: boolean } {
  if (!prev) return { celebration: null, progressed: false }

  const prevById = new Map(prev.map((a) => [a.id, a]))
  let progressed = false

  for (const animal of next) {
    const before = prevById.get(animal.id)
    if (!before) {
      return {
        celebration: { kind: 'acquired', text: `${animal.animal.name}の赤ちゃんがやってきた!` },
        progressed: true,
      }
    }
    if (before.stage !== animal.stage) {
      return {
        celebration: { kind: 'growUp', text: `${animal.animal.name}が${STAGE_LABEL[animal.stage]}になった!` },
        progressed: true,
      }
    }
    if (before.task_count !== animal.task_count) progressed = true
  }
  return { celebration: null, progressed }
}

// ===== 地面を歩き回る動物 =====
// 動きは4種類
//   walk : 歩く
//   fly  : 飛ぶ(move の特別な動き。遠くへ行くときに、ときどき歩く代わりに使う。地面から浮き上がる)
//   rest : 立ち止まって、その場で特別な動きを見せる(rest の特別な動き。例: 羽ばたく)
//   still: 立ち止まる(idle のコマ。なければ、歩くコマの最初で止まる)
// 水の中(エリアの waterArea)にいる間は、どの動きでも swim のコマ(潜って泳ぐ)を出す
// 特別な動きは src/lib/zooAreas.ts の SPECIAL_ACTIONS で決める。ファイルがない動物は歩くだけ
type WalkerMode = 'walk' | 'fly' | 'rest' | 'still'

// 1周分(全部のコマ)を再生する時間(ミリ秒)
function loopMs(sheet: SpriteSheet): number {
  return sheet.frames.reduce((total, f) => total + f.duration, 0)
}

function AnimalWalker({
  name,
  stage,
  hopKey,
  celebration,
  groundY,
  water,
}: {
  name: string
  stage: Stage
  hopKey: number // 増えると、ぴょんと跳ねて「+1」を出す
  celebration: CelebrationKind | null // 演出中は立ち止まり、光の柱を出す
  groundY: number // 足元の高さ(舞台の上から%)
  water?: { area: WalkPoint[]; size: ImageSize } // 水の中の範囲(壁紙に対する%)と、壁紙の大きさ
}) {
  const sprite = spriteOf(name, stage)
  const restSpecial = sprite?.specials?.find((s) => s.motion === 'rest')
  const moveSpecial = sprite?.specials?.find((s) => s.motion === 'move')

  const sheetState = useSpriteSheet(sprite?.walk)
  const idleState = useSpriteSheet(sprite?.idle)
  const restState = useSpriteSheet(restSpecial?.json)
  const flyState = useSpriteSheet(moveSpecial?.json)
  const swimState = useSpriteSheet(water ? sprite?.swim : undefined)
  const sheet = sheetState.status === 'ready' ? sheetState.sheet : null
  const idleSheet = idleState.status === 'ready' ? idleState.sheet : null // なければ、歩くコマの最初で止まる
  // 特別な動きは、歩くスプライトがあるときだけ使う(絵文字の動物は歩くだけ)
  const restSheet = sheet && restState.status === 'ready' ? restState.sheet : null
  const flySheet = sheet && flyState.status === 'ready' ? flyState.sheet : null
  const swimSheet = sheet && swimState.status === 'ready' ? swimState.sheet : null
  const size = spriteSize(name, stage)

  const posRef = useRef<HTMLDivElement>(null) // 横の位置を動かす箱
  const flipRef = useRef<HTMLDivElement>(null) // 向きを変える・浮き上がる箱
  const frameRef = useRef<HTMLDivElement>(null) // スプライトの1コマを表示する箱
  const shadowRef = useRef<HTMLDivElement>(null) // 足元の影(飛ぶと小さく・薄くなる)
  const modeRef = useRef<WalkerMode>('still')
  const inWaterRef = useRef(false) // いま水の中にいて、泳ぐコマを出している
  const placeRef = useRef({ groundY, water }) // 歩く処理から見る、足元の高さと水の範囲
  const frozenRef = useRef(false)
  // 歩く処理(requestAnimationFrame)から見る、読み込み済みのスプライト
  const sheetsRef = useRef<{
    walk: SpriteSheet | null
    rest: SpriteSheet | null
    fly: SpriteSheet | null
    swim: SpriteSheet | null
  }>({ walk: null, rest: null, fly: null, swim: null })

  useEffect(() => {
    frozenRef.current = celebration !== null
  }, [celebration])

  useEffect(() => {
    sheetsRef.current = { walk: sheet, rest: restSheet, fly: flySheet, swim: swimSheet }
  }, [sheet, restSheet, flySheet, swimSheet])

  useEffect(() => {
    placeRef.current = { groundY, water }
  }, [groundY, water])

  // 歩く・飛ぶ(位置と向きは、再描画せずに直接書き換える)
  // 跳ねるときに中の箱が作り直されるので、ref は毎回読み直す
  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    let x = 50
    let target = 50
    let dir: 1 | -1 = 1
    let last = performance.now()
    let pauseUntil = last + 900
    let trickUntil = 0 // この時間まで、立ち止まって特別な動きを見せる
    let flying = false // 今の目的地へは、飛んで行く
    let flyFrom = 50 // 飛び始めた位置
    let lift = 0 // 今の浮き上がりの高さ(cqw)
    let frame = 0

    const pickTarget = () => {
      target = WALK_MIN_X + Math.random() * (WALK_MAX_X - WALK_MIN_X)
      flyFrom = x
      flying =
        sheetsRef.current.fly !== null &&
        Math.abs(target - x) >= FLY_MIN_DISTANCE &&
        Math.random() < FLY_CHANCE
    }
    pickTarget()

    const tick = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.1)
      last = now
      let mode: WalkerMode = 'still'
      if (!reduceMotion && !frozenRef.current) {
        if (now >= pauseUntil) {
          const distance = target - x
          if (Math.abs(distance) < 0.5) {
            // 着いたら少し休む。特別な動きがあれば、ときどきその場で見せる
            pauseUntil = now + 1200 + Math.random() * 2600
            const rest = sheetsRef.current.rest
            trickUntil = rest && Math.random() < REST_TRICK_CHANCE ? now + loopMs(rest) * REST_TRICK_LOOPS : 0
            pauseUntil = Math.max(pauseUntil, trickUntil + 400)
            pickTarget()
          } else {
            dir = distance > 0 ? 1 : -1
            const speed = flying ? FLY_SPEED : WALK_SPEED
            x += dir * Math.min(Math.abs(distance), speed * dt)
            mode = flying ? 'fly' : 'walk'
          }
        } else if (now < trickUntil) {
          mode = 'rest'
        }
      }

      // 飛んでいる間は、山なりに浮き上がる(飛び始めと着く前は低く、真ん中で高く)
      let liftGoal = 0
      if (mode === 'fly') {
        const total = Math.abs(target - flyFrom)
        const progress = total > 0 ? Math.min(Math.abs(x - flyFrom) / total, 1) : 1
        liftGoal = FLY_HEIGHT * Math.sin(Math.PI * progress)
      }
      lift += (liftGoal - lift) * Math.min(1, dt * 8)
      if (lift < 0.01) lift = 0

      const posEl = posRef.current
      const { walk, rest, fly, swim } = sheetsRef.current

      // 足元が水の中かどうか(舞台の位置を、壁紙に対する%に直して調べる)
      // 壁紙は「cover・下ぞろえ」で表示しているので、それに合わせて計算する
      let inWater = false
      const { water: waterDef, groundY: footY } = placeRef.current
      const sceneEl = posEl?.parentElement
      if (waterDef && swim && sceneEl && sceneEl.clientWidth > 0) {
        const sceneW = sceneEl.clientWidth
        const sceneH = sceneEl.clientHeight
        const imageScale = Math.max(sceneW / waterDef.size.w, sceneH / waterDef.size.h)
        const shownW = waterDef.size.w * imageScale
        const shownH = waterDef.size.h * imageScale
        const foot = {
          x: (((x / 100) * sceneW - (sceneW - shownW) / 2) / shownW) * 100,
          y: (((footY / 100) * sceneH - (sceneH - shownH)) / shownH) * 100,
        }
        inWater = isInsidePolygon(foot, waterDef.area)
      }
      inWaterRef.current = inWater

      // 今の動きで表示するスプライトの向き(絵文字はふつう左向き)
      const shown = (inWater && swim) || (mode === 'fly' && fly) || (mode === 'rest' && rest) || walk
      const facing = shown ? shown.facing : -1

      const flipEl = flipRef.current
      const shadowEl = shadowRef.current
      if (posEl) {
        posEl.classList.toggle('walking', mode === 'walk' || mode === 'fly')
        posEl.style.left = `${x}%`
      }
      modeRef.current = mode
      if (flipEl) {
        // 進む向きと、絵の向きが同じなら、そのまま。逆なら左右反転する
        flipEl.style.transform = `scaleX(${dir === facing ? 1 : -1})`
        flipEl.style.translate = lift > 0 ? `0 ${-lift}cqw` : ''
      }
      if (shadowEl) {
        const away = lift / FLY_HEIGHT // 0(地面)〜1(いちばん高い)
        shadowEl.style.scale = away > 0 ? String(1 - away * 0.45) : ''
        // 泳いでいる間は、影を消す(水の波紋は絵に入っている)
        shadowEl.style.opacity = inWater ? '0' : away > 0 ? String(1 - away * 0.5) : ''
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  // スプライトのコマを進める
  // 歩く・飛ぶ・特別な動きの間は、そのコマを進める。
  // 止まっている間は idle のコマ(なければ、歩くコマの最初で止める)
  // 水の中では、止まっていても泳ぐコマを進める(水の中でゆらゆらさせる)
  // 泳ぐコマは、歩くコマと同じ横幅で表示する(泳ぐ絵は背が低いので、面積でそろえると大きくなりすぎる)
  useEffect(() => {
    if (!sheet) return
    let current = sheet
    let index = 0
    let timer = 0
    const step = () => {
      const mode = modeRef.current
      const swimming = inWaterRef.current && swimSheet !== null
      const next =
        (swimming && swimSheet) ||
        (mode === 'fly' && flySheet) ||
        (mode === 'rest' && restSheet) ||
        (mode === 'still' && idleSheet) ||
        sheet
      const animate = swimming || mode !== 'still' || idleSheet !== null
      if (next !== current) {
        current = next
        index = 0
      } else {
        index = animate ? (index + 1) % current.frames.length : 0
      }
      const f = current.frames[index]
      const el = frameRef.current
      const width = current === swimSheet ? spriteWidth(sheet, size) : spriteWidth(current, size)
      if (el) Object.assign(el.style, frameStyle(current, f, width))
      timer = window.setTimeout(step, f.duration)
    }
    step()
    return () => window.clearTimeout(timer)
  }, [sheet, idleSheet, restSheet, flySheet, swimSheet, size])

  return (
    <div ref={posRef} className="ik-walker" style={{ bottom: `${100 - groundY}%` }}>
      {celebration && <div className={`ik-pillar ik-pillar-${celebration}`} aria-hidden="true" />}

      {/* key が変わると、跳ねるアニメーションと「+1」をもう一度再生する */}
      <div key={hopKey} className={`ik-walker-body${hopKey > 0 ? ' ik-hop' : ''}`}>
        {hopKey > 0 && !celebration && (
          <span className="ik-plus" aria-hidden="true">
            +1
          </span>
        )}
        <div ref={flipRef} className="ik-flip">
          {sheet ? (
            <div
              ref={frameRef}
              className="ik-sprite"
              style={frameStyle(sheet, sheet.frames[0], spriteWidth(sheet, size))}
              role="img"
              aria-label={`${name}(${STAGE_LABEL[stage]})`}
            />
          ) : sheetState.status === 'loading' ? (
            <div style={{ width: `${size}cqw`, aspectRatio: '1 / 1' }} />
          ) : (
            // 絵が読み込めないときは、「?」のシルエット
            // eslint-disable-next-line @next/next/no-img-element
            <img
              className="ik-placeholder"
              src={PLACEHOLDER_IMAGE}
              style={{ width: `${STAGE_PLACEHOLDER_SIZE[stage]}cqw` }}
              alt={`${name}(${STAGE_LABEL[stage]})`}
              draggable={false}
            />
          )}
        </div>
      </div>
      <div ref={shadowRef} className="ik-shadow" style={{ width: `${size * 0.8}cqw` }} />

      {celebration && (
        <>
          <span className="ik-sparkle ik-sparkle-1">
            <PixelIcon name="sparkle" size={20} />
          </span>
          <span className="ik-sparkle ik-sparkle-2">
            <PixelIcon name="sparkle" size={20} />
          </span>
          <span className="ik-sparkle ik-sparkle-3">
            <PixelIcon name="star" size={20} />
          </span>
        </>
      )}
    </div>
  )
}

// 一覧に出す、小さな動物のアイコン(スプライトの最初のコマ。読み込めなければ「?」のシルエット)
function AnimalThumb({ name, stage }: { name: string; stage: Stage }) {
  const sheetState = useSpriteSheet(spriteOf(name, stage)?.walk)
  if (sheetState.status === 'ready') {
    const { sheet } = sheetState
    return <div className="ik-thumb ik-sprite" style={frameStyle(sheet, sheet.frames[0])} aria-hidden="true" />
  }
  // eslint-disable-next-line @next/next/no-img-element
  return <img className="ik-thumb ik-thumb-placeholder" src={PLACEHOLDER_IMAGE} alt="" aria-hidden="true" draggable={false} />
}

// ===== 育成パネル本体 =====
export const IkuseiView = forwardRef<IkuseiHandle, IkuseiViewProps>(function IkuseiView(
  { isEmbedded = false, inZoo = false, onClose, onChanged },
  ref,
) {
  const { data: session } = useSession()
  const [animals, setAnimals] = useState<UserAnimal[] | null>(null) // null のときは読み込み中
  const [areas, setAreas] = useState<AreaStatus[]>([])
  const [loadError, setLoadError] = useState(false)
  const [reloadKey, setReloadKey] = useState(0) // 増やすと、読み直す
  const [celebration, setCelebration] = useState<Celebration | null>(null)
  const [hopKey, setHopKey] = useState(0)
  const [placingId, setPlacingId] = useState<string | null>(null)
  const [choosingArea, setChoosingArea] = useState(false) // 迎えるエリアを保存している途中
  const [stagingId, setStagingId] = useState<string | null>(null) // 動物園に出す姿を保存している動物

  // 動物園の上に重ねて開いたときは、Esc キーで閉じる
  useEffect(() => {
    if (!onClose) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])
  const [message, setMessage] = useState('')
  const prevAnimalsRef = useRef<UserAnimal[] | null>(null) // 前回読み込んだ動物(演出の判定用)
  const [previewCount, setPreviewCount] = useState(0) // 保存を待っている完了の数(成長ゲージに仮で足す)
  const confirmingRef = useRef(0) // 保存できて、次の読み直しで仮の分から引く数

  // タスク画面から呼ばれる。完了を押したとき(preview)と、保存したあと(reload)
  useImperativeHandle(ref, () => ({
    reload: (confirmed = 0) => {
      confirmingRef.current += confirmed
      setReloadKey((key) => key + 1)
    },
    preview: (delta) => {
      setPreviewCount((n) => Math.max(n + delta, 0))
      if (delta > 0) setHopKey((key) => key + 1) // 押してすぐ、ぴょんと跳ねて「+1」
    },
  }))

  // DB から、動物とエリアを読み込む
  useEffect(() => {
    if (!session) return
    let ignore = false

    Promise.all([fetch('/api/user-animals'), fetch('/api/areas')])
      .then(async ([animalsRes, areasRes]) => {
        if (!animalsRes.ok) throw new Error('育成データを読み込めません')
        const animalData = (await animalsRes.json()) as UserAnimal[]
        const areaData = areasRes.ok ? ((await areasRes.json()) as AreaStatus[]) : []
        if (ignore) return

        const change = findChange(prevAnimalsRef.current, animalData)
        prevAnimalsRef.current = animalData
        // 仮で見せていた分が保存できたので、仮の分から引く(「+1」は押したときに出したので、もう出さない)
        const confirmed = confirmingRef.current
        confirmingRef.current = 0

        setAnimals(animalData)
        setAreas(areaData)
        setLoadError(false)
        if (confirmed > 0) setPreviewCount((n) => Math.max(n - confirmed, 0))
        if (change.celebration) setCelebration(change.celebration)
        if (change.progressed && confirmed === 0) setHopKey((key) => key + 1)
      })
      .catch(() => {
        if (!ignore) setLoadError(true)
      })

    return () => {
      ignore = true
    }
  }, [session, reloadKey])

  // 演出と通知は、しばらくしたら消す
  useEffect(() => {
    if (!celebration) return
    const timer = setTimeout(() => setCelebration(null), 3000)
    return () => clearTimeout(timer)
  }, [celebration])

  useEffect(() => {
    if (!message) return
    const timer = setTimeout(() => setMessage(''), 3000)
    return () => clearTimeout(timer)
  }, [message])

  // 大人になった動物を、動物園に送る(配置する)
  const handlePlace = async (target: UserAnimal) => {
    setPlacingId(target.id)
    try {
      const res = await fetch('/api/zoo/place', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userAnimalId: target.id,
          area_type: target.animal.area_type,
          // 位置は 0〜100(%)。地面のあたりに、ランダムで置く
          pos_x: randomBetween(20, 80),
          pos_y: randomBetween(60, 85),
        }),
      })
      if (res.ok) {
        setMessage(`${target.animal.name}を動物園に送りました`)
        setReloadKey((key) => key + 1)
        onChanged?.()
      } else {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        setMessage(body?.error ?? '動物園に送れませんでした')
      }
    } catch {
      setMessage('通信に失敗しました。もう一度ためしてください')
    } finally {
      setPlacingId(null)
    }
  }

  // 動物園に出す姿を変える(見た目だけ。/api/zoo/[id] の display_stage)
  const handleDisplayStage = async (target: UserAnimal, stage: Stage) => {
    if (!target.zooPlacement) return
    setStagingId(target.id)
    try {
      const res = await fetch(`/api/zoo/${target.zooPlacement.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ display_stage: stage }),
      })
      if (res.ok) {
        setMessage(`動物園の${target.animal.name}を「${STAGE_LABEL[stage]}」の姿にしました`)
        setReloadKey((key) => key + 1)
        onChanged?.()
      } else {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        setMessage(body?.error ?? '姿を変えられませんでした')
      }
    } catch {
      setMessage('通信に失敗しました。もう一度ためしてください')
    } finally {
      setStagingId(null)
    }
  }

  // 次の赤ちゃんを迎えるエリアを選ぶ(DB に保存する。/api/areas/next)
  const handleChooseArea = async (type: AreaType) => {
    setChoosingArea(true)
    try {
      const res = await fetch('/api/areas/next', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ area_type: type }),
      })
      if (res.ok) {
        setReloadKey((key) => key + 1)
      } else {
        const body = (await res.json().catch(() => null)) as { error?: string } | null
        setMessage(body?.error ?? 'エリアを選べませんでした')
      }
    } catch {
      setMessage('通信に失敗しました。もう一度ためしてください')
    } finally {
      setChoosingArea(false)
    }
  }

  // ----- 表示用の計算 -----
  const list = animals ?? []
  const growing = list.find((a) => a.stage !== 'ADULT') ?? null // いま育てている動物
  const adults = list.filter((a) => a.stage === 'ADULT')
  const waitingCount = adults.filter((a) => !a.is_placed).length

  // いちばん新しく開園したエリア(新しい赤ちゃんは、このエリアからやってくる)
  const unlockedTypes = AREA_ORDER.filter((type) => areas.find((a) => a.area_type === type)?.is_unlocked)
  const currentArea: AreaType = unlockedTypes[unlockedTypes.length - 1] ?? FIRST_AREA
  const nextArea: AreaType | null = AREA_ORDER[AREA_ORDER.indexOf(currentArea) + 1] ?? null
  const adultsInCurrent = countAdultSpecies(list, currentArea) // 大人まで育てた種類の数
  // エリアの名前(DB の名前があればそれを使う)
  const areaName = (type: AreaType): string =>
    areas.find((a) => a.area_type === type)?.name ?? findAreaDef(type)?.name ?? type
  // エリアの印(背景を丸く切り取った絵)と名前
  const areaLabel = (type: AreaType, badgeSize = 14) => (
    <span className="ik-area-label">
      <AreaBadge type={type} size={badgeSize} />
      {areaName(type)}
    </span>
  )

  // 次の赤ちゃんを迎えるエリア(サーバーの src/lib/game.ts と同じ決め方)。null なら全エリアが満員で、もう来ない
  const animalCounts = countAnimalsByArea(list)
  const chosenArea = areas.find((a) => a.is_next)?.area_type ?? null
  const babyArea = pickBabyArea(unlockedTypes, animalCounts, chosenArea)
  const canChooseArea = unlockedTypes.length >= 2 // 開園しているエリアが2つ以上なら、選べる

  const sceneArea: AreaType = growing ? growing.animal.area_type : (babyArea ?? currentArea)
  const sceneDef = findAreaDef(sceneArea)
  // 水の中の範囲(壁紙の大きさが分かるエリアだけ)
  const sceneWater =
    sceneDef?.waterArea && sceneDef.wallpaperSize ? { area: sceneDef.waterArea, size: sceneDef.wallpaperSize } : undefined
  const savedCount = growing ? Math.min(growing.task_count, ADULT_AT) : 0 // 保存済みの数
  // 保存を待っている完了を、仮で足した数(ゲージに出す)
  const count = growing ? Math.min(growing.task_count + previewCount, ADULT_AT) : 0
  const nextGoal = count < CHILD_AT ? CHILD_AT : ADULT_AT
  const nextGoalLabel = count < CHILD_AT ? '子供' : '大人'
  // 仮の分で、ちょうど子供・大人の数に届いたとき(保存できたら育つ)
  const soonLabel =
    growing && previewCount > 0
      ? count >= ADULT_AT
        ? '大人'
        : count >= CHILD_AT && growing.stage === 'BABY'
          ? '子供'
          : null
      : null
  const babyComing = !growing && previewCount > 0 && babyArea !== null // 仮の完了で、赤ちゃんが来るところ
  const ready = animals !== null && !loadError

  return (
    <section className={`ik-panel${isEmbedded ? ' ik-embedded' : ''}`}>
      {/* ===== 見出し(木の看板) ===== */}
      <header className="ik-head">
        <h2 className="ik-title">
          <PixelIcon name="egg" size={22} /> 育成中の動物
        </h2>
        {onClose ? (
          <button className="ik-btn ik-close" onClick={onClose} aria-label="育成パネルを閉じる">
            <PixelIcon name="close" size={14} />
          </button>
        ) : (
          <Link href="/zoo/map" className="ik-head-link">
            動物園へ <PixelIcon name="arrow" size={12} />
          </Link>
        )}
      </header>

      {/* ===== 舞台(エリアの地面と、歩き回る動物。上に HUD を重ねる) ===== */}
      <div className="ik-scene" style={sceneBackground(sceneArea)}>
        {/* --- 動物 --- */}
        {ready && growing && (
          <AnimalWalker
            key={`${growing.id}-${growing.stage}`}
            name={growing.animal.name}
            stage={growing.stage}
            hopKey={hopKey}
            celebration={celebration?.kind ?? null}
            groundY={sceneDef?.trainingGroundY ?? TRAINING_GROUND_Y}
            water={sceneWater}
          />
        )}

        {/* --- まだ動物がいないとき: シルエットと看板 --- */}
        {ready && !growing && (
          <div className="ik-empty">
            <div className="ik-mystery">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/assets/ui/mystery_animal.png" alt="" draggable={false} />
            </div>
            {/* 全エリアが満員(もう赤ちゃんが来ない)ときは、案内を出さない */}
            {babyArea && (
              <p className="ik-signboard">
                {babyComing ? 'まもなく' : list.length === 0 ? 'タスクを1つ完了すると' : '次のタスクを完了すると'}
                <br />
                赤ちゃんがやってくる!
              </p>
            )}
          </div>
        )}

        {animals === null && !loadError && <p className="ik-note">読み込み中…</p>}
        {loadError && (
          <div className="ik-note">
            <p>動物の情報を読み込めませんでした</p>
            <button className="ik-btn" onClick={() => setReloadKey((key) => key + 1)}>
              もう一度読み込む
            </button>
          </div>
        )}

        {/* --- HUD 左上: 名前とレベル --- */}
        {ready && (
          <div className="ik-hud ik-hud-name">
            <p className="ik-hud-label">{growing ? `Lv.${STAGE_LEVEL[growing.stage]}` : 'Lv.-'}</p>
            <p className="ik-hud-title">{growing ? growing.animal.name : '???'}</p>
            <p className="ik-hud-sub">{growing ? STAGE_LABEL[growing.stage] : 'まだいません'}</p>
          </div>
        )}

        {/* --- HUD 右上: エリアの開園状況 --- */}
        {ready && (
          <div className="ik-hud ik-hud-area">
            <p className="ik-hud-label">{areaLabel(currentArea)}</p>
            <p className="ik-stars" aria-label={`大人まで育てた種類 ${adultsInCurrent} / ${SPECIES_PER_AREA}`}>
              {Array.from({ length: SPECIES_PER_AREA }, (_, i) => (
                <span key={i} className={i < adultsInCurrent ? 'on' : ''}>
                  <PixelIcon name="star" size={16} />
                </span>
              ))}
            </p>
            <p className="ik-hud-sub">
              {nextArea ? (
                <>
                  あと<strong>{Math.max(SPECIES_PER_AREA - adultsInCurrent, 0)}</strong>種で
                  <br />
                  {areaLabel(nextArea)}開園
                </>
              ) : (
                '全エリア開園!'
              )}
            </p>
          </div>
        )}

        {/* --- HUD 下: 成長ゲージ --- */}
        {ready && (
          <div className="ik-hud ik-hud-gauge">
            <div className="ik-gauge-head">
              <span>成長ゲージ</span>
              <span className="ik-gauge-count">
                {count}/{ADULT_AT}
              </span>
            </div>
            <ol className="ik-gauge" aria-label={`成長ゲージ ${count} / ${ADULT_AT}`}>
              {Array.from({ length: ADULT_AT }, (_, i) => {
                const step = i + 1
                const filled = step <= count
                const provisional = filled && step > savedCount // 仮で足したマス(保存を待っている)
                const isNext = growing !== null && step === count + 1
                const milestone = step === CHILD_AT ? '子' : step === ADULT_AT ? '大' : null
                return (
                  <li
                    key={step}
                    className={`ik-cell${filled ? ' filled' : ''}${provisional ? ' provisional' : ''}${isNext ? ' next' : ''}${milestone ? ' milestone' : ''}`}
                  >
                    {milestone && <span className="ik-cell-mark">{milestone}</span>}
                  </li>
                )
              })}
            </ol>
            <p className="ik-gauge-hint">
              {soonLabel ? (
                <>もうすぐ{soonLabel}に!</>
              ) : growing ? (
                <>
                  あと<strong>{nextGoal - count}</strong>タスクで{nextGoalLabel}に!
                </>
              ) : babyComing ? (
                'まもなく赤ちゃんがやってきます'
              ) : babyArea ? (
                'タスクを完了して、新しい動物を迎えよう'
              ) : null}
            </p>
          </div>
        )}

        {/* --- 演出: LEVEL UP! / NEW! --- */}
        {celebration && (
          <div className={`ik-banner ik-banner-${celebration.kind}`} role="status">
            <p className="ik-banner-big">{celebration.kind === 'growUp' ? 'LEVEL UP!' : 'NEW!'}</p>
            <p className="ik-banner-text">{celebration.text}</p>
          </div>
        )}
      </div>

      {/* ===== 次の赤ちゃんを迎えるエリア(開園しているエリアが2つ以上のとき) ===== */}
      {ready && canChooseArea && (
        <div className="ik-box">
          <div className="ik-box-head">
            <span>次に迎えるエリア</span>
            <span className="ik-box-note">1エリア{MAX_ANIMALS_PER_AREA}匹まで</span>
          </div>
          <div className="ik-area-choices" role="radiogroup" aria-label="次の赤ちゃんを迎えるエリア">
            {AREA_ORDER.map((type) => {
              const unlocked = unlockedTypes.includes(type)
              const animalCount = animalCounts[type] ?? 0
              const full = animalCount >= MAX_ANIMALS_PER_AREA
              const selected = type === babyArea
              return (
                <button
                  key={type}
                  role="radio"
                  aria-checked={selected}
                  className={`ik-area-choice${selected ? ' selected' : ''}`}
                  onClick={() => handleChooseArea(type)}
                  disabled={!unlocked || full || selected || choosingArea}
                >
                  <span className="ik-area-choice-name">
                    {unlocked ? areaLabel(type, 16) : <PixelIcon name="lock" size={18} label="まだ開園していません" />}
                  </span>
                  {unlocked && (
                    <span className="ik-area-choice-count">
                      {animalCount}/{MAX_ANIMALS_PER_AREA}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* ===== タスク画面: 送れる大人がいるときだけ、動物園の育成パネルへの案内を出す ===== */}
      {!inZoo && waitingCount > 0 && (
        <Link href="/zoo/training" className="ik-adult-notice">
          <PixelIcon name="paw" size={16} /> 大人になった動物が <strong>{waitingCount}</strong> 匹います{' '}
          <PixelIcon name="arrow" size={11} /> 動物園で見る
        </Link>
      )}

      {/* ===== 大人になった動物(動物園で開いたときだけ。動物園に送れる・出す姿を選べる) ===== */}
      {inZoo && adults.length > 0 && (
        <div className="ik-box">
          <div className="ik-box-head">
            <span>大人になった動物</span>
            {waitingCount > 0 && <span className="ik-badge">送れる {waitingCount}</span>}
          </div>
          <ul className="ik-adults">
            {adults.map((a) => (
              <li key={a.id} className="ik-adult">
                <AnimalThumb name={a.animal.name} stage={a.zooPlacement?.display_stage ?? 'ADULT'} />
                <div className="ik-adult-text">
                  <p className="ik-adult-name">{a.animal.name}</p>
                  <p className="ik-adult-area">{areaLabel(a.animal.area_type)}</p>
                </div>
                {a.is_placed && a.zooPlacement ? (
                  <div className="ik-placed-box">
                    <span className="ik-placed">
                    <PixelIcon name="check" size={12} /> 動物園にいます
                  </span>
                    {/* 動物園に出す姿(見た目だけ。成長段階は大人のまま) */}
                    <div className="ik-stage-pick" role="radiogroup" aria-label={`${a.animal.name}の動物園での姿`}>
                      {(['BABY', 'CHILD', 'ADULT'] as const).map((stage) => {
                        const current = (a.zooPlacement?.display_stage ?? 'ADULT') === stage
                        return (
                          <button
                            key={stage}
                            role="radio"
                            aria-checked={current}
                            className={`ik-stage-btn${current ? ' current' : ''}`}
                            onClick={() => handleDisplayStage(a, stage)}
                            disabled={current || stagingId !== null}
                          >
                            {STAGE_LABEL[stage]}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ) : a.is_placed ? (
                  <span className="ik-placed">
                    <PixelIcon name="check" size={12} /> 動物園にいます
                  </span>
                ) : (
                  <button className="ik-btn ik-btn-go" onClick={() => handlePlace(a)} disabled={placingId !== null}>
                    {placingId === a.id ? '送っています…' : '動物園へ送る'}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {message && (
        <p className="ik-message" role="status">
          {message}
        </p>
      )}

      <style jsx global>{`
        /* ---- パネル全体(木の枠) ---- */
        .ik-panel {
          container-type: inline-size;
          display: flex;
          flex-direction: column;
          gap: 12px;
          width: 100%;
          padding: 14px;
          background: var(--wood, #8b5e34);
          border: 3px solid var(--wood-dark, #6b4423);
          border-radius: 16px;
          box-shadow: 0 4px 0 var(--wood-dark, #6b4423);
          color: #f4e6b8;
          font-family: var(--font-dot, monospace);
          user-select: none;
        }
        /* タスク画面で横に並ぶとき(PC): 画面の高さに収め、はみ出す分はパネルの中でスクロール */
        @media (min-width: 1024px) {
          .ik-panel.ik-embedded {
            max-height: calc(100dvh - 48px);
            overflow-y: auto;
          }
        }
        /* 右から引き出すパネル(スマホ・タブレット)では、角を丸めない */
        @media (max-width: 1023px) {
          .ik-panel.ik-embedded {
            border-radius: 0;
            box-shadow: none;
            min-height: 100%;
          }
        }

        /* ---- 見出し ---- */
        .ik-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
          padding: 2px 4px;
        }
        .ik-title {
          font-family: var(--font-round, sans-serif);
          font-size: 18px;
          font-weight: 700;
          letter-spacing: 0.06em;
          color: var(--cream, #fffaf0);
        }
        .ik-head-link {
          font-size: 13px;
          color: #ffe066;
          white-space: nowrap;
        }
        .ik-head-link:hover {
          text-decoration: underline;
        }

        /* ---- 舞台 ---- */
        .ik-scene {
          position: relative;
          flex-shrink: 0; /* パネルの中身が増えても縮めない(縮むと、舞台が線のように潰れる) */
          container-type: inline-size; /* 中の大きさを、舞台の横幅に合わせる(cqw) */
          aspect-ratio: 1 / 1;
          overflow: hidden;
          border: 4px solid #0b0d17;
          border-radius: 6px;
          background-color: #6fae4a;
          background-size: cover;
          background-position: center bottom;
          image-rendering: pixelated;
        }
        @container (max-width: 400px) {
          .ik-scene {
            aspect-ratio: 4 / 5;
          }
        }
        .ik-note {
          position: absolute;
          inset: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 10px;
          text-shadow: 0 2px 0 #0b0d17;
          z-index: 4;
        }

        /* ---- 歩く動物 ---- */
        .ik-walker {
          position: absolute;
          left: 50%;
          bottom: 30%; /* 足元の高さ。エリアごとの高さ(trainingGroundY)を style で上書きする */
          display: flex;
          flex-direction: column;
          align-items: center;
          transform: translateX(-50%);
          z-index: 1;
        }
        .ik-walker-body {
          position: relative;
          z-index: 1;
        }
        .ik-flip {
          transform-origin: center bottom;
        }
        .ik-sprite {
          display: block;
          background-repeat: no-repeat;
          image-rendering: pixelated;
        }
        .ik-placeholder {
          display: block;
          height: auto;
          opacity: 0.8;
          transform-origin: center bottom;
          image-rendering: pixelated;
        }
        .ik-walker.walking .ik-placeholder {
          animation: ik-step 0.4s steps(2) infinite;
        }
        .ik-shadow {
          height: 3cqw;
          margin-top: -2.2cqw;
          border-radius: 50%;
          background: rgba(0, 0, 0, 0.25);
        }
        @keyframes ik-step {
          0% {
            transform: translateY(0) rotate(-3deg);
          }
          100% {
            transform: translateY(-0.8cqw) rotate(3deg);
          }
        }
        .ik-hop {
          animation: ik-hop 0.6s ease-out;
        }
        @keyframes ik-hop {
          0% {
            transform: translateY(0);
          }
          35% {
            transform: translateY(-7cqw);
          }
          60% {
            transform: translateY(0);
          }
          75% {
            transform: translateY(-2cqw);
          }
          100% {
            transform: translateY(0);
          }
        }
        .ik-plus {
          position: absolute;
          left: 50%;
          top: -4cqw;
          z-index: 2;
          font-size: 6cqw;
          font-weight: bold;
          color: #ffe066;
          text-shadow: 2px 2px 0 #0b0d17;
          pointer-events: none;
          animation: ik-float 1.2s ease-out forwards;
        }
        @keyframes ik-float {
          0% {
            transform: translate(-50%, 0);
            opacity: 0;
          }
          20% {
            opacity: 1;
          }
          100% {
            transform: translate(-50%, -10cqw);
            opacity: 0;
          }
        }

        /* 光の柱(成長したとき・新しい動物が来たとき) */
        .ik-pillar {
          position: absolute;
          left: 50%;
          bottom: 0;
          width: 120%;
          height: 200cqw;
          transform: translateX(-50%);
          background: linear-gradient(to top, rgba(255, 240, 160, 0.85), rgba(255, 240, 160, 0));
          /* 左右の端をぼかして、柱の形にする */
          mask-image: linear-gradient(to right, transparent, #000 30%, #000 70%, transparent);
          -webkit-mask-image: linear-gradient(to right, transparent, #000 30%, #000 70%, transparent);
          animation: ik-pillar 3s ease-out forwards;
          pointer-events: none;
        }
        .ik-pillar-acquired {
          background: linear-gradient(to top, rgba(170, 240, 255, 0.85), rgba(170, 240, 255, 0));
        }
        @keyframes ik-pillar {
          0% {
            opacity: 0;
            transform: translateX(-50%) scaleX(0.2);
          }
          15% {
            opacity: 1;
            transform: translateX(-50%) scaleX(1);
          }
          75% {
            opacity: 0.8;
          }
          100% {
            opacity: 0;
            transform: translateX(-50%) scaleX(0.6);
          }
        }
        .ik-sparkle {
          position: absolute;
          z-index: 2;
          font-size: 5cqw;
          color: #fff6b0;
          text-shadow: 0 0 6px #fff;
          animation: ik-twinkle 0.9s ease-in-out infinite;
          pointer-events: none;
        }
        .ik-sparkle-1 {
          left: -10%;
          top: 10%;
        }
        .ik-sparkle-2 {
          right: -10%;
          top: 30%;
          animation-delay: 0.3s;
        }
        .ik-sparkle-3 {
          left: 45%;
          top: -15%;
          animation-delay: 0.6s;
        }
        @keyframes ik-twinkle {
          0%,
          100% {
            transform: scale(0.5);
            opacity: 0.2;
          }
          50% {
            transform: scale(1.2);
            opacity: 1;
          }
        }

        /* ---- まだ動物がいないとき ---- */
        .ik-empty {
          position: absolute;
          left: 0;
          right: 0;
          bottom: 30%;
          display: flex;
          flex-direction: column;
          align-items: center;
          z-index: 1;
        }
        .ik-mystery {
          width: 26cqw;
          animation: ik-sway 1.6s ease-in-out infinite;
          transform-origin: bottom center;
        }
        .ik-mystery img {
          display: block;
          width: 100%;
          height: auto;
          opacity: 0.75;
        }
        @keyframes ik-sway {
          0%,
          100% {
            transform: rotate(-6deg);
          }
          50% {
            transform: rotate(6deg);
          }
        }
        .ik-signboard {
          margin-top: -2cqw;
          padding: 8px 14px;
          background: var(--wood, #8b5e34);
          border: 3px solid var(--wood-dark, #6b4423);
          box-shadow: 0 3px 0 var(--wood-dark, #6b4423);
          color: var(--cream, #fffaf0);
          font-family: var(--font-round, sans-serif);
          font-weight: 700;
          font-size: 13px;
          line-height: 1.6;
          text-align: center;
        }

        /* ---- HUD(ドット風の枠) ---- */
        .ik-hud {
          position: absolute;
          z-index: 3;
          padding: 6px 9px;
          background: rgba(30, 34, 53, 0.88);
          border: 3px solid #f4e6b8;
          box-shadow: 0 0 0 3px #0b0d17;
          color: #f4e6b8;
          line-height: 1.35;
        }
        .ik-hud-label {
          font-size: 12px;
          color: #ffe066;
        }
        .ik-hud-title {
          font-size: 16px;
          font-weight: bold;
        }
        .ik-hud-sub {
          font-size: 12px;
        }
        .ik-hud-sub strong {
          margin: 0 2px;
          font-size: 14px;
          color: #ff8a65;
        }
        .ik-hud-name {
          top: 9px;
          left: 9px;
          max-width: 46%;
        }
        .ik-hud-area {
          top: 9px;
          right: 9px;
          max-width: 46%;
          text-align: right;
        }
        /* 狭いパネル(スマホの引き出し)では、上の2つの枠を少し広げ、文字が折れにくいようにする */
        @container (max-width: 400px) {
          .ik-hud {
            padding: 5px 6px;
          }
          .ik-hud-name,
          .ik-hud-area {
            max-width: 50%;
          }
        }
        .ik-stars {
          display: flex;
          justify-content: flex-end;
          gap: 3px;
          margin: 2px 0;
        }
        /* まだ大人にしていない種類の星は、灰色で薄くする */
        .ik-stars span {
          display: inline-flex;
          filter: grayscale(1) brightness(0.6);
          opacity: 0.6;
        }
        .ik-stars .on {
          filter: none;
          opacity: 1;
        }

        /* 成長ゲージ */
        .ik-hud-gauge {
          left: 9px;
          right: 9px;
          bottom: 9px;
        }
        .ik-gauge-head {
          display: flex;
          justify-content: space-between;
          font-size: 12px;
          margin-bottom: 4px;
        }
        .ik-gauge-count {
          color: #ffe066;
        }
        .ik-gauge {
          display: grid;
          grid-template-columns: repeat(9, 1fr);
          gap: 3px;
          list-style: none;
          margin: 0;
          padding: 0;
        }
        .ik-cell {
          position: relative;
          height: 18px;
          background: #3a3f5c;
          border: 2px solid #0b0d17;
        }
        .ik-cell.filled {
          background: #7bd85a;
          box-shadow: inset 0 3px 0 #b6f59a, inset 0 -3px 0 #4f9e36;
        }
        /* 仮で足したマス(保存を待っている間)。うすく点滅させる */
        .ik-cell.filled.provisional {
          animation: ik-provisional 0.8s ease-in-out infinite alternate;
        }
        @keyframes ik-provisional {
          0% {
            opacity: 1;
          }
          100% {
            opacity: 0.45;
          }
        }
        .ik-cell.milestone {
          border-color: #ffd84a;
        }
        .ik-cell.next {
          animation: ik-blink 0.9s steps(2) infinite;
        }
        @keyframes ik-blink {
          0% {
            background: #3a3f5c;
          }
          100% {
            background: #6b7a4a;
          }
        }
        .ik-cell-mark {
          position: absolute;
          inset: 0;
          display: grid;
          place-items: center;
          font-size: 12px;
          color: #ffd84a;
          text-shadow: 1px 1px 0 #0b0d17;
        }
        .ik-cell.filled .ik-cell-mark {
          color: #fff;
        }
        .ik-gauge-hint {
          margin-top: 5px;
          font-size: 12px;
        }
        .ik-gauge-hint strong {
          margin: 0 2px;
          font-size: 15px;
          color: #ff8a65;
        }

        /* ---- 演出の文字 ---- */
        .ik-banner {
          position: absolute;
          left: 50%;
          top: 19%;
          z-index: 4;
          transform: translateX(-50%);
          text-align: center;
          white-space: nowrap;
          pointer-events: none;
          animation: ik-pop 0.5s ease-out;
        }
        .ik-banner-big {
          font-size: 10cqw;
          font-weight: bold;
          color: #ffe066;
          text-shadow: 3px 3px 0 #c0392b, -2px -2px 0 #0b0d17, 2px -2px 0 #0b0d17, -2px 2px 0 #0b0d17;
          letter-spacing: 0.05em;
          animation: ik-shine 0.5s steps(2) infinite;
        }
        .ik-banner-acquired .ik-banner-big {
          color: #aaf0ff;
          text-shadow: 3px 3px 0 #2f6fb0, -2px -2px 0 #0b0d17, 2px -2px 0 #0b0d17, -2px 2px 0 #0b0d17;
        }
        .ik-banner-text {
          display: inline-block;
          margin-top: 4px;
          padding: 4px 10px;
          background: rgba(30, 34, 53, 0.9);
          border: 3px solid #f4e6b8;
          box-shadow: 0 0 0 3px #0b0d17;
          font-size: 13px;
        }
        @keyframes ik-pop {
          0% {
            transform: translateX(-50%) scale(0.3);
            opacity: 0;
          }
          70% {
            transform: translateX(-50%) scale(1.15);
            opacity: 1;
          }
          100% {
            transform: translateX(-50%) scale(1);
          }
        }
        @keyframes ik-shine {
          0% {
            filter: brightness(1);
          }
          100% {
            filter: brightness(1.3);
          }
        }

        /* ---- 見出しの閉じるボタン(動物園の上に開いたとき) ---- */
        .ik-close {
          min-width: 44px;
          min-height: 44px;
          font-size: 16px;
        }

        /* ---- タスク画面: 送れる大人がいるときの案内 ---- */
        .ik-adult-notice {
          display: block;
          padding: 10px 12px;
          background: #1e2235;
          border: 3px solid #f4e6b8;
          box-shadow: 0 0 0 3px #0b0d17;
          color: #f4e6b8;
          font-size: 13px;
          line-height: 1.5;
        }
        .ik-adult-notice strong {
          margin: 0 2px;
          font-size: 15px;
          color: #ff8a65;
        }
        .ik-adult-notice:hover {
          background: #2a2f48;
          text-decoration: underline;
        }

        /* ---- 動物園に出す姿 ---- */
        .ik-placed-box {
          margin-left: auto; /* 狭くて次の行に回ったときも、右に寄せる */
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 4px;
        }
        .ik-stage-pick {
          display: flex;
          gap: 4px;
        }
        .ik-stage-btn {
          min-width: 44px;
          min-height: 32px;
          padding: 2px 6px;
          font-family: inherit;
          font-size: 12px;
          color: #1e2235;
          background: #f4e6b8;
          border: 2px solid #0b0d17;
          cursor: pointer;
        }
        .ik-stage-btn:hover:not(:disabled) {
          background: #fff2c6;
        }
        .ik-stage-btn.current {
          background: #ffe066;
          border-color: #c0392b;
          font-weight: bold;
          cursor: default;
        }
        .ik-stage-btn:disabled:not(.current) {
          opacity: 0.6;
          cursor: default;
        }

        /* ---- 次に迎えるエリア ---- */
        .ik-box-note {
          font-size: 12px;
          font-weight: normal;
          color: #b9b08c;
        }
        .ik-area-choices {
          display: grid;
          grid-template-columns: repeat(4, 1fr);
          gap: 6px;
        }
        @container (max-width: 400px) {
          .ik-area-choices {
            grid-template-columns: repeat(2, 1fr);
          }
        }
        .ik-area-choice {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 2px;
          min-height: 44px;
          padding: 4px 2px;
          font-family: inherit;
          color: #1e2235;
          background: #f4e6b8;
          border: 3px solid #0b0d17;
          box-shadow: inset -3px -3px 0 #c9b273;
          cursor: pointer;
        }
        .ik-area-choice:hover:not(:disabled) {
          background: #fff2c6;
        }
        .ik-area-choice.selected {
          background: #ffe066;
          border-color: #c0392b;
          cursor: default;
        }
        .ik-area-choice:disabled:not(.selected) {
          background: #6b6f87;
          color: #e6e1cc;
          box-shadow: inset -3px -3px 0 #4e5169;
          cursor: default;
        }
        .ik-area-choice-name {
          font-size: 12px;
          font-weight: bold;
          white-space: nowrap;
        }
        .ik-area-choice-count {
          font-size: 12px;
        }

        /* ---- 大人になった動物 ---- */
        .ik-box {
          padding: 10px 12px;
          background: #1e2235;
          border: 3px solid #f4e6b8;
          box-shadow: 0 0 0 3px #0b0d17;
        }
        .ik-box-head {
          display: flex;
          align-items: center;
          justify-content: space-between;
          margin-bottom: 8px;
          font-size: 14px;
          font-weight: bold;
        }
        .ik-badge {
          padding: 1px 8px;
          background: #c0392b;
          color: #fff;
          font-size: 12px;
          animation: ik-blink-badge 1s steps(2) infinite;
        }
        @keyframes ik-blink-badge {
          0% {
            opacity: 1;
          }
          100% {
            opacity: 0.6;
          }
        }
        .ik-adults {
          display: flex;
          flex-direction: column;
          gap: 6px;
          list-style: none;
          margin: 0;
          padding: 0;
        }
        .ik-adult {
          display: flex;
          flex-wrap: wrap; /* 狭いときは、姿のボタンを次の行に回す */
          align-items: center;
          gap: 10px;
          padding: 4px 6px;
          background: #2a2f48;
          border: 2px solid #0b0d17;
        }
        .ik-thumb {
          width: 40px;
          flex-shrink: 0;
        }
        .ik-thumb-placeholder {
          height: auto;
          opacity: 0.8;
          image-rendering: pixelated;
        }
        .ik-area-label {
          display: inline-flex;
          align-items: center;
          gap: 4px;
        }
        .ik-adult-text {
          flex: 1;
          min-width: 0;
        }
        .ik-adult-name {
          font-size: 14px;
          font-weight: bold;
        }
        .ik-adult-area {
          font-size: 12px;
          color: #b9b08c;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .ik-placed {
          font-size: 12px;
          color: #7bd85a;
          white-space: nowrap;
        }

        /* ---- ボタン(押すと沈む) ---- */
        .ik-btn {
          font-family: inherit;
          font-size: 12px;
          color: #1e2235;
          background: #f4e6b8;
          border: 3px solid #0b0d17;
          box-shadow: inset -3px -3px 0 #c9b273, 3px 3px 0 #0b0d17;
          padding: 5px 10px;
          white-space: nowrap;
          cursor: pointer;
        }
        .ik-btn:hover:not(:disabled) {
          background: #fff2c6;
        }
        .ik-btn:active:not(:disabled) {
          transform: translate(3px, 3px);
          box-shadow: inset -3px -3px 0 #c9b273, 0 0 0 #0b0d17;
        }
        .ik-btn:disabled {
          opacity: 0.6;
          cursor: default;
        }
        .ik-btn-go {
          background: #7bd85a;
          box-shadow: inset -3px -3px 0 #4f9e36, 3px 3px 0 #0b0d17;
        }
        .ik-btn-go:hover:not(:disabled) {
          background: #9be67f;
        }

        /* ---- 通知 ---- */
        .ik-message {
          padding: 6px 10px;
          background: #1e2235;
          border: 3px solid #7bd85a;
          color: #7bd85a;
          font-size: 13px;
          text-align: center;
        }

        /* 動きを減らす設定の人には、アニメーションを止める */
        @media (prefers-reduced-motion: reduce) {
          .ik-walker.walking .ik-placeholder,
          .ik-hop,
          .ik-plus,
          .ik-pillar,
          .ik-sparkle,
          .ik-mystery,
          .ik-cell.next,
          .ik-cell.filled.provisional,
          .ik-banner,
          .ik-banner-big,
          .ik-badge {
            animation: none;
          }
        }
      `}</style>
    </section>
  )
})

IkuseiView.displayName = 'IkuseiView'
