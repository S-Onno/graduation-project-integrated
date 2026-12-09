'use client'

import { useState } from 'react'
import { usePomodoro } from '@/components/pomodoro/PomodoroContext'
import { PomodoroSettingsDialog } from '@/components/pomodoro/PomodoroSettingsDialog'
import { Icon } from '@/components/ui/Icon'
import { useTasksContext } from '@/components/task/TasksContext'
import {
  MIN_RECORD_MS,
  MODE_LABEL,
  POMODORO_MODES,
  TIMER_MAX,
  TIMER_MIN,
  TIMER_PRESETS,
  clockLabel,
  formatMinutes,
  formatState,
  todayStats,
  totalMs,
} from '@/lib/pomodoro'
import type { PomodoroFinished, PomodoroState } from '@/lib/pomodoro'
import type { Task } from '@/lib/tasks'

/* ============================================================
 * ポモドーロとタイマー(タスク画面のビューの1つ)
 *
 * - 上の切り替えで「ポモドーロ」と「タイマー」を選ぶ。
 *   タイマーは「ストップウォッチ(数え上げ)」と「時間を決める(数え下げ)」の2つ
 * - 動かせるのは1つだけ。動いている・一時停止中は切り替えられない(止めるかリセットすると切り替えられる)
 * - ポモドーロ: 集中 25 分 → 休憩 5 分。集中を 4 回終えるごとに長い休憩 15 分。
 *   時間と回数は、歯車のボタンで開くポップアップで変えられる(PomodoroSettingsDialog)
 * - 集中するタスクは、選んでも選ばなくてもよい。
 *   選んで集中を終えたら「このタスクを完了にする」を出す(完了はリストと同じく「元に戻す」つき)
 * - 時計は画面を移っても続く(状態は components/pomodoro/PomodoroContext.tsx)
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

// 色のクラス(ポモドーロはモードごと、タイマーは集中と同じ緑)
function toneOf(state: PomodoroState): string {
  return state.kind === 'pomodoro' ? state.mode : 'focus'
}

// 終わったときのお知らせの見出し
function finishedTitle(finished: PomodoroFinished): string {
  if (finished.kind === 'pomodoro') {
    return finished.mode === 'focus' ? '集中おつかれさまでした！' : '休憩おわり。次の集中を始めましょう'
  }
  if (finished.durationMs < MIN_RECORD_MS) return '1 分未満だったので、今日の記録には入れませんでした'
  const what = finished.kind === 'countdown' ? 'タイマーおわり！ ' : 'おつかれさまでした！ '
  return `${what}${formatMinutes(finished.durationMs)} 集中しました`
}

// 時間を決めるタイマーの時間を入力する欄(入力中は文字のまま持ち、決めたときに反映する)
function MinutesInput({ minutes, onChange }: { minutes: number; onChange: (m: number) => void }) {
  const [draft, setDraft] = useState<string | null>(null)
  const commit = () => {
    if (draft !== null && draft.trim() !== '') onChange(Number(draft))
    setDraft(null)
  }
  return (
    <label className="pomo-minutes-input">
      <input
        type="number"
        inputMode="numeric"
        min={TIMER_MIN}
        max={TIMER_MAX}
        value={draft ?? String(minutes)}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') e.currentTarget.blur()
        }}
        aria-label={`タイマーの時間（${TIMER_MIN}〜${TIMER_MAX} 分）`}
      />
      分
    </label>
  )
}

export default function PomodoroPage() {
  const pomo = usePomodoro()
  const { tasks, complete } = useTasksContext()
  const { state, clockMs, now } = pomo
  const [choosing, setChoosing] = useState(false) // 「タスクを選ぶ」を押したが、まだ選んでいない
  const [settingsOpen, setSettingsOpen] = useState(false) // ポモドーロの設定のポップアップ

  const locked = state.status !== 'idle' // 動いている・一時停止中は切り替えない
  const isTimer = state.kind !== 'pomodoro'
  const every = state.settings.longBreakEvery
  const options = selectableTasks(tasks)
  const chosen = state.taskId ? tasks.find((t) => t.id === state.taskId) : undefined
  const picking = choosing || state.taskId !== null
  const total = totalMs(state)
  // 輪: 数え下げは残りの割合、ストップウォッチは 1 周 60 分で回る
  const progress = state.kind === 'stopwatch' ? (clockMs % total) / total : 1 - clockMs / total
  const stats = todayStats(state, now)
  const finished = state.status === 'idle' ? state.finished : null
  const finishedTask = finished?.taskId ? tasks.find((t) => t.id === finished.taskId) : undefined
  // 「完了にする」は、集中を終えたとき(ポモドーロの休憩のあとは出さない)
  const offerComplete =
    !!finished && !(finished.kind === 'pomodoro' && finished.mode !== 'focus') && !!finishedTask && !finishedTask.is_done
  const atStart = state.status === 'idle' && (state.kind === 'stopwatch' ? clockMs === 0 : clockMs === total)

  return (
    <div className={`pomo pomo-${toneOf(state)}`}>
      {/* ポモドーロとタイマーの切り替え */}
      <div className="pomo-kinds" role="tablist" aria-label="時計の種類">
        <button
          role="tab"
          aria-selected={!isTimer}
          className={`pomo-kind-btn${!isTimer ? ' active' : ''}`}
          onClick={() => pomo.setKind('pomodoro')}
          disabled={locked && isTimer}
        >
          ポモドーロ
        </button>
        <button
          role="tab"
          aria-selected={isTimer}
          className={`pomo-kind-btn${isTimer ? ' active' : ''}`}
          onClick={() => pomo.setKind(state.timerKind)}
          disabled={locked && !isTimer}
        >
          タイマー
        </button>
      </div>
      {locked && <p className="pomo-note pomo-lock-note">動いている間は切り替えられません（リセットすると切り替えられます）</p>}

      {/* 終わったときのお知らせ */}
      {finished && (
        <div className="pomo-finished" role="status">
          <p className="pomo-finished-title">{finishedTitle(finished)}</p>
          {offerComplete && finishedTask ? (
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
              {finished.kind === 'pomodoro' && finished.mode === 'focus' && (
                <p className="pomo-finished-text">{MODE_LABEL[state.mode]}にしましょう。</p>
              )}
              <button className="tl-btn-ghost" onClick={pomo.dismissFinished}>
                閉じる
              </button>
            </div>
          )}
        </div>
      )}

      <div className={`pomo-card${isTimer ? '' : ' with-gear'}`}>
        {/* ポモドーロの設定(カードの右上に、控えめに置く) */}
        {!isTimer && (
          <button
            className="pomo-gear-btn"
            onClick={() => setSettingsOpen(true)}
            aria-label="ポモドーロの時間の設定"
            title="時間の設定"
          >
            <Icon name="gear" size={20} />
          </button>
        )}
        {isTimer ? (
          <>
            {/* ストップウォッチと、時間を決めるタイマーの切り替え */}
            <div className="pomo-modes pomo-modes-2" role="tablist" aria-label="タイマーの種類">
              {(['stopwatch', 'countdown'] as const).map((kind) => (
                <button
                  key={kind}
                  role="tab"
                  aria-selected={state.kind === kind}
                  className={`pomo-mode-btn${state.kind === kind ? ' active' : ''}`}
                  onClick={() => pomo.setKind(kind)}
                  disabled={locked && state.kind !== kind}
                >
                  {kind === 'stopwatch' ? 'ストップウォッチ' : '時間を決める'}
                  <span className="pomo-mode-min">{kind === 'stopwatch' ? '0 から数える' : `${state.timerMinutes}分`}</span>
                </button>
              ))}
            </div>

            {/* 時間を決める(止まっているときだけ変えられる) */}
            {state.kind === 'countdown' && !locked && (
              <div className="pomo-presets" aria-label="タイマーの時間">
                {TIMER_PRESETS.map((m) => (
                  <button
                    key={m}
                    className={`pomo-preset-btn${state.timerMinutes === m ? ' active' : ''}`}
                    onClick={() => pomo.setTimerMinutes(m)}
                  >
                    {m}分
                  </button>
                ))}
                <MinutesInput minutes={state.timerMinutes} onChange={pomo.setTimerMinutes} />
              </div>
            )}
          </>
        ) : (
          /* ポモドーロのモード */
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
                <span className="pomo-mode-min">{state.settings.minutes[mode]}分</span>
              </button>
            ))}
          </div>
        )}

        {/* 時間 */}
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
            <span className="pomo-ring-mode">{clockLabel(state)}</span>
            <span
              className="pomo-time"
              role="timer"
              aria-label={`${state.kind === 'stopwatch' ? '経過' : '残り'} ${formatState(state, now)}`}
            >
              {formatState(state, now)}
            </span>
            {state.status === 'paused' && <span className="pomo-paused">一時停止中</span>}
          </div>
        </div>

        {/* 操作 */}
        <div className="pomo-controls">
          <button className="tl-btn-ghost pomo-sub-btn" onClick={pomo.reset} disabled={atStart}>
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
          {state.kind === 'pomodoro' && (
            <button className="tl-btn-ghost pomo-sub-btn" onClick={pomo.skip}>
              スキップ
            </button>
          )}
          {state.kind === 'stopwatch' && (
            <button className="tl-btn-ghost pomo-sub-btn" onClick={pomo.finishStopwatch} disabled={state.status === 'idle'}>
              終了
            </button>
          )}
        </div>

        {/* ポモドーロ: 長い休憩までの集中の数 */}
        {state.kind === 'pomodoro' && (
          <div className="pomo-cycle" aria-label={`長い休憩まで あと ${every - state.cycle} 回`}>
            {Array.from({ length: every }, (_, i) => (
              <span key={i} className={`pomo-cycle-dot${i < state.cycle ? ' filled' : ''}`} />
            ))}
            <span className="pomo-cycle-text">長い休憩まで あと {every - state.cycle} 回</span>
          </div>
        )}
        {state.kind === 'stopwatch' && (
          <p className="pomo-note">「終了」を押すと、集中した時間を今日の記録に入れます（1 分以上のとき）。</p>
        )}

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

        {picking &&
          (options.length === 0 && !chosen ? (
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
          ))}
        {state.taskId && chosen?.is_done && <p className="pomo-note">このタスクは完了しています。</p>}
        {state.taskId && !chosen && tasks.length > 0 && <p className="pomo-note">このタスクは削除されたようです。</p>}
      </div>

      {settingsOpen && (
        <PomodoroSettingsDialog
          settings={state.settings}
          running={state.kind === 'pomodoro' && locked}
          onSave={pomo.setPomodoroSettings}
          onClose={() => setSettingsOpen(false)}
        />
      )}

      {/* 今日の記録(回数はポモドーロ、時間はタイマーも含む) */}
      <p className="pomo-today">
        今日のポモドーロ <span className="pomo-today-num">{stats.count}</span> 回 ・ 集中{' '}
        <span className="pomo-today-num">{formatMinutes(stats.minutes * 60000)}</span>
      </p>
    </div>
  )
}
