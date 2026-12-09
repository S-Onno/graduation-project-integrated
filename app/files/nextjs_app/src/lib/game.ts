/* ============================================================
 * 育成のルール(サーバーで使う)
 *
 * - 成長: 1〜3タスク: 赤ちゃん / 4〜8タスク: 子供 / 9タスク: 大人
 * - 新しい赤ちゃん: 育成パネルで選んだエリア(User.next_area_type)から来る。
 *   選んでいない・満員のときは、空きのある開園済みのエリアのうち、いちばん新しいエリアから来る。
 *   1エリアは MAX_ANIMALS_PER_AREA 匹まで。全エリアが満員なら来ない
 *   そのエリアで、まだ迎えたことがない種類からランダムに選ぶ(最初の3匹は種類が重ならない)
 * - 開園: エリアの全種類(3種)を大人まで育てると、次のエリアが開園する
 *
 * どの関数も、db にトランザクション(tx)を渡して使う
 * (タスク完了の API で、同じユーザーの処理を1つずつ順番に行うため)
 * ============================================================ */

import { AnimalStage } from '@/generated/prisma/client'
import type { Prisma } from '@/generated/prisma/client'
import { prisma } from './prisma'
import { AREA_ORDER, FIRST_AREA, countAnimalsByArea, findAreaDef, pickBabyArea } from './zooAreas'
import type { AreaType } from './zooAreas'

type Db = Prisma.TransactionClient | typeof prisma

export function calcStage(taskCount: number): AnimalStage {
  if (taskCount >= 9) return 'ADULT'
  if (taskCount >= 4) return 'CHILD'
  return 'BABY'
}

// 最初のエリア(サバンナ)を、必ず開園にする。
// エリアや動物の一覧(seed で入る)がまだ DB にないときは、src/lib/zooAreas.ts の内容で作る。
// 新規登録・赤ちゃんを迎えるとき・エリアの一覧を読むときに呼ぶ
// (seed より前に登録した、などでサバンナが開いていないアカウントも、ここで直る)
// withAnimals: 動物の一覧もなければ作る。同時に呼ばれて二重に作らないよう、
// タスク完了のロックの中で動く acquireNewAnimal だけが true にする
export async function ensureFirstArea(db: Db, userId: string, withAnimals = false): Promise<void> {
  const def = findAreaDef(FIRST_AREA)
  await db.area.upsert({
    where: { area_type: FIRST_AREA },
    update: {},
    create: { area_type: FIRST_AREA, name: def?.name ?? 'サバンナ', order: AREA_ORDER.indexOf(FIRST_AREA) + 1 },
  })
  if (withAnimals && def && (await db.animal.count({ where: { area_type: FIRST_AREA } })) === 0) {
    await db.animal.createMany({ data: def.animals.map((a) => ({ name: a.name, area_type: FIRST_AREA })) })
  }
  const userArea = await db.userArea.findUnique({ where: { userId_area_type: { userId, area_type: FIRST_AREA } } })
  if (userArea?.is_unlocked) return
  await db.userArea.upsert({
    where: { userId_area_type: { userId, area_type: FIRST_AREA } },
    update: { is_unlocked: true, unlocked_at: new Date() },
    create: { userId, area_type: FIRST_AREA, is_unlocked: true, unlocked_at: new Date() },
  })
}

// 新しい赤ちゃんを迎える。迎えた動物を返す(迎えられなかったときは null)
// 最初の1匹は、必ず最初のエリア(サバンナ)から迎える
// どのエリアから迎えるかは pickBabyArea(src/lib/zooAreas.ts)で決める。
// 1エリアに迎えられるのは MAX_ANIMALS_PER_AREA 匹まで。全エリアが満員なら迎えない
export async function acquireNewAnimal(db: Db, userId: string) {
  await ensureFirstArea(db, userId, true)
  const [unlockedAreas, user, ownedAll] = await Promise.all([
    db.userArea.findMany({ where: { userId, is_unlocked: true } }),
    db.user.findUnique({ where: { id: userId }, select: { next_area_type: true } }),
    db.userAnimal.findMany({ where: { userId }, select: { animalId: true, animal: { select: { area_type: true } } } }),
  ])
  const unlockedTypes = unlockedAreas.map((a) => a.area_type as AreaType)
  const area =
    ownedAll.length === 0
      ? FIRST_AREA // 最初の1匹は、選んだエリアに関係なくサバンナから
      : pickBabyArea(unlockedTypes, countAnimalsByArea(ownedAll), (user?.next_area_type as AreaType) ?? null)
  if (!area) return null
  const animals = await db.animal.findMany({ where: { area_type: area } })
  if (animals.length === 0) return null

  // そのエリアで、まだ迎えたことがない種類(各エリアの最初の3匹は、種類が重ならない)
  const ownedIds = new Set(ownedAll.filter((o) => o.animal.area_type === area).map((o) => o.animalId))
  const notYetOwned = animals.filter((a) => !ownedIds.has(a.id))

  // 3種そろったあと(4〜6匹目)は、そのエリアの3種からランダムに選ぶ
  const candidates = notYetOwned.length > 0 ? notYetOwned : animals
  const animal = candidates[Math.floor(Math.random() * candidates.length)]

  return db.userAnimal.create({
    data: { userId, animalId: animal.id, stage: 'BABY', task_count: 1 },
    include: { animal: true },
  })
}

// エリアの全種類が大人になっていたら、次のエリアを開園する。
// 新しく開園したエリアを返す(開園しなかったとき・すでに開園していたときは null)
export async function checkAreaUnlock(db: Db, userId: string, areaType: AreaType): Promise<AreaType | null> {
  const species = await db.animal.findMany({ where: { area_type: areaType }, select: { id: true } })
  if (species.length === 0) return null

  // 大人まで育てた種類(同じ種類を何匹育てても1と数える)
  const adultSpecies = await db.userAnimal.findMany({
    where: { userId, stage: 'ADULT', animal: { area_type: areaType } },
    select: { animalId: true },
    distinct: ['animalId'],
  })
  if (adultSpecies.length < species.length) return null

  const currentIndex = AREA_ORDER.indexOf(areaType)
  if (currentIndex === -1 || currentIndex >= AREA_ORDER.length - 1) return null
  const nextArea = AREA_ORDER[currentIndex + 1]

  const existing = await db.userArea.findUnique({
    where: { userId_area_type: { userId, area_type: nextArea } },
  })
  if (existing?.is_unlocked) return null

  await db.userArea.upsert({
    where: { userId_area_type: { userId, area_type: nextArea } },
    update: { is_unlocked: true, unlocked_at: new Date() },
    create: { userId, area_type: nextArea, is_unlocked: true, unlocked_at: new Date() },
  })
  return nextArea
}
