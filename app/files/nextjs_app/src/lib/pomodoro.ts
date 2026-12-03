/* ============================================================
 * ポモドーロ(時間の設定と計算)
 *
 * - 集中 25 分 → 休憩 5 分 をくり返し、集中を 4 回終えるごとに長い休憩 15 分
 * - 残り時間は「終わる時刻(endAt)」から毎回計算する。
 *   画面を移る・タブを裏にする・ページを読み直しても、ずれずに続く
 * - 状態はブラウザ(localStorage)に保存する(DB は使わない)。
 *   保存できない環境(プライベートブラウズなど)では、そのタブの中だけで動く
 * - どの関数も、状態を書き換えずに新しい状態を返す
 * ============================================================ */

export type PomodoroMode = 'focus' | 'short' | 'long'
export type PomodoroStatus = 'idle' | 'running' | 'paused'

// 時間(分)。変えるときはここだけ直す
export const POMODORO_MINUTES: Record<PomodoroMode, number> = { focus: 25, short: 5, long: 15 }
export const LONG_BREAK_EVERY = 4 // 集中を何回終えたら長い休憩にするか

export const MODE_LABEL: Record<PomodoroMode, string> = { focus: '集中', short: '休憩', long: '長い休憩' }
export const POMODORO_MODES: PomodoroMode[] = ['focus', 'short', 'long']

// 終わったときに知らせる内容(ポモドーロの画面で、閉じるまで出す)
export interface PomodoroFinished {
  mode: PomodoroMode // 終わったのは集中か休憩か
  taskId: string | null
  taskTitle: string | null
  at: number // 終わった時刻
}

export interface PomodoroState {
  version: 1
  userId: string | null // 別のユーザーでログインしたら、状態を引き継がない
  mode: PomodoroMode
  status: PomodoroStatus
  endAt: number | null // 動いているときの、終わる時刻
  remainingMs: number // 止まっている・一時停止中の残り時間
  cycle: number // いまの区切りで終えた集中の数(0〜LONG_BREAK_EVERY-1)
  taskId: string | null // 集中するタスク(選ばないときは null)
  taskTitle: string | null // タスクの名前(タスクを読み込まない動物園の画面でも出せるように)
  today: { date: string; count: number; focusMs: number } // 今日終えた集中の回数と時間
  finished: PomodoroFinished | null
}

export function durationMs(mode: PomodoroMode): number {
  return POMODORO_MINUTES[mode] * 60 * 1000
}

// その日の日付(端末の時刻で 'yyyy-MM-dd')
export function dayKey(time: number): string {
  const d = new Date(time)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function initialState(userId: string | null, now: number): PomodoroState {
  return {
    version: 1,
    userId,
    mode: 'focus',
    status: 'idle',
    endAt: null,
    remainingMs: durationMs('focus'),
    cycle: 0,
    taskId: null,
    taskTitle: null,
    today: { date: dayKey(now), count: 0, focusMs: 0 },
    finished: null,
  }
}

// 日付が変わっていたら、今日の回数を 0 に戻す
function withToday(state: PomodoroState, now: number): PomodoroState {
  const date = dayKey(now)
  if (state.today.date === date) return state
  return { ...state, today: { date, count: 0, focusMs: 0 } }
}

// いまの残り時間(ms)
export function remainingAt(state: PomodoroState, now: number): number {
  if (state.status === 'running' && state.endAt !== null) return Math.max(0, state.endAt - now)
  return state.remainingMs
}

// 開始・再開
export function start(state: PomodoroState, now: number): PomodoroState {
  if (state.status === 'running') return state
  return { ...state, status: 'running', endAt: now + state.remainingMs, finished: null }
}

// 一時停止
export function pause(state: PomodoroState, now: number): PomodoroState {
  if (state.status !== 'running') return state
  return { ...state, status: 'paused', remainingMs: remainingAt(state, now), endAt: null }
}

// リセット(いまのモードの最初に戻す)
export function reset(state: PomodoroState): PomodoroState {
  return { ...state, status: 'idle', endAt: null, remainingMs: durationMs(state.mode), finished: null }
}

// モードを切り替える(止めて、そのモードの最初から)
export function switchMode(state: PomodoroState, mode: PomodoroMode): PomodoroState {
  return { ...state, mode, status: 'idle', endAt: null, remainingMs: durationMs(mode), finished: null }
}

// 集中のあとの休憩(LONG_BREAK_EVERY 回ごとに長い休憩)
function breakAfter(cycle: number): PomodoroMode {
  return cycle >= LONG_BREAK_EVERY ? 'long' : 'short'
}

// スキップ: 終わるのを待たずに次へ進む。集中をスキップしても回数には数えない
export function skip(state: PomodoroState): PomodoroState {
  const next: PomodoroMode = state.mode === 'focus' ? breakAfter(state.cycle + 1) : 'focus'
  return switchMode(state, next)
}

// 時間になっていたら、終わりにして次のモードへ進める(次のモードは自動では始めない)。
// 何度呼んでも同じ結果になる(終わっていなければ、そのまま返す)
export function settle(state: PomodoroState, now: number): PomodoroState {
  if (state.status !== 'running' || state.endAt === null || now < state.endAt) return state
  const finishedAt = state.endAt
  const done = withToday(state, finishedAt)
  const finished: PomodoroFinished = { mode: state.mode, taskId: state.taskId, taskTitle: state.taskTitle, at: finishedAt }

  if (state.mode === 'focus') {
    const cycle = state.cycle + 1
    const next = breakAfter(cycle)
    return {
      ...done,
      mode: next,
      status: 'idle',
      endAt: null,
      remainingMs: durationMs(next),
      cycle: cycle >= LONG_BREAK_EVERY ? 0 : cycle,
      today: { ...done.today, count: done.today.count + 1, focusMs: done.today.focusMs + durationMs('focus') },
      finished,
    }
  }
  return { ...done, mode: 'focus', status: 'idle', endAt: null, remainingMs: durationMs('focus'), finished }
}

// 今日の回数(日付が変わっていたら 0)
export function todayStats(state: PomodoroState, now: number): { count: number; minutes: number } {
  const today = withToday(state, now).today
  return { count: today.count, minutes: Math.round(today.focusMs / 60000) }
}

// 残り時間を「mm:ss」にする(端数は切り上げ。0:00 になったら終わり)
export function formatRemaining(ms: number): string {
  const total = Math.ceil(ms / 1000)
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

// ----- 保存 -----

const STORAGE_KEY = 'zootask:pomodoro'
let memory: string | null = null // localStorage が使えないときの代わり
let cached: { raw: string | null; state: PomodoroState | null } = { raw: null, state: null }
const listeners = new Set<() => void>()

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(STORAGE_KEY)
  } catch {
    return memory
  }
}

function isState(value: unknown): value is PomodoroState {
  const v = value as PomodoroState | null
  return (
    !!v &&
    v.version === 1 &&
    POMODORO_MODES.includes(v.mode) &&
    ['idle', 'running', 'paused'].includes(v.status) &&
    typeof v.remainingMs === 'number' &&
    typeof v.cycle === 'number' &&
    !!v.today &&
    typeof v.today.count === 'number'
  )
}

// 保存してある状態(同じ内容なら同じオブジェクトを返す。useSyncExternalStore で使うため)
export function loadPomodoro(): PomodoroState | null {
  const raw = readRaw()
  if (raw === cached.raw) return cached.state
  let state: PomodoroState | null = null
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : null
    state = isState(parsed) ? parsed : null
  } catch {
    state = null // 壊れていたら、最初からにする
  }
  cached = { raw, state }
  return state
}

export function savePomodoro(state: PomodoroState): void {
  const raw = JSON.stringify(state)
  memory = raw
  try {
    window.localStorage.setItem(STORAGE_KEY, raw)
  } catch {
    // 保存できなくても、memory でこのタブの中は動く
  }
  listeners.forEach((listener) => listener())
}

// 状態が変わったら知らせる(ほかのタブで変わったときも)
export function subscribePomodoro(listener: () => void): () => void {
  listeners.add(listener)
  const onStorage = (e: StorageEvent) => {
    if (e.key === STORAGE_KEY || e.key === null) listener()
  }
  window.addEventListener('storage', onStorage)
  return () => {
    listeners.delete(listener)
    window.removeEventListener('storage', onStorage)
  }
}
