'use client'

import type { Task } from '@/lib/tasks'
import { Icon } from '@/components/ui/Icon'
import { TagChips } from '@/components/task/TagChip'
import { useTasksContext } from '@/components/task/TasksContext'

const PRIORITY_CLASS: Record<string, string> = {
  HIGH: ' priority-high',
  MEDIUM: ' priority-medium',
  LOW: ' priority-low',
  NONE: '',
}

interface Props {
  task: Task
  onComplete: (id: string) => void
  onDelete: (id: string) => void
  onEdit: (task: Task) => void
  onOpen?: (task: Task) => void // タイトルやメモを押したときに、詳細を開く
}

export function TaskCard({ task, onComplete, onDelete, onEdit, onOpen }: Props) {
  const { tagById } = useTasksContext()
  const isOverdue = !task.is_done && !!task.due_date && new Date(task.due_date) < new Date()

  const isAllDay = !!task.due_date &&
    new Date(task.due_date).getHours() === 23 &&
    new Date(task.due_date).getMinutes() === 59 &&
    new Date(task.due_date).getSeconds() === 59

  const dueDateText = task.due_date
    ? isAllDay
      ? new Date(task.due_date).toLocaleDateString('ja-JP', {
          year: 'numeric', month: '2-digit', day: '2-digit',
        }) + '（終日）'
      : new Date(task.due_date).toLocaleString('ja-JP', {
          year: 'numeric', month: '2-digit', day: '2-digit',
          hour: '2-digit', minute: '2-digit',
        })
    : null

  return (
    <div className={`tl-item${task.is_done ? ' done' : ''}${PRIORITY_CLASS[task.priority] ?? ''}`}>
      <button
        className={`tl-checkbox${task.is_done ? ' checked' : ''}`}
        onClick={() => !task.is_done && onComplete(task.id)}
        disabled={task.is_done}
        aria-label="完了"
      >
        {/* 完了したら足あとのスタンプ */}
        {task.is_done && <Icon name="zoo" size={13} />}
      </button>

      {/* タイトルとメモの部分を押すと、詳細を開く(キーボードは Enter・スペース) */}
      <div
        className={`tl-item-content${onOpen ? ' openable' : ''}`}
        role={onOpen ? 'button' : undefined}
        tabIndex={onOpen ? 0 : undefined}
        aria-label={onOpen ? `${task.title}の詳細を開く` : undefined}
        onClick={onOpen ? () => onOpen(task) : undefined}
        onKeyDown={
          onOpen
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onOpen(task)
                }
              }
            : undefined
        }
      >
        <p className="tl-item-title">{task.title}</p>
        {task.description && (
          <p className="tl-item-desc">{task.description}</p>
        )}
        {(dueDateText || task.tag_ids?.length > 0) && (
          <div className="tl-item-meta">
            {dueDateText && (
              <span className={`tl-due-pill${isOverdue ? ' overdue' : ''}${isAllDay ? ' allday' : ''}`}>
                {dueDateText}{isOverdue && '（期限切れ）'}
              </span>
            )}
            <TagChips tagIds={task.tag_ids ?? []} tagById={tagById} />
          </div>
        )}
      </div>

      {/* 編集・削除(スマホでは詳細の中から行うので、カードには出さない) */}
      <div className="tl-item-actions" style={{ display: 'flex', gap: '2px', flexShrink: 0 }}>
        <button className="tl-delete-btn" onClick={() => onEdit(task)} aria-label="編集">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
            <path d="M12 20h9M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
        {!task.is_done && (
          <button className="tl-delete-btn" onClick={() => onDelete(task.id)} aria-label="削除">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
              <path d="M4 7h16M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2m-8 0v13a1 1 0 0 0 1 1h6a1 1 0 0 0 1-1V7" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
      </div>
    </div>
  )
}
