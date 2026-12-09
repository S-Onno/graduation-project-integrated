'use client'

import { TAG_COLORS } from '@/lib/tags'
import type { Tag } from '@/lib/tags'

// タグの小さな札(タスクのカード・詳細・サイドバーで使う)
export function TagChip({ tag, size = 'sm' }: { tag: Tag; size?: 'sm' | 'md' }) {
  const color = TAG_COLORS[tag.color] ?? TAG_COLORS.gray
  return (
    <span className={`tag-chip tag-chip-${size}`} style={{ color: color.fg, background: color.bg, borderColor: color.fg }}>
      {tag.name}
    </span>
  )
}

// タスクに付いているタグを並べる(見つからない id は飛ばす)
export function TagChips({ tagIds, tagById, size }: { tagIds: string[]; tagById: Map<string, Tag>; size?: 'sm' | 'md' }) {
  const list = tagIds.map((id) => tagById.get(id)).filter((t): t is Tag => !!t)
  if (list.length === 0) return null
  return (
    <span className="tag-chips">
      {list.map((tag) => (
        <TagChip key={tag.id} tag={tag} size={size} />
      ))}
    </span>
  )
}
