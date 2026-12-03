'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Icon } from '@/components/ui/Icon'
import { usePomodoro } from '@/components/pomodoro/PomodoroContext'
import { MODE_LABEL, formatRemaining } from '@/lib/pomodoro'

/* ============================================================
 * 小さな残り時間の表示(押すとポモドーロの画面へ)
 *
 * タイマーが動いている・一時停止中・終わったばかりのときだけ出す。
 * ポモドーロの画面そのものでは出さない。
 *   variant="bar": タスク画面の上部バーの右
 *   variant="zoo": 動物園の画面の右上(ドット風)
 * ============================================================ */

export const POMODORO_HREF = '/tasks/pomodoro'

export function PomodoroMini({ variant }: { variant: 'bar' | 'zoo' }) {
  const { state, remainingMs } = usePomodoro()
  const pathname = usePathname()
  if (pathname === POMODORO_HREF) return null

  const finished = state.status === 'idle' && state.finished
  if (state.status === 'idle' && !finished) return null

  const text = finished
    ? state.finished?.mode === 'focus'
      ? '集中おわり！'
      : '休憩おわり'
    : `${state.status === 'paused' ? '一時停止 ' : ''}${formatRemaining(remainingMs)}`

  return (
    <Link
      href={POMODORO_HREF}
      className={`pomo-mini pomo-mini-${variant} pomo-mini-${finished ? 'done' : state.mode}${state.status === 'paused' ? ' paused' : ''}`}
      aria-label={`ポモドーロ ${MODE_LABEL[state.mode]} ${text}`}
    >
      <Icon name="timer" size={16} />
      <span className="pomo-mini-mode">{finished ? '' : MODE_LABEL[state.mode]}</span>
      <span className="pomo-mini-time">{text}</span>
    </Link>
  )
}
