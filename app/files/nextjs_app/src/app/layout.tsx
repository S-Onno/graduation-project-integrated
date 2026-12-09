import type { Metadata } from 'next'
import './globals.css'
import { SessionProvider } from '@/components/SessionProvider'
import { PomodoroProvider } from '@/components/pomodoro/PomodoroContext'
import { PixelIcon } from '@/components/zoo/GameIcon'

export const metadata: Metadata = {
  title: 'タスク×動物園育成アプリ',
  description: 'タスクを完了すると動物が育って動物園が広がるWebアプリ',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <SessionProvider>
          {/* ポモドーロのタイマーは、タスク画面と動物園の画面で共有する */}
          <PomodoroProvider>{children}</PomodoroProvider>
        </SessionProvider>
        {/* スマホを横にしたときだけ出す(縦向きだけに対応するため。CSS は globals.css) */}
        <div className="rotate-notice" role="alert">
          <span className="rotate-notice-icon">
            <PixelIcon name="phone" size={56} />
          </span>
          <p>スマートフォンは縦向きでご利用ください</p>
        </div>
      </body>
    </html>
  )
}
