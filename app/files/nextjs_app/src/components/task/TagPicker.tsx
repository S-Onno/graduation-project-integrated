'use client'

import { useState } from 'react'
import { useTasksContext } from '@/components/task/TasksContext'
import { MAX_TAGS, MAX_TAGS_PER_TASK, TAG_COLORS, TAG_NAME_MAX } from '@/lib/tags'

/* ============================================================
 * タスクに付けるタグを選ぶ(追加・編集のフォームで使う)
 *
 * - タグを押すと付ける・もう一度押すと外す(1つのタスクに MAX_TAGS_PER_TASK 個まで)
 * - 「＋新しいタグ」で、その場で名前を入れて作れる(作ったタグは、そのまま付く)
 * ============================================================ */

export function TagPicker({ selected, onChange }: { selected: string[]; onChange: (ids: string[]) => void }) {
  const { tags, createTag } = useTasksContext()
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const full = selected.length >= MAX_TAGS_PER_TASK

  const toggle = (id: string) => {
    if (selected.includes(id)) onChange(selected.filter((t) => t !== id))
    else if (!full) onChange([...selected, id])
  }

  const create = async () => {
    if (saving || !name.trim()) return
    setSaving(true)
    const result = await createTag(name)
    setSaving(false)
    if (result.error || !result.tag) {
      setError(result.error ?? '作れませんでした')
      return
    }
    if (!full) onChange([...selected, result.tag.id])
    setName('')
    setError('')
    setAdding(false)
  }

  return (
    <div className="tag-picker">
      <div className="tag-picker-list" role="group" aria-label="タグ">
        {tags.map((tag) => {
          const on = selected.includes(tag.id)
          const color = TAG_COLORS[tag.color] ?? TAG_COLORS.gray
          return (
            <button
              key={tag.id}
              type="button"
              className={`tag-pick${on ? ' on' : ''}`}
              aria-pressed={on}
              disabled={!on && full}
              style={{ color: color.fg, borderColor: color.fg, background: on ? color.bg : 'transparent' }}
              onClick={() => toggle(tag.id)}
            >
              {on ? '✓ ' : ''}
              {tag.name}
            </button>
          )
        })}
        {!adding && tags.length < MAX_TAGS && (
          <button type="button" className="tag-pick tag-pick-add" onClick={() => setAdding(true)}>
            ＋新しいタグ
          </button>
        )}
      </div>

      {adding && (
        <div className="tag-picker-new">
          <input
            className="tl-input"
            value={name}
            maxLength={TAG_NAME_MAX}
            placeholder="タグの名前（例: アルバイト）"
            aria-label="新しいタグの名前"
            autoFocus
            onChange={(e) => {
              setName(e.target.value)
              setError('')
            }}
            onKeyDown={(e) => {
              // Enter でタスクのフォームを送らず、タグを作る
              if (e.key === 'Enter') {
                e.preventDefault()
                void create()
              }
              if (e.key === 'Escape') {
                e.stopPropagation()
                setAdding(false)
              }
            }}
          />
          <button type="button" className="tl-btn-primary" onClick={() => void create()} disabled={saving || !name.trim()}>
            作る
          </button>
          <button
            type="button"
            className="tl-btn-ghost"
            onClick={() => {
              setAdding(false)
              setName('')
              setError('')
            }}
          >
            やめる
          </button>
        </div>
      )}
      {error && <p className="tag-picker-error">{error}</p>}
      {full && <p className="tag-picker-note">タグは1つのタスクに{MAX_TAGS_PER_TASK}個までです</p>}
    </div>
  )
}
