'use client'

import { useCallback, useEffect, useState } from 'react'
import type { Tag, TagColor } from '@/lib/tags'

// タグの取得と、作成・変更・削除の API 呼び出しをまとめる。
// enabled が true になったら(ログインしたら)読み込む(初めてのときは、サーバーがテンプレートを作る)。
// 失敗したときは、エラーの文を返す(成功したときは null)
export function useTags(enabled: boolean) {
  const [tags, setTags] = useState<Tag[]>([])

  useEffect(() => {
    if (!enabled) return
    let cancelled = false
    fetch('/api/tags')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: Tag[] | null) => {
        if (!cancelled && data) setTags(data)
      })
    return () => {
      cancelled = true
    }
  }, [enabled])

  const errorOf = async (res: Response) => {
    const data = await res.json().catch(() => null)
    return (data?.error as string | undefined) ?? '保存できませんでした'
  }

  // 作る。成功したら、作ったタグを返す
  const createTag = useCallback(async (name: string, color?: TagColor): Promise<{ tag?: Tag; error?: string }> => {
    const res = await fetch('/api/tags', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, color }),
    })
    if (!res.ok) return { error: await errorOf(res) }
    const tag: Tag = await res.json()
    setTags((prev) => [...prev, tag])
    return { tag }
  }, [])

  const updateTag = useCallback(async (id: string, patch: { name?: string; color?: TagColor }) => {
    const res = await fetch(`/api/tags/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    })
    if (!res.ok) return await errorOf(res)
    const tag: Tag = await res.json()
    setTags((prev) => prev.map((t) => (t.id === id ? tag : t)))
    return null
  }, [])

  const deleteTag = useCallback(async (id: string) => {
    const res = await fetch(`/api/tags/${id}`, { method: 'DELETE' })
    if (!res.ok) return await errorOf(res)
    setTags((prev) => prev.filter((t) => t.id !== id))
    return null
  }, [])

  return { tags, createTag, updateTag, deleteTag }
}
