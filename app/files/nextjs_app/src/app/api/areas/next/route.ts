import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { AREA_ORDER, MAX_ANIMALS_PER_AREA } from '@/lib/zooAreas'
import type { AreaType } from '@/lib/zooAreas'

// 次の赤ちゃんを迎えるエリアを選ぶ(育成パネルから呼ぶ)
// body: { area_type: 'JUNGLE' など }。null を送ると、選ぶのをやめる(いちばん新しく開園したエリアから来る)
// 開園していないエリアと、満員(MAX_ANIMALS_PER_AREA 匹)のエリアは選べない
export async function PATCH(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const userId = session.user.id

  const body = await req.json().catch(() => null)
  if (!body || !('area_type' in body)) {
    return NextResponse.json({ error: '不正なリクエストです' }, { status: 400 })
  }
  const raw = body.area_type
  if (raw === null) {
    await prisma.user.update({ where: { id: userId }, data: { next_area_type: null } })
    return NextResponse.json({ next_area_type: null })
  }
  const areaType = typeof raw === 'string' ? (raw.toUpperCase() as AreaType) : null
  if (!areaType || !AREA_ORDER.includes(areaType)) {
    return NextResponse.json({ error: '無効なエリア種別です' }, { status: 400 })
  }

  const [userArea, count] = await Promise.all([
    prisma.userArea.findUnique({ where: { userId_area_type: { userId, area_type: areaType } } }),
    prisma.userAnimal.count({ where: { userId, animal: { area_type: areaType } } }),
  ])
  if (!userArea?.is_unlocked) {
    return NextResponse.json({ error: 'まだ開園していないエリアです' }, { status: 400 })
  }
  if (count >= MAX_ANIMALS_PER_AREA) {
    return NextResponse.json({ error: `このエリアはもう満員です(${MAX_ANIMALS_PER_AREA}匹)` }, { status: 400 })
  }

  await prisma.user.update({ where: { id: userId }, data: { next_area_type: areaType } })
  return NextResponse.json({ next_area_type: areaType })
}
