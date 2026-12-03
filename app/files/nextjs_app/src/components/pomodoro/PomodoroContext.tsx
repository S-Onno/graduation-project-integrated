'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { useSession } from 'next-auth/react'
import {
  MODE_LABEL,
  clockLabel,
  clockMs,
  finishStopwatch as finishStopwatchState,
  formatMinutes,
  formatState,
  initialState,
  loadPomodoro,
  pause as pauseState,
  reset as resetState,
  savePomodoro,
  setKind as setKindState,
  setPomodoroSettings as setPomodoroSettingsState,
  setTimerMinutes as setTimerMinutesState,
  settle,
  skip as skipState,
  start as startState,
  subscribePomodoro,
  switchMode,
} from '@/lib/pomodoro'
import type { ClockKind, PomodoroMode, PomodoroSettings, PomodoroState } from '@/lib/pomodoro'

/* ============================================================
 * ポモドーロとタイマーの状態(アプリ全体で1つ。app/layout.tsx で囲む)
 *
 * - ポモドーロ・ストップウォッチ・時間を決めるタイマーのうち、動かせるのは1つだけ
 * - タスク画面・動物園の画面のどこからでも、同じ時計を見る・操作できる
 * - 時間になったら次のモードへ進め、音とブラウザの通知で知らせる
 *   (通知は、開始ボタンを押したときに許可を聞く)
 * - 動いている間は、タブのタイトルに残り時間(ストップウォッチは経過時間)を出す
 * - 時間の計算と保存は src/lib/pomodoro.ts
 * ============================================================ */

const TICK_MS = 250 // 残り時間の表示を更新する間隔
const NOTIFY_WITHIN_MS = 60 * 1000 // 終わってからこの時間内に気づいたときだけ、音と通知を出す

interface PomodoroContextValue {
  state: PomodoroState
  clockMs: number // 画面に出す時間(ストップウォッチは経過、ほかは残り)
  now: number
  start: () => void // 開始・再開
  pause: () => void
  reset: () => void
  skip: () => void // ポモドーロだけ
  finishStopwatch: () => void // ストップウォッチを終えて、記録に足す
  setKind: (kind: ClockKind) => void // 止まっているときだけ切り替わる
  setTimerMinutes: (minutes: number) => void
  setPomodoroSettings: (settings: PomodoroSettings) => void // 動いている間に変えたら、次の回から
  setMode: (mode: PomodoroMode) => void
  setTask: (task: { id: string; title: string } | null) => void
  dismissFinished: () => void
  notificationDenied: boolean // ブラウザの通知が拒否されている
}

const PomodoroContext = createContext<PomodoroContextValue | null>(null)

export function usePomodoro(): PomodoroContextValue {
  const value = useContext(PomodoroContext)
  if (!value) throw new Error('usePomodoro は PomodoroProvider の中で使ってください')
  return value
}

// 終わりの音(短い音を3回)。AudioContext は、ボタンを押したときに作っておく(ブラウザの決まり)
function playChime(ctx: AudioContext | null) {
  if (!ctx) return
  try {
    if (ctx.state === 'suspended') void ctx.resume()
    const t0 = ctx.currentTime
    ;[0, 0.28, 0.56].forEach((offset, i) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = i === 2 ? 1046 : 784
      gain.gain.setValueAtTime(0.0001, t0 + offset)
      gain.gain.exponentialRampToValueAtTime(0.25, t0 + offset + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + offset + 0.25)
      osc.connect(gain).connect(ctx.destination)
      osc.start(t0 + offset)
      osc.stop(t0 + offset + 0.26)
    })
  } catch {
    // 音が出せなくても、タイマーは続ける
  }
}

function showNotification(title: string, body: string) {
  try {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return
    new Notification(title, { body, tag: 'zootask-pomodoro' })
  } catch {
    // スマホのブラウザなど、ページから通知を出せないときは音だけ
  }
}

export function PomodoroProvider({ children }: { children: ReactNode }) {
  const { data: session } = useSession()
  const userId = session?.user?.id ?? null
  const stored = useSyncExternalStore(subscribePomodoro, loadPomodoro, () => null)
  const [now, setNow] = useState(() => Date.now())
  const [notificationDenied, setNotificationDenied] = useState(false)
  const audioRef = useRef<AudioContext | null>(null)
  const baseTitleRef = useRef<string | null>(null)

  // 別のユーザーの状態は使わない(ログインし直したときなど)
  const state = useMemo(
    () => (stored && stored.userId === userId ? stored : initialState(userId, now)),
    // now は最初の日付を決めるためだけに使う(毎回作り直さないよう、依存に入れない)
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stored, userId],
  )

  // いちばん新しい状態で書き換える(ほかのタブで変わっていても、それを元にする)
  const update = useCallback(
    (change: (current: PomodoroState, at: number) => PomodoroState) => {
      const at = Date.now()
      const latest = loadPomodoro()
      const current = latest && latest.userId === userId ? latest : initialState(userId, at)
      const next = change(settle(current, at), at)
      if (next !== current) savePomodoro(next)
      setNow(at)
    },
    [userId],
  )

  // 時間になったら終わりにして、知らせる
  const checkFinished = useCallback(() => {
    const at = Date.now()
    setNow(at)
    const latest = loadPomodoro()
    if (!latest || latest.userId !== userId) return
    const next = settle(latest, at)
    if (next === latest) return
    savePomodoro(next)
    const finished = next.finished
    if (!finished || at - finished.at > NOTIFY_WITHIN_MS) return
    playChime(audioRef.current)
    const task = finished.taskTitle ? `「${finished.taskTitle}」 ` : ''
    if (finished.kind === 'countdown') {
      showNotification('タイマーおわり', `${task}${formatMinutes(finished.durationMs)} 集中しました`)
    } else if (finished.mode === 'focus') {
      showNotification('集中おつかれさまでした', `${task}${MODE_LABEL[next.mode]}にしましょう`)
    } else {
      showNotification('休憩おわり', '次の集中を始めましょう')
    }
  }, [userId])

  // 動いている間だけ、残り時間を更新する
  useEffect(() => {
    if (state.status !== 'running') return
    const timer = setInterval(checkFinished, TICK_MS)
    return () => clearInterval(timer)
  }, [state.status, checkFinished])

  // 裏にしていたタブに戻ったとき、すぐに確かめる
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') checkFinished()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [checkFinished])

  const shownMs = clockMs(state, now)
  const shownText = formatState(state, now)

  // タブのタイトルに時間を出す(止めたら元に戻す)
  useEffect(() => {
    if (baseTitleRef.current === null) baseTitleRef.current = document.title
    const base = baseTitleRef.current
    if (state.status === 'idle') {
      document.title = base
      return
    }
    const mark = state.status === 'paused' ? '⏸' : '▶'
    document.title = `${mark} ${shownText} ${clockLabel(state)} | ${base}`
  }, [state, shownText])

  const value: PomodoroContextValue = {
    state,
    clockMs: shownMs,
    now,
    start: () => {
      // 音を出せるように、ボタンを押したときに準備する
      try {
        if (!audioRef.current && typeof AudioContext !== 'undefined') audioRef.current = new AudioContext()
        if (audioRef.current?.state === 'suspended') void audioRef.current.resume()
      } catch {
        audioRef.current = null
      }
      // 通知の許可を聞く(まだ聞いていないときだけ)
      try {
        if (typeof Notification !== 'undefined') {
          if (Notification.permission === 'default') {
            void Notification.requestPermission().then((p) => setNotificationDenied(p === 'denied'))
          } else {
            setNotificationDenied(Notification.permission === 'denied')
          }
        }
      } catch {
        // 通知が使えないブラウザでは、音だけで知らせる
      }
      update((s, at) => startState(s, at))
    },
    pause: () => update((s, at) => pauseState(s, at)),
    reset: () => update((s) => resetState(s)),
    skip: () => update((s) => skipState(s)),
    finishStopwatch: () => update((s, at) => finishStopwatchState(s, at)),
    setKind: (kind) => update((s) => setKindState(s, kind)),
    setTimerMinutes: (minutes) => update((s) => setTimerMinutesState(s, minutes)),
    setPomodoroSettings: (settings) => update((s) => setPomodoroSettingsState(s, settings)),
    setMode: (mode) => update((s) => switchMode(s, mode)),
    setTask: (task) => update((s) => ({ ...s, taskId: task?.id ?? null, taskTitle: task?.title ?? null })),
    dismissFinished: () => update((s) => (s.finished ? { ...s, finished: null } : s)),
    notificationDenied,
  }

  return <PomodoroContext.Provider value={value}>{children}</PomodoroContext.Provider>
}
