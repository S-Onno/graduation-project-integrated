/* ============================================================
 * タグのサーバー側の処理(API から使う)
 * ============================================================ */

import { prisma } from './prisma'
import { MAX_TAGS_PER_TASK, TEMPLATE_TAGS } from './tags'

// テンプレートのタグ(勉強・生活・趣味)を、まだ作っていなければ作る。
// 一度作ったら(全部消しても)作り直さない
export async function ensureTemplateTags(userId: string): Promise<void> {
  const user = await prisma.user.findUnique({ where: { id: userId }, select: { tags_seeded: true } })
  if (!user || user.tags_seeded) return
  await prisma.$transaction(async (tx) => {
    // 同時に開いたときに2回作らないよう、作ったことを先に記録する(記録できたときだけ作る)
    const marked = await tx.user.updateMany({ where: { id: userId, tags_seeded: false }, data: { tags_seeded: true } })
    if (marked.count === 0) return
    await tx.tag.createMany({
      data: TEMPLATE_TAGS.map((t, i) => ({ userId, name: t.name, color: t.color, order: i })),
      skipDuplicates: true,
    })
  })
}

// タスクに付けるタグの id を確かめる。自分のタグだけ、重なりなし、上限まで。
// 使えないときは、理由を返す
export async function checkTagIds(
  userId: string,
  value: unknown,
): Promise<{ tagIds: string[] } | { error: string }> {
  if (!Array.isArray(value) || !value.every((v) => typeof v === 'string')) {
    return { error: 'タグの指定が正しくありません' }
  }
  const tagIds = [...new Set(value as string[])]
  if (tagIds.length > MAX_TAGS_PER_TASK) {
    return { error: `タグは1つのタスクに${MAX_TAGS_PER_TASK}個までです` }
  }
  if (tagIds.length === 0) return { tagIds }
  const owned = await prisma.tag.count({ where: { userId, id: { in: tagIds } } })
  if (owned !== tagIds.length) return { error: 'タグが見つかりません' }
  return { tagIds }
}

// タスクを画面に返す形にする(付いているタグを tag_ids にまとめる)
export function withTagIds<T extends { tags?: { tagId: string }[] }>(task: T): Omit<T, 'tags'> & { tag_ids: string[] } {
  const { tags, ...rest } = task
  return { ...rest, tag_ids: (tags ?? []).map((t) => t.tagId) }
}

// タスクと一緒に読むタグ(prisma の include / select に使う)
export const TASK_TAGS_INCLUDE = { tags: { select: { tagId: true } } } as const
