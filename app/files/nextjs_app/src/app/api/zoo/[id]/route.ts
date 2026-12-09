import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import type { AnimalStage } from '@/generated/prisma/client'

const STAGES: AnimalStage[] = ['BABY', 'CHILD', 'ADULT']

const isPercent = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100

// 動物園に置いた動物の、位置(pos_x, pos_y)や、動物園に出す姿(display_stage)を変える
// 送った項目だけを変える。display_stage は見た目だけで、成長段階(UserAnimal.stage)は変えない
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { id } = await params
  const body = await req.json().catch(() => null)
  if (!body || typeof body !== 'object') {
    return NextResponse.json({ error: '不正なリクエストです' }, { status: 400 })
  }

  const data: { pos_x?: number; pos_y?: number; display_stage?: AnimalStage } = {}
  if ('pos_x' in body || 'pos_y' in body) {
    if (!isPercent(body.pos_x) || !isPercent(body.pos_y)) {
      return NextResponse.json({ error: '配置座標は0から100の範囲内の有効な数値で指定してください' }, { status: 400 })
    }
    data.pos_x = body.pos_x
    data.pos_y = body.pos_y
  }
  if ('display_stage' in body) {
    if (!STAGES.includes(body.display_stage)) {
      return NextResponse.json({ error: '姿は BABY・CHILD・ADULT のどれかで指定してください' }, { status: 400 })
    }
    data.display_stage = body.display_stage
  }
  if (Object.keys(data).length === 0) {
    return NextResponse.json({ error: '変える項目がありません' }, { status: 400 })
  }

  // 自分が置いた動物だけ変えられる
  const placement = await prisma.zooPlacement.findFirst({ where: { id, userId: session.user.id } })
  if (!placement) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const updated = await prisma.zooPlacement.update({ where: { id }, data })
  return NextResponse.json(updated)
}
