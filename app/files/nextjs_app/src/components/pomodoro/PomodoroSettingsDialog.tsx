'use client'

import { useEffect, useRef, useState } from 'react'
import {
  DEFAULT_POMODORO_SETTINGS,
  LONG_BREAK_EVERY_MAX,
  LONG_BREAK_EVERY_MIN,
  MODE_LABEL,
  POMODORO_LIMITS,
  POMODORO_MODES,
  clampSettings,
} from '@/lib/pomodoro'
import type { PomodoroMode, PomodoroSettings } from '@/lib/pomodoro'

/* ============================================================
 * ポモドーロの設定(歯車のボタンで開くポップアップ)
 *
 * - 集中・休憩・長い休憩の時間(分)と、長い休憩までの集中の回数を変える
 * - 入力は範囲の中に収めて保存する(例: 集中は 1〜120 分)。空の欄は前の値のまま
 * - 動いている間に変えたら、いまの時間はそのままで、次の回から新しい時間になる
 * - 閉じる: キャンセル・外を押す・Esc
 * ============================================================ */

const EVERY_OPTIONS = Array.from(
  { length: LONG_BREAK_EVERY_MAX - LONG_BREAK_EVERY_MIN + 1 },
  (_, i) => LONG_BREAK_EVERY_MIN + i,
)

export function PomodoroSettingsDialog({
  settings,
  running,
  onSave,
  onClose,
}: {
  settings: PomodoroSettings
  running: boolean // ポモドーロが動いている・一時停止中
  onSave: (settings: PomodoroSettings) => void
  onClose: () => void
}) {
  // 入力中は文字のまま持つ(消して打ち直せるように)
  const [minutes, setMinutes] = useState<Record<PomodoroMode, string>>({
    focus: String(settings.minutes.focus),
    short: String(settings.minutes.short),
    long: String(settings.minutes.long),
  })
  const [every, setEvery] = useState(settings.longBreakEvery)
  const firstRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    firstRef.current?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // 空の欄は、前の値のままにする
  const valueOf = (mode: PomodoroMode) =>
    minutes[mode].trim() === '' ? settings.minutes[mode] : Number(minutes[mode])

  const save = () => {
    onSave(
      clampSettings({
        minutes: { focus: valueOf('focus'), short: valueOf('short'), long: valueOf('long') },
        longBreakEvery: every,
      }),
    )
    onClose()
  }

  const resetToDefault = () => {
    const d = DEFAULT_POMODORO_SETTINGS
    setMinutes({ focus: String(d.minutes.focus), short: String(d.minutes.short), long: String(d.minutes.long) })
    setEvery(d.longBreakEvery)
  }

  return (
    <div className="tl-modal-overlay" onClick={onClose}>
      <div
        className="tl-modal pomo-settings"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pomo-settings-title"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="pomo-settings-title">ポモドーロの設定</h3>
        {/* 範囲の外の数は保存のときに収めるので、ブラウザの入力チェックで止めない */}
        <form
          noValidate
          onSubmit={(e) => {
            e.preventDefault()
            save()
          }}
        >
          {POMODORO_MODES.map((mode, i) => (
            <div key={mode} className="pomo-settings-row">
              <label className="tl-label" htmlFor={`pomo-set-${mode}`}>
                {MODE_LABEL[mode]}
              </label>
              <span className="pomo-settings-field">
                <input
                  ref={i === 0 ? firstRef : undefined}
                  id={`pomo-set-${mode}`}
                  className="tl-input"
                  type="number"
                  inputMode="numeric"
                  min={POMODORO_LIMITS[mode].min}
                  max={POMODORO_LIMITS[mode].max}
                  value={minutes[mode]}
                  onChange={(e) => setMinutes((m) => ({ ...m, [mode]: e.target.value }))}
                />
                分
              </span>
              <span className="pomo-settings-range">
                {POMODORO_LIMITS[mode].min}〜{POMODORO_LIMITS[mode].max} 分
              </span>
            </div>
          ))}

          <div className="pomo-settings-row">
            <label className="tl-label" htmlFor="pomo-set-every">
              長い休憩まで
            </label>
            <span className="pomo-settings-field">
              <select
                id="pomo-set-every"
                className="tl-input"
                value={every}
                onChange={(e) => setEvery(Number(e.target.value))}
              >
                {EVERY_OPTIONS.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
              回
            </span>
            <span className="pomo-settings-range">集中を終えるごと</span>
          </div>

          {running && (
            <p className="pomo-note">いま動いている時間はそのままです。次の回から新しい時間になります。</p>
          )}

          <div className="tl-modal-actions pomo-settings-actions">
            <button type="button" className="tl-btn-ghost pomo-settings-default" onClick={resetToDefault}>
              デフォルトに戻す
            </button>
            <button type="button" className="tl-btn-ghost" onClick={onClose}>
              キャンセル
            </button>
            <button type="submit" className="tl-btn-primary">
              保存
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}
