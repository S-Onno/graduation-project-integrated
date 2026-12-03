/* ============================================================
 * ポモドーロとタイマー(時間の設定と計算)
 *
 * 時計は3種類。同時に動かせるのは1つだけ(状態を1つにまとめて持つ)
 *   - ポモドーロ: 集中 25 分 → 休憩 5 分 をくり返し、集中を 4 回終えるごとに長い休憩 15 分
 *     (時間と回数は、画面の歯車から変えられる。動いている間に変えたら、次の回から)
 *   - ストップウォッチ: 0 から数え上げる。「終了」を押すまで続く
 *   - 時間を決めるタイマー: 決めた時間(1〜180 分)から数え下げる
 * - 残り時間・経過時間は「終わる時刻」「始めた時刻」から毎回計算する。
 *   画面を移る・タブを裏にする・ページを読み直しても、ずれずに続く
 * - 今日の記録: 回数はポモドーロの集中だけ。時間はタイマーで集中した分も足す(1 分未満は足さない)
 * - 状態はブラウザ(localStorage)に保存する(DB は使わない)。
 *   保存できない環境(プライベートブラウズなど)では、そのタブの中だけで動く
 * - どの関数も、状態を書き換えずに新しい状態を返す
 * ============================================================ */

export type ClockKind = 'pomodoro' | 'stopwatch' | 'countdown'
export type PomodoroMode = 'focus' | 'short' | 'long'
export type PomodoroStatus = 'idle' | 'running' | 'paused'

// ポモドーロの時間(分)と、長い休憩までの集中の回数の初期値(歯車の設定で変えられる)
export const POMODORO_MINUTES: Record<PomodoroMode, number> = { focus: 25, short: 5, long: 15 }
export const LONG_BREAK_EVERY = 4
// 設定できる範囲
export const POMODORO_LIMITS: Record<PomodoroMode, { min: number; max: number }> = {
  focus: { min: 1, max: 120 },
  short: { min: 1, max: 60 },
  long: { min: 1, max: 60 },
}
export const LONG_BREAK_EVERY_MIN = 2
export const LONG_BREAK_EVERY_MAX = 8

export interface PomodoroSettings {
  minutes: Record<PomodoroMode, number>
  longBreakEvery: number // 集中を何回終えたら長い休憩にするか
}
export const DEFAULT_POMODORO_SETTINGS: PomodoroSettings = { minutes: POMODORO_MINUTES, longBreakEvery: LONG_BREAK_EVERY }
export const TIMER_PRESETS = [5, 10, 15, 30, 45, 60] // 時間を決めるタイマーの候補(分)
export const TIMER_MIN = 1
export const TIMER_MAX = 180
export const MIN_RECORD_MS = 60 * 1000 // これより短いタイマーは、今日の記録に足さない

export const MODE_LABEL: Record<PomodoroMode, string> = { focus: '集中', short: '休憩', long: '長い休憩' }
export const POMODORO_MODES: PomodoroMode[] = ['focus', 'short', 'long']
export const KIND_LABEL: Record<ClockKind, string> = {
  pomodoro: 'ポモドーロ',
  stopwatch: 'ストップウォッチ',
  countdown: 'タイマー',
}

// 終わったときに知らせる内容(ポモドーロの画面で、閉じるまで出す)
export interface PomodoroFinished {
  kind: ClockKind
  mode: PomodoroMode // ポモドーロのとき、終わったのは集中か休憩か
  taskId: string | null
  taskTitle: string | null
  at: number // 終わった時刻
  durationMs: number // 集中した時間
}

export interface PomodoroState {
  version: 1
  userId: string | null // 別のユーザーでログインしたら、状態を引き継がない
  kind: ClockKind
  mode: PomodoroMode
  status: PomodoroStatus
  endAt: number | null // 数え下げで動いているときの、終わる時刻
  remainingMs: number // 数え下げで止まっている・一時停止中の残り時間
  sessionMs: number // いまの回の長さ(数え下げ)。途中で設定を変えても、この回はこの長さで記録する
  startAt: number | null // ストップウォッチが動いているときの、0 に当たる時刻
  elapsedMs: number // ストップウォッチが止まっている・一時停止中の経過時間
  timerMinutes: number // 時間を決めるタイマーの時間(分)
  timerKind: 'stopwatch' | 'countdown' // 「タイマー」を開いたときに出す種類(前に選んだもの)
  settings: PomodoroSettings // ポモドーロの時間と、長い休憩までの回数
  cycle: number // いまの区切りで終えた集中の数(0〜settings.longBreakEvery-1)
  taskId: string | null // 集中するタスク(選ばないときは null)
  taskTitle: string | null // タスクの名前(タスクを読み込まない動物園の画面でも出せるように)
  today: { date: string; count: number; focusMs: number } // 今日終えたポモドーロの回数と、集中した時間
  finished: PomodoroFinished | null
}

// ポモドーロのモードの長さ(設定した時間)
export function durationMs(state: PomodoroState, mode: PomodoroMode): number {
  return state.settings.minutes[mode] * 60 * 1000
}

// いまの回の全体の時間(ストップウォッチは 1 周 60 分として使う)
export function totalMs(state: PomodoroState): number {
  if (state.kind === 'stopwatch') return 60 * 60 * 1000
  return state.sessionMs
}

// 設定どおりの、いまの回の長さ(止まっているときに使う)
function plannedMs(state: PomodoroState): number {
  return state.kind === 'countdown' ? state.timerMinutes * 60 * 1000 : durationMs(state, state.mode)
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
    kind: 'pomodoro',
    mode: 'focus',
    status: 'idle',
    endAt: null,
    remainingMs: POMODORO_MINUTES.focus * 60 * 1000,
    sessionMs: POMODORO_MINUTES.focus * 60 * 1000,
    startAt: null,
    elapsedMs: 0,
    timerMinutes: 25,
    timerKind: 'stopwatch',
    settings: DEFAULT_POMODORO_SETTINGS,
    cycle: 0,
    taskId: null,
    taskTitle: null,
    today: { date: dayKey(now), count: 0, focusMs: 0 },
    finished: null,
  }
}

// 日付が変わっていたら、今日の記録を 0 に戻す
function withToday(state: PomodoroState, now: number): PomodoroState {
  const date = dayKey(now)
  if (state.today.date === date) return state
  return { ...state, today: { date, count: 0, focusMs: 0 } }
}

// 今日の記録に、集中した時間を足す
function addFocus(state: PomodoroState, at: number, ms: number, countPomodoro: boolean): PomodoroState {
  const s = withToday(state, at)
  return {
    ...s,
    today: { ...s.today, count: s.today.count + (countPomodoro ? 1 : 0), focusMs: s.today.focusMs + ms },
  }
}

// いまの残り時間(数え下げ)
export function remainingAt(state: PomodoroState, now: number): number {
  if (state.status === 'running' && state.endAt !== null) return Math.max(0, state.endAt - now)
  return state.remainingMs
}

// いまの経過時間(ストップウォッチ)
export function elapsedAt(state: PomodoroState, now: number): number {
  if (state.status === 'running' && state.startAt !== null) return Math.max(0, now - state.startAt)
  return state.elapsedMs
}

// 画面に出す時間(ストップウォッチは経過、ほかは残り)
export function clockMs(state: PomodoroState, now: number): number {
  return state.kind === 'stopwatch' ? elapsedAt(state, now) : remainingAt(state, now)
}

// 時計の名前(ポモドーロは「集中」「休憩」など)
export function clockLabel(state: PomodoroState): string {
  return state.kind === 'pomodoro' ? MODE_LABEL[state.mode] : KIND_LABEL[state.kind]
}

// 止まっている状態(最初から)にする
function stopped(state: PomodoroState): PomodoroState {
  const ms = plannedMs(state)
  return { ...state, status: 'idle', endAt: null, startAt: null, elapsedMs: 0, remainingMs: ms, sessionMs: ms }
}

// 開始・再開
export function start(state: PomodoroState, now: number): PomodoroState {
  if (state.status === 'running') return state
  if (state.kind === 'stopwatch') {
    return { ...state, status: 'running', startAt: now - state.elapsedMs, finished: null }
  }
  return { ...state, status: 'running', endAt: now + state.remainingMs, finished: null }
}

// 一時停止
export function pause(state: PomodoroState, now: number): PomodoroState {
  if (state.status !== 'running') return state
  if (state.kind === 'stopwatch') {
    return { ...state, status: 'paused', elapsedMs: elapsedAt(state, now), startAt: null }
  }
  return { ...state, status: 'paused', remainingMs: remainingAt(state, now), endAt: null }
}

// リセット(いまの時計の最初に戻す。記録には足さない)
export function reset(state: PomodoroState): PomodoroState {
  return { ...stopped(state), finished: null }
}

// 時計の種類を切り替える(動いている・一時停止中は切り替えない)
export function setKind(state: PomodoroState, kind: ClockKind): PomodoroState {
  if (state.status !== 'idle' || state.kind === kind) return state
  const timerKind = kind === 'pomodoro' ? state.timerKind : kind
  return { ...stopped({ ...state, kind, timerKind, mode: 'focus' }), finished: null }
}

// 時間を決めるタイマーの時間を変える(止まっているときだけ)
export function setTimerMinutes(state: PomodoroState, minutes: number): PomodoroState {
  if (state.kind !== 'countdown' || state.status !== 'idle' || !Number.isFinite(minutes)) return state
  const timerMinutes = Math.min(TIMER_MAX, Math.max(TIMER_MIN, Math.round(minutes)))
  return { ...stopped({ ...state, timerMinutes }), finished: null }
}

// ポモドーロのモードを切り替える(止めて、そのモードの最初から)
export function switchMode(state: PomodoroState, mode: PomodoroMode): PomodoroState {
  return { ...stopped({ ...state, kind: 'pomodoro', mode }), finished: null }
}

// 集中のあとの休憩(設定した回数ごとに長い休憩)
function breakAfter(state: PomodoroState, cycle: number): PomodoroMode {
  return cycle >= state.settings.longBreakEvery ? 'long' : 'short'
}

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.min(max, Math.max(min, Math.round(value)))
}

// 範囲の中に収めた設定にする
export function clampSettings(settings: PomodoroSettings): PomodoroSettings {
  const minutes = { ...POMODORO_MINUTES }
  for (const mode of POMODORO_MODES) {
    const { min, max } = POMODORO_LIMITS[mode]
    minutes[mode] = clamp(settings.minutes?.[mode], min, max, POMODORO_MINUTES[mode])
  }
  const longBreakEvery = clamp(settings.longBreakEvery, LONG_BREAK_EVERY_MIN, LONG_BREAK_EVERY_MAX, LONG_BREAK_EVERY)
  return { minutes, longBreakEvery }
}

// ポモドーロの設定を変える。止まっていれば、いまのモードの時間も新しい長さにする。
// 動いている・一時停止中なら、いまの時間はそのままで、次の回から新しい長さになる
export function setPomodoroSettings(state: PomodoroState, settings: PomodoroSettings): PomodoroState {
  const next = clampSettings(settings)
  const updated = { ...state, settings: next, cycle: Math.min(state.cycle, next.longBreakEvery - 1) }
  if (state.kind === 'pomodoro' && state.status === 'idle') return stopped(updated)
  return updated
}

// スキップ(ポモドーロだけ): 終わるのを待たずに次へ進む。集中をスキップしても回数には数えない
export function skip(state: PomodoroState): PomodoroState {
  if (state.kind !== 'pomodoro') return state
  const next: PomodoroMode = state.mode === 'focus' ? breakAfter(state, state.cycle + 1) : 'focus'
  return switchMode(state, next)
}

// ストップウォッチを終える。1 分以上なら、今日の記録に足して知らせる
export function finishStopwatch(state: PomodoroState, now: number): PomodoroState {
  if (state.kind !== 'stopwatch' || state.status === 'idle') return state
  const elapsed = elapsedAt(state, now)
  const recorded = elapsed >= MIN_RECORD_MS ? addFocus(state, now, elapsed, false) : state
  const finished: PomodoroFinished = {
    kind: 'stopwatch',
    mode: 'focus',
    taskId: state.taskId,
    taskTitle: state.taskTitle,
    at: now,
    durationMs: elapsed,
  }
  return { ...stopped(recorded), finished }
}

// 数え下げが時間になっていたら、終わりにする(次は自動では始めない)。
// 何度呼んでも同じ結果になる(終わっていなければ、そのまま返す)
export function settle(state: PomodoroState, now: number): PomodoroState {
  if (state.kind === 'stopwatch') return state
  if (state.status !== 'running' || state.endAt === null || now < state.endAt) return state
  const at = state.endAt
  const total = totalMs(state)
  const finished: PomodoroFinished = {
    kind: state.kind,
    mode: state.mode,
    taskId: state.taskId,
    taskTitle: state.taskTitle,
    at,
    durationMs: total,
  }

  if (state.kind === 'countdown') {
    const recorded = total >= MIN_RECORD_MS ? addFocus(state, at, total, false) : withToday(state, at)
    return { ...stopped(recorded), finished }
  }
  if (state.mode === 'focus') {
    const cycle = state.cycle + 1
    const recorded = addFocus(state, at, total, true)
    return {
      ...stopped({ ...recorded, mode: breakAfter(state, cycle) }),
      cycle: cycle >= state.settings.longBreakEvery ? 0 : cycle,
      finished,
    }
  }
  return { ...stopped({ ...withToday(state, at), mode: 'focus' }), finished }
}

// 今日の記録(日付が変わっていたら 0)
export function todayStats(state: PomodoroState, now: number): { count: number; minutes: number } {
  const today = withToday(state, now).today
  return { count: today.count, minutes: Math.floor(today.focusMs / 60000) }
}

// 時間を「mm:ss」(1 時間以上は「h:mm:ss」)にする。
// 数え下げは端数を切り上げ(0:00 になったら終わり)、数え上げは切り捨て
export function formatClock(ms: number, roundUp = true): string {
  const total = roundUp ? Math.ceil(ms / 1000) : Math.floor(ms / 1000)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`
}

// いまの時計を文字にする(ストップウォッチは切り捨て)
export function formatState(state: PomodoroState, now: number): string {
  return formatClock(clockMs(state, now), state.kind !== 'stopwatch')
}

// 集中した時間を「◯分」「◯時間◯分」にする
export function formatMinutes(ms: number): string {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 60) return `${minutes}分`
  return `${Math.floor(minutes / 60)}時間${minutes % 60 ? `${minutes % 60}分` : ''}`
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

// 保存してあった状態を、いまの形にそろえる(タイマーを足す前に保存した状態も読めるように)
function normalize(value: unknown): PomodoroState | null {
  const v = value as Partial<PomodoroState> | null
  if (
    !v ||
    v.version !== 1 ||
    !v.mode ||
    !POMODORO_MODES.includes(v.mode) ||
    !v.status ||
    !['idle', 'running', 'paused'].includes(v.status) ||
    typeof v.remainingMs !== 'number' ||
    typeof v.cycle !== 'number' ||
    !v.today ||
    typeof v.today.count !== 'number'
  ) {
    return null
  }
  const kind: ClockKind = v.kind && v.kind in KIND_LABEL ? v.kind : 'pomodoro'
  const settings = clampSettings(v.settings ?? DEFAULT_POMODORO_SETTINGS)
  const finished = v.finished
    ? {
        ...v.finished,
        kind: v.finished.kind ?? 'pomodoro',
        durationMs: v.finished.durationMs ?? settings.minutes[v.finished.mode] * 60 * 1000,
      }
    : null
  return {
    ...(v as PomodoroState),
    kind,
    startAt: typeof v.startAt === 'number' ? v.startAt : null,
    elapsedMs: typeof v.elapsedMs === 'number' ? v.elapsedMs : 0,
    timerMinutes: typeof v.timerMinutes === 'number' ? v.timerMinutes : 25,
    timerKind: v.timerKind === 'countdown' ? 'countdown' : 'stopwatch',
    settings,
    sessionMs:
      typeof v.sessionMs === 'number'
        ? v.sessionMs
        : kind === 'countdown'
          ? (typeof v.timerMinutes === 'number' ? v.timerMinutes : 25) * 60 * 1000
          : settings.minutes[v.mode] * 60 * 1000,
    finished,
  }
}

// 保存してある状態(同じ内容なら同じオブジェクトを返す。useSyncExternalStore で使うため)
export function loadPomodoro(): PomodoroState | null {
  const raw = readRaw()
  if (raw === cached.raw) return cached.state
  let state: PomodoroState | null = null
  try {
    state = normalize(raw ? JSON.parse(raw) : null)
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
