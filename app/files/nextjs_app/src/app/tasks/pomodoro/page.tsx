'use client'

import { useState } from 'react'
import { usePomodoro } from '@/components/pomodoro/PomodoroContext'
import { useTasksContext } from '@/components/task/TasksContext'
import {
  LONG_BREAK_EVERY,
  MODE_LABEL,
  POMODORO_MINUTES,
  POMODORO_MODES,
  durationMs,
  formatRemaining,
  todayStats,
} from '@/lib/pomodoro'
import type { Task } from '@/lib/tasks'

/* ============================================================
 * ポモドーロ(タスク画面のビューの1つ)
 *
 * - 集中 25 分 → 休憩 5 分。集中を 4 回終えるごとに長い休憩 15 分
 * - 集中するタスクは、選んでも選ばなくてもよい。
 *   選んで集中を終えたら「このタスクを完了にする」を出す(完了はリストと同じく「元に戻す」つき)
 * - タイマーは画面を移っても続く(状態は components/pomodoro/PomodoroContext.tsx)
 * ============================================================ */

const RING_R = 88
const RING_LENGTH = 2 * Math.PI * RING_R

// 選べるタスク: 未完了のもの。期限が近い順、期限なしはあと
function selectableTasks(tasks: Task[]): Task[] {
  return tasks
    .filter((t) => !t.is_done)
    .sort((a, b) => {
      if (a.due_date && b.due_date) return a.due_date.localeCompare(b.due_date)
      if (a.due_date) return -1
      if (b.due_date) return 1
      return b.created_at.localeCompare(a.created_at)
    })
}

export default function PomodoroPage() {
  const pomo = usePomodoro()
  const { tasks, complete } = useTasksContext()
  const { state, remainingMs } = pomo
  const [choosing, setChoosing] = useState(false) // 「タスクを選ぶ」を押したが、まだ選んでいない
  const [today] = useState(() => Date.now())

  const options = selectableTasks(tasks)
  const chosen = state.taskId ? tasks.find((t) => t.id === state.taskId) : undefined
  const picking = choosing || state.taskId !== null
  const progress = 1 - remainingMs / durationMs(state.mode)
  const stats = todayStats(state, today)
  const finished = state.status === 'idle' ? state.finished : null
  const finishedTask = finished?.taskId ? tasks.find((t) => t.id === finished.taskId) : undefined

  return (
    <div className={`pomo pomo-${state.mode}`}>
      {/* 終わったときのお知らせ */}
      {finished && (
        <div className="pomo-finished" role="status">
          {finished.mode === 'focus' ? (
            <>
              <p className="pomo-finished-title">集中おつかれさまでした！</p>
              {finishedTask && !finishedTask.is_done ? (
                <>
                  <p className="pomo-finished-text">「{finishedTask.title}」は終わりましたか？</p>
                  <div className="pomo-finished-actions">
                    <button
                      className="tl-btn-primary"
                      onClick={() => {
                        complete(finishedTask.id)
                        pomo.setTask(null)
                        setChoosing(false)
                        pomo.dismissFinished()
                      }}
                    >
                      このタスクを完了にする
                    </button>
                    <button className="tl-btn-ghost" onClick={pomo.dismissFinished}>
                      まだ続ける
                    </button>
                  </div>
                </>
              ) : (
                <div className="pomo-finished-actions">
                  <p className="pomo-finished-text">{MODE_LABEL[state.mode]}にしましょう。</p>
                  <button className="tl-btn-ghost" onClick={pomo.dismissFinished}>
                    閉じる
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="pomo-finished-actions">
              <p className="pomo-finished-title">休憩おわり。次の集中を始めましょう</p>
              <button className="tl-btn-ghost" onClick={pomo.dismissFinished}>
                閉じる
              </button>
            </div>
          )}
        </div>
      )}

      <div className="pomo-card">
        {/* モードの切り替え */}
        <div className="pomo-modes" role="tablist" aria-label="モード">
          {POMODORO_MODES.map((mode) => (
            <button
              key={mode}
              role="tab"
              aria-selected={state.mode === mode}
              className={`pomo-mode-btn${state.mode === mode ? ' active' : ''}`}
              onClick={() => pomo.setMode(mode)}
            >
              {MODE_LABEL[mode]}
              <span className="pomo-mode-min">{POMODORO_MINUTES[mode]}分</span>
            </button>
          ))}
        </div>

        {/* 残り時間 */}
        <div className="pomo-ring" aria-live="off">
          <svg viewBox="0 0 200 200" aria-hidden="true">
            <circle className="pomo-ring-track" cx="100" cy="100" r={RING_R} />
            <circle
              className="pomo-ring-bar"
              cx="100"
              cy="100"
              r={RING_R}
              strokeDasharray={RING_LENGTH}
              strokeDashoffset={RING_LENGTH * (1 - progress)}
            />
          </svg>
          <div className="pomo-ring-center">
            <span className="pomo-ring-mode">{MODE_LABEL[state.mode]}</span>
            <span className="pomo-time" role="timer" aria-label={`残り ${formatRemaining(remainingMs)}`}>
              {formatRemaining(remainingMs)}
            </span>
            {state.status === 'paused' && <span className="pomo-paused">一時停止中</span>}
          </div>
        </div>

        {/* 操作 */}
        <div className="pomo-controls">
          <button className="tl-btn-ghost pomo-sub-btn" onClick={pomo.reset} disabled={state.status === 'idle' && remainingMs === durationMs(state.mode)}>
            リセット
          </button>
          {state.status === 'running' ? (
            <button className="tl-btn-primary pomo-main-btn" onClick={pomo.pause}>
              一時停止
            </button>
          ) : (
            <button className="tl-btn-primary pomo-main-btn" onClick={pomo.start}>
              {state.status === 'paused' ? '再開' : '開始'}
            </button>
          )}
          <button className="tl-btn-ghost pomo-sub-btn" onClick={pomo.skip}>
            スキップ
          </button>
        </div>

        {/* 長い休憩までの集中の数 */}
        <div className="pomo-cycle" aria-label={`長い休憩まで あと ${LONG_BREAK_EVERY - state.cycle} 回`}>
          {Array.from({ length: LONG_BREAK_EVERY }, (_, i) => (
            <span key={i} className={`pomo-cycle-dot${i < state.cycle ? ' filled' : ''}`} />
          ))}
          <span className="pomo-cycle-text">長い休憩まで あと {LONG_BREAK_EVERY - state.cycle} 回</span>
        </div>

        {pomo.notificationDenied && (
          <p className="pomo-note">ブラウザの通知がオフになっています。終わったときは音でお知らせします。</p>
        )}
      </div>

      {/* 集中するタスク(選ばなくてもよい) */}
      <div className="pomo-card pomo-task">
        <p className="pomo-card-title">集中するタスク</p>
        <div className="pomo-task-choice" role="radiogroup" aria-label="集中するタスク">
          <button
            role="radio"
            aria-checked={!picking}
            className={`pomo-choice-btn${!picking ? ' active' : ''}`}
            onClick={() => {
              setChoosing(false)
              pomo.setTask(null)
            }}
          >
            タスクを選ばない
          </button>
          <button
            role="radio"
            aria-checked={picking}
            className={`pomo-choice-btn${picking ? ' active' : ''}`}
            onClick={() => setChoosing(true)}
          >
            タスクを選ぶ
          </button>
        </div>

        {picking && (
          options.length === 0 && !chosen ? (
            <p className="pomo-note">未完了のタスクがありません。</p>
          ) : (
            <select
              className="pomo-task-select"
              aria-label="タスク"
              value={state.taskId ?? ''}
              onChange={(e) => {
                const task = tasks.find((t) => t.id === e.target.value)
                pomo.setTask(task ? { id: task.id, title: task.title } : null)
              }}
            >
              <option value="">タスクを選んでください</option>
              {options.map((task) => (
                <option key={task.id} value={task.id}>
                  {task.title}
                </option>
              ))}
              {/* 選んだあとで完了・削除されたタスク(名前だけ残す) */}
              {state.taskId && !options.some((t) => t.id === state.taskId) && (
                <option value={state.taskId}>{state.taskTitle ?? '（選んだタスク）'}</option>
              )}
            </select>
          )
        )}
        {state.taskId && chosen?.is_done && <p className="pomo-note">このタスクは完了しています。</p>}
        {state.taskId && !chosen && tasks.length > 0 && (
          <p className="pomo-note">このタスクは削除されたようです。</p>
        )}
      </div>

      {/* 今日の記録 */}
      <p className="pomo-today">
        今日の集中 <span className="pomo-today-num">{stats.count}</span> 回（{stats.minutes} 分）
      </p>
    </div>
  )
}
