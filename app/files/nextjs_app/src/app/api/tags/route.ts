import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { ensureTemplateTags } from '@/lib/tagServer'
import { MAX_TAGS, checkTagName, isTagColor, nextTagColor } from '@/lib/tags'

const TAG_SELECT = { id: true, name: true, color: true, order: true } as const

// 自分のタグの一覧(並び順)。初めて開いたときに、テンプレート(勉強・生活・趣味)を作る
export async function GET() {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  await ensureTemplateTags(session.user.id)
  const tags = await prisma.tag.findMany({
    where: { userId: session.user.id },
    select: TAG_SELECT,
    orderBy: [{ order: 'asc' }, { created_at: 'asc' }],
  })
  return NextResponse.json(tags)
}

// タグを作る。body: { name, color? }(color を省くと、まだ使っていない色)
export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const userId = session.user.id

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: '不正なリクエストです' }, { status: 400 })

  const checked = checkTagName(body.name)
  if ('error' in checked) return NextResponse.json({ error: checked.error }, { status: 400 })
  if (body.color !== undefined && !isTagColor(body.color)) {
    return NextResponse.json({ error: '色の指定が正しくありません' }, { status: 400 })
  }

  const existing = await prisma.tag.findMany({ where: { userId }, select: { name: true, color: true, order: true } })
  if (existing.length >= MAX_TAGS) {
    return NextResponse.json({ error: `タグは${MAX_TAGS}個まで作れます` }, { status: 400 })
  }
  if (existing.some((t) => t.name === checked.name)) {
    return NextResponse.json({ error: '同じ名前のタグがあります' }, { status: 409 })
  }

  const tag = await prisma.tag.create({
    data: {
      userId,
      name: checked.name,
      color: body.color ?? nextTagColor(existing),
      order: existing.reduce((max, t) => Math.max(max, t.order), -1) + 1,
    },
    select: TAG_SELECT,
  })
  return NextResponse.json(tag, { status: 201 })
}
