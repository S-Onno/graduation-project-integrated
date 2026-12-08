'use client'

import { useEffect, useState } from 'react'
import { useTasksContext } from '@/components/task/TasksContext'
import { MAX_TAGS, TAG_COLORS, TAG_COLOR_NAMES, TAG_NAME_MAX } from '@/lib/tags'
import type { Tag } from '@/lib/tags'

/* ============================================================
 * タグの編集(サイドバーの「タグを編集」で開くポップアップ)
 *
 * - 名前: 書き換えて Enter か、ほかを押すと保存
 * - 色: 8色から選ぶと、すぐ保存
 * - 削除: 「削除」→「消す」で確定。付いていたタスクからは外れる(タスクは消えない)
 * - 追加: いちばん下で名前を入れて「追加」(色は、まだ使っていない色)
 * - 閉じる: 閉じるボタン・外を押す・Esc
 * ============================================================ */

function TagRow({ tag }: { tag: Tag }) {
  const { updateTag, deleteTag, tasks } = useTasksContext()
  const [name, setName] = useState(tag.name)
  const [error, setError] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const color = TAG_COLORS[tag.color] ?? TAG_COLORS.gray
  const used = tasks.filter((t) => t.tag_ids?.includes(tag.id)).length

  const saveName = async () => {
    if (name.trim() === tag.name) {
      setName(tag.name)
      return
    }
    const err = await updateTag(tag.id, { name })
    if (err) {
      setError(err)
      setName(tag.name)
    } else {
      setError('')
    }
  }

  return (
    <li className="tag-row">
      <div className="tag-row-main">
        <button
          type="button"
          className="tag-color-btn"
          style={{ background: color.fg }}
          aria-label={`色を変える（いまは${color.label}）`}
          aria-expanded={paletteOpen}
          onClick={() => setPaletteOpen((open) => !open)}
        />
        <input
          className="tl-input tag-row-name"
          value={name}
          maxLength={TAG_NAME_MAX}
          aria-label={`タグ「${tag.name}」の名前`}
          onChange={(e) => {
            setName(e.target.value)
            setError('')
          }}
          onBlur={() => void saveName()}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'Escape') {
              e.stopPropagation()
              setName(tag.name)
              e.currentTarget.blur()
            }
          }}
        />
        <span className="tag-row-count">{used}件</span>
        {confirming ? (
          <span className="tag-row-confirm">
            <button
              type="button"
              className="tl-btn-ghost tag-row-delete-yes"
              onClick={async () => {
                const err = await deleteTag(tag.id)
                if (err) setError(err)
              }}
            >
              消す
            </button>
            <button type="button" className="tl-btn-ghost" onClick={() => setConfirming(false)}>
              やめる
            </button>
          </span>
        ) : (
          <button type="button" className="tl-btn-ghost tag-row-delete" onClick={() => setConfirming(true)}>
            削除
          </button>
        )}
      </div>
      {confirming && used > 0 && (
        <p className="tag-row-note">付いている {used} 件のタスクから外れます（タスクは消えません）</p>
      )}
      {paletteOpen && (
        <div className="tag-palette" role="radiogroup" aria-label="タグの色">
          {TAG_COLOR_NAMES.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={tag.color === c}
              aria-label={TAG_COLORS[c].label}
              className={`tag-palette-btn${tag.color === c ? ' on' : ''}`}
              style={{ background: TAG_COLORS[c].fg }}
              onClick={async () => {
                setPaletteOpen(false)
                const err = await updateTag(tag.id, { color: c })
                if (err) setError(err)
              }}
            />
          ))}
        </div>
      )}
      {error && <p className="tag-picker-error">{error}</p>}
    </li>
  )
}

export function TagManagerDialog({ onClose }: { onClose: () => void }) {
  const { tags, createTag } = useTasksContext()
  const [newName, setNewName] = useState('')
  const [error, setError] = useState('')

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const add = async () => {
    if (!newName.trim()) return
    const result = await createTag(newName)
    if (result.error) {
      setError(result.error)
      return
    }
    setNewName('')
    setError('')
  }

  return (
    <div className="tl-modal-overlay" onClick={onClose}>
      <div
        className="tl-modal tag-manager"
        role="dialog"
        aria-modal="true"
        aria-labelledby="tag-manager-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="tag-manager-title">タグの編集</h3>

        {tags.length === 0 ? (
          <p className="tl-empty">タグはまだありません。下から追加できます。</p>
        ) : (
          <ul className="tag-rows">
            {tags.map((tag) => (
              <TagRow key={tag.id} tag={tag} />
            ))}
          </ul>
        )}

        {tags.length < MAX_TAGS ? (
          <form
            className="tag-add-row"
            onSubmit={(e) => {
              e.preventDefault()
              void add()
            }}
          >
            <input
              className="tl-input"
              value={newName}
              maxLength={TAG_NAME_MAX}
              placeholder="新しいタグの名前"
              aria-label="新しいタグの名前"
              onChange={(e) => {
                setNewName(e.target.value)
                setError('')
              }}
            />
            <button type="submit" className="tl-btn-primary" disabled={!newName.trim()}>
              追加
            </button>
          </form>
        ) : (
          <p className="tag-picker-note">タグは{MAX_TAGS}個まで作れます</p>
        )}
        {error && <p className="tag-picker-error">{error}</p>}

        <div className="tl-modal-actions">
          <button type="button" className="tl-btn-primary" onClick={onClose}>
            閉じる
          </button>
        </div>
      </div>
    </div>
  )
}
