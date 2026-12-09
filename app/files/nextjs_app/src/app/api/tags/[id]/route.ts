import { NextRequest, NextResponse } from 'next/server'
import { getServerSession } from 'next-auth'
import { authOptions } from '@/lib/auth'
import { prisma } from '@/lib/prisma'
import { checkTagName, isTagColor } from '@/lib/tags'

// タグの名前・色を変える。body: { name?, color? }
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const userId = session.user.id
  const { id } = await params

  const body = await req.json().catch(() => null)
  if (!body) return NextResponse.json({ error: '不正なリクエストです' }, { status: 400 })

  const tag = await prisma.tag.findUnique({ where: { id } })
  if (!tag || tag.userId !== userId) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const data: { name?: string; color?: string } = {}
  if (body.name !== undefined) {
    const checked = checkTagName(body.name)
    if ('error' in checked) return NextResponse.json({ error: checked.error }, { status: 400 })
    if (checked.name !== tag.name) {
      const same = await prisma.tag.findUnique({ where: { userId_name: { userId, name: checked.name } } })
      if (same) return NextResponse.json({ error: '同じ名前のタグがあります' }, { status: 409 })
    }
    data.name = checked.name
  }
  if (body.color !== undefined) {
    if (!isTagColor(body.color)) return NextResponse.json({ error: '色の指定が正しくありません' }, { status: 400 })
    data.color = body.color
  }

  const updated = await prisma.tag.update({
    where: { id },
    data,
    select: { id: true, name: true, color: true, order: true },
  })
  return NextResponse.json(updated)
}

// タグを消す(付いていたタスクからも外れる。タスクは消えない)
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const session = await getServerSession(authOptions)
  if (!session) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  const { id } = await params

  const tag = await prisma.tag.findUnique({ where: { id } })
  if (!tag || tag.userId !== session.user.id) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  await prisma.tag.delete({ where: { id } })
  return NextResponse.json({ success: true })
}
