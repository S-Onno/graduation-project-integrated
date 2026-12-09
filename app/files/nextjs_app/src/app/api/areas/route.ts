import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { countAnimalsByArea } from '@/lib/zooAreas'
import { ensureFirstArea } from '@/lib/game'
import type { AreaType } from '@/lib/zooAreas'

// エリアの一覧。ユーザーごとに、開園しているか・迎えた動物の数・次の赤ちゃんを迎えるエリアに選んでいるか、を付ける
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // サバンナが開いていないアカウントは、ここで開園にする(登録のときに開けなかった場合の直し)
  await ensureFirstArea(prisma, session.user.id)

  const [areas, userAreas, user, userAnimals] = await Promise.all([
    prisma.area.findMany({ orderBy: { order: 'asc' } }),
    prisma.userArea.findMany({ where: { userId: session.user.id } }),
    prisma.user.findUnique({ where: { id: session.user.id }, select: { next_area_type: true } }),
    prisma.userAnimal.findMany({ where: { userId: session.user.id }, select: { animal: { select: { area_type: true } } } }),
  ])
  const counts = countAnimalsByArea(userAnimals)

  const result = areas.map(area => ({
    ...area,
    is_unlocked: userAreas.find(ua => ua.area_type === area.area_type)?.is_unlocked ?? false,
    unlocked_at: userAreas.find(ua => ua.area_type === area.area_type)?.unlocked_at ?? null,
    animal_count: counts[area.area_type as AreaType] ?? 0, // 迎えた動物の数(赤ちゃん〜大人)
    is_next: user?.next_area_type === area.area_type, // 次の赤ちゃんを迎えるエリアに選んでいる
  }))

  return NextResponse.json(result)
}
