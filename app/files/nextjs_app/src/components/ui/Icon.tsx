// 画面で使う線のアイコン(絵文字の代わり)。色は文字色(currentColor)に合わせる
export type IconName = 'list' | 'calendar' | 'matrix' | 'timer' | 'zoo' | 'search' | 'plus' | 'close' | 'gear'

const PATHS: Record<IconName, React.ReactNode> = {
  list: (
    <>
      <path d="M9 6h11M9 12h11M9 18h11" />
      <path d="M4.5 6h.01M4.5 12h.01M4.5 18h.01" strokeWidth="2.6" />
    </>
  ),
  calendar: (
    <>
      <rect x="3.5" y="5" width="17" height="15" rx="1.5" />
      <path d="M3.5 9.5h17M8 3v4M16 3v4" />
    </>
  ),
  matrix: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="1.5" />
      <path d="M12 3.5v17M3.5 12h17" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="13.5" r="7" />
      <path d="M12 13.5V9.5M12 13.5l2.5 2M10 3h4M18.5 6.5l1.5-1.5" />
    </>
  ),
  zoo: (
    <>
      <ellipse cx="12" cy="15.5" rx="4.5" ry="3.8" />
      <circle cx="6" cy="10" r="1.7" />
      <circle cx="9.5" cy="6.5" r="1.7" />
      <circle cx="14.5" cy="6.5" r="1.7" />
      <circle cx="18" cy="10" r="1.7" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="6.5" />
      <path d="M16 16l4.5 4.5" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  close: <path d="M6 6l12 12M18 6L6 18" />,
  // 歯車(歯が 8 つ)。設定のボタンに使う
  gear: (
    <>
      <path d="M19.31 9.91 L21.68 10.47 L21.68 13.53 L19.31 14.09 L18.65 15.68 L19.93 17.76 L17.76 19.93 L15.68 18.65 L14.09 19.31 L13.53 21.68 L10.47 21.68 L9.91 19.31 L8.32 18.65 L6.24 19.93 L4.07 17.76 L5.35 15.68 L4.69 14.09 L2.32 13.53 L2.32 10.47 L4.69 9.91 L5.35 8.32 L4.07 6.24 L6.24 4.07 L8.32 5.35 L9.91 4.69 L10.47 2.32 L13.53 2.32 L14.09 4.69 L15.68 5.35 L17.76 4.07 L19.93 6.24 L18.65 8.32Z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),
}

export function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {PATHS[name]}
    </svg>
  )
}
