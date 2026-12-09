import { NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'

/* ============================================================
 * チュートリアルを見終わったか
 *
 * GET:   { done: boolean }
 * PATCH: 見終わったと記録する(最後まで見た・スキップした)。{ done: true } を返す
 * ============================================================ */

export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const user = await prisma.user.findUnique({ where: { id: session.user.id }, select: { tutorial_done: true } })
  if (!user) return NextResponse.json({ error: 'ユーザーが見つかりません' }, { status: 404 })
  return NextResponse.json({ done: user.tutorial_done })
}

export async function PATCH() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  await prisma.user.update({ where: { id: session.user.id }, data: { tutorial_done: true } })
  return NextResponse.json({ done: true })
}
