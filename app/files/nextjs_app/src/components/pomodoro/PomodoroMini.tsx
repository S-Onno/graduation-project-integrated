'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from '@/components/ui/Icon'
import { usePomodoro } from '@/components/pomodoro/PomodoroContext'
import { KIND_LABEL, clockLabel, formatState } from '@/lib/pomodoro'

/* ============================================================
 * 小さな時間の表示(押すとポモドーロの画面へ)
 *
 * 時計が動いている・一時停止中・終わったばかりのときだけ出す
 * (ストップウォッチは自分で終えるので、終わったあとは出さない)。
 * ポモドーロの画面そのものでは出さない。
 *   variant="bar": タスク画面の上部バーの右
 *   variant="zoo": 動物園の画面の右上(ドット風)
 * ============================================================ */

export const POMODORO_HREF = '/tasks/pomodoro'

export function PomodoroMini({ variant }: { variant: 'bar' | 'zoo' }) {
  const { state, now } = usePomodoro()
  const pathname = usePathname()
  if (pathname === POMODORO_HREF) return null

  const finished = state.status === 'idle' && state.finished && state.finished.kind !== 'stopwatch' ? state.finished : null
  if (state.status === 'idle' && !finished) return null

  const text = finished
    ? finished.kind === 'countdown'
      ? 'タイマーおわり！'
      : finished.mode === 'focus'
        ? '集中おわり！'
        : '休憩おわり'
    : `${state.status === 'paused' ? '一時停止 ' : ''}${formatState(state, now)}`
  const label = finished ? '' : clockLabel(state)
  // 色: ポモドーロはモードごと、タイマーは集中と同じ
  const tone = finished ? 'done' : state.kind === 'pomodoro' ? state.mode : 'focus'

  return (
    <Link
      href={POMODORO_HREF}
      className={`pomo-mini pomo-mini-${variant} pomo-mini-${tone}${state.status === 'paused' ? ' paused' : ''}`}
      aria-label={`${KIND_LABEL[state.kind]} ${label} ${text}`}
    >
      <Icon name="timer" size={16} />
      <span className="pomo-mini-mode">{label}</span>
      <span className="pomo-mini-time">{text}</span>
    </Link>
  )
}
