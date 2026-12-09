'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { SLIDES, TOUR_STEPS } from '@/components/tutorial/tutorialSteps'
import type { SpriteArt, TourStep } from '@/components/tutorial/tutorialSteps'

/* ============================================================
 * チュートリアル(タスク画面に置く)
 *
 * 1. 紙芝居(SLIDES): ZooTask の遊び方を数枚で説明する
 * 2. 画面の案内(TOUR_STEPS): 画面を暗くして、ボタンを1つずつ光らせて説明する
 *
 * - 見終わっていない人(DB の tutorial_done が false)には、タスク画面を開いたときに自動で出す
 * - 最後まで見るか、スキップしたら、見終わったと記録する
 * - サイドバーの「使い方を見る」から、いつでも最初から見直せる
 *   (タスク画面では TUTORIAL_EVENT で知らせる。ほかの画面からは /tasks?tutorial=1 に移る)
 * ============================================================ */

export const TUTORIAL_EVENT = 'zootask:tutorial'

// 「使い方を見る」を押したとき(サイドバーから呼ぶ)
export function openTutorial(pathname: string, push: (href: string) => void) {
  if (pathname === '/tasks' || pathname.startsWith('/tasks/')) window.dispatchEvent(new Event(TUTORIAL_EVENT))
  else push('/tasks?tutorial=1')
}

type Phase = 'idle' | 'slides' | 'tour'

const FRAMES = 16 // スプライトシートのコマ数(4×4)
const COLS = 4
const PAD = 6 // 光らせる枠の、ボタンからの余白(px)
const GAP = 12 // 枠と説明の吹き出しの間(px)
const GUTTER = 16 // 画面の端からの余白(px)

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

// スプライトシートを、コマを切り替えて歩かせる(動きを減らす設定なら、止めたまま)
function Sprite({ art }: { art: SpriteArt }) {
  const [frame, setFrame] = useState(0)
  useEffect(() => {
    if (prefersReducedMotion()) return
    const timer = window.setInterval(() => setFrame((f) => (f + 1) % FRAMES), 100)
    return () => window.clearInterval(timer)
  }, [])
  const scale = art.height / art.frameH
  const w = art.frameW * scale
  const h = art.frameH * scale
  return (
    <figure className="tut-sprite">
      <div
        role="img"
        aria-label=""
        style={{
          width: w,
          height: h,
          backgroundImage: `url(${art.src})`,
          backgroundSize: `${w * COLS}px ${h * (FRAMES / COLS)}px`,
          backgroundPosition: `${-(frame % COLS) * w}px ${-Math.floor(frame / COLS) * h}px`,
        }}
      />
      {art.label && <figcaption>{art.label}</figcaption>}
    </figure>
  )
}

// 説明の文を、1文ずつ行に分けて出す(「。」「!」で区切る)。
// 言葉の途中では折り返さない(CSS の word-break: auto-phrase。効かないブラウザでは、ふつうの折り返し)
function Sentences({ text }: { text: string }) {
  const lines = text.split(/(?<=[。!！])/).filter((line) => line.trim())
  return (
    <>
      {lines.map((line, i) => (
        <span key={i} className="tut-line">
          {line}
        </span>
      ))}
    </>
  )
}

// ----- 1. 紙芝居 -----
function Slides({ onDone, onSkip }: { onDone: () => void; onSkip: () => void }) {
  const [index, setIndex] = useState(0)
  const nextRef = useRef<HTMLButtonElement>(null)
  const slide = SLIDES[index]
  const last = index === SLIDES.length - 1

  useEffect(() => {
    nextRef.current?.focus()
  }, [index])

  return (
    <div className="tut-overlay">
      <div className="tut-slide" role="dialog" aria-modal="true" aria-labelledby="tut-slide-title">
        <div className="tut-slide-art" aria-hidden="true">
          {slide.art === 'mystery' ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="tut-mystery" src="/assets/ui/mystery_animal.png" alt="" draggable={false} />
          ) : (
            slide.art.map((art) => <Sprite key={art.src} art={art} />)
          )}
        </div>
        <h2 id="tut-slide-title" className="tut-slide-title">
          {slide.title}
        </h2>
        <p className="tut-slide-text">
          <Sentences text={slide.text} />
        </p>

        <ol className="tut-dots" aria-label={`${SLIDES.length}枚中 ${index + 1}枚目`}>
          {SLIDES.map((s, i) => (
            <li key={s.title} className={i === index ? 'on' : ''} />
          ))}
        </ol>

        <div className="tut-actions">
          <button type="button" className="tut-skip" onClick={onSkip}>
            スキップ
          </button>
          <span className="tut-actions-right">
            {index > 0 && (
              <button type="button" className="tl-btn-ghost" onClick={() => setIndex(index - 1)}>
                戻る
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              className="tl-btn-primary"
              onClick={() => (last ? onDone() : setIndex(index + 1))}
            >
              {last ? '案内を始める' : '次へ'}
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}

// 画面に見えているか(隠れたサイドバーや、閉じた引き出しは除く)
function isShown(el: Element): boolean {
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return false
  if (r.right <= 0 || r.left >= window.innerWidth) return false
  return getComputedStyle(el).visibility !== 'hidden'
}

// 光らせる場所と、その説明を探す
function findTarget(step: TourStep): { el: Element; text: string } | null {
  for (const target of step.targets) {
    const el = Array.from(document.querySelectorAll(target.selector)).find(isShown)
    if (el) return { el, text: target.text ?? step.text }
  }
  return null
}

interface Spot {
  rect: { top: number; left: number; width: number; height: number } | null // null なら、光らせる場所がない
  text: string
}

// ----- 2. 画面の案内 -----
function Tour({ onDone }: { onDone: () => void }) {
  const [index, setIndex] = useState(0)
  const [spot, setSpot] = useState<Spot | null>(null)
  const [bubbleH, setBubbleH] = useState(0)
  const bubbleRef = useRef<HTMLDivElement>(null)
  const nextRef = useRef<HTMLButtonElement>(null)
  const step = TOUR_STEPS[index]
  const last = index === TOUR_STEPS.length - 1

  // 場所を測る。画面の大きさが変わったり、スクロールしたりしたら測り直す
  useEffect(() => {
    const measure = () => {
      const found = findTarget(step)
      if (!found) {
        setSpot({ rect: null, text: step.fallback ?? step.text })
        return
      }
      const r = found.el.getBoundingClientRect()
      setSpot({ rect: { top: r.top, left: r.left, width: r.width, height: r.height }, text: found.text })
    }
    // 画面の外にあれば、見える所までスクロールしてから測る
    findTarget(step)?.el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    measure()
    const settle = window.setTimeout(measure, 350) // 画面の切り替えやスクロールが落ち着いてから、もう一度
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.clearTimeout(settle)
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [step])

  useEffect(() => {
    nextRef.current?.focus()
  }, [index])

  // 吹き出しの高さ(上に出すか、下に出すかを決めるのに使う)
  useLayoutEffect(() => {
    if (bubbleRef.current) setBubbleH(bubbleRef.current.offsetHeight)
  }, [spot])

  if (!spot) return null

  // 吹き出しの位置: 光らせる場所の下に入れば下、入らなければ上。横は場所の真ん中に合わせ、画面からはみ出さない
  const vw = window.innerWidth
  const vh = window.innerHeight
  const bubbleW = Math.min(340, vw - GUTTER * 2)
  let bubbleStyle: React.CSSProperties
  let hole: React.CSSProperties | null = null
  if (spot.rect) {
    const r = spot.rect
    hole = { top: r.top - PAD, left: r.left - PAD, width: r.width + PAD * 2, height: r.height + PAD * 2 }
    const below = r.top + r.height + PAD + GAP
    const above = r.top - PAD - GAP - bubbleH
    let top: number
    if (below + bubbleH <= vh - GUTTER) top = below
    else if (above >= GUTTER) top = above
    else top = Math.max(GUTTER, vh - GUTTER - bubbleH) // 上にも下にも入らない(大きな場所)ときは、下の端に重ねる
    const left = Math.min(Math.max(r.left + r.width / 2 - bubbleW / 2, GUTTER), vw - GUTTER - bubbleW)
    bubbleStyle = { top, left, width: bubbleW }
  } else {
    bubbleStyle = { top: Math.max(GUTTER, (vh - bubbleH) / 2), left: (vw - bubbleW) / 2, width: bubbleW }
  }

  return (
    <div className="tut-tour">
      {/* 光らせる場所の外を暗くする。場所がないときは、全体を暗くする */}
      {hole ? <div className="tut-hole" style={hole} aria-hidden="true" /> : <div className="tut-dim" aria-hidden="true" />}
      <div
        ref={bubbleRef}
        className="tut-bubble"
        style={bubbleStyle}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tut-bubble-title"
        aria-describedby="tut-bubble-text"
      >
        <p className="tut-bubble-count">
          {index + 1} / {TOUR_STEPS.length}
        </p>
        <h2 id="tut-bubble-title" className="tut-bubble-title">
          {step.title}
        </h2>
        <p id="tut-bubble-text" className="tut-bubble-text">
          <Sentences text={spot.text} />
        </p>
        <div className="tut-actions">
          {!last ? (
            <button type="button" className="tut-skip" onClick={onDone}>
              スキップ
            </button>
          ) : (
            <span />
          )}
          <span className="tut-actions-right">
            {index > 0 && (
              <button type="button" className="tl-btn-ghost" onClick={() => setIndex(index - 1)}>
                戻る
              </button>
            )}
            <button
              ref={nextRef}
              type="button"
              className="tl-btn-primary"
              onClick={() => (last ? onDone() : setIndex(index + 1))}
            >
              {last ? 'はじめる' : '次へ'}
            </button>
          </span>
        </div>
      </div>
    </div>
  )
}

// ----- 全体の進み方 -----
export function Tutorial({ enabled, onStart }: { enabled: boolean; onStart?: () => void }) {
  const [phase, setPhase] = useState<Phase>('idle')
  const pathname = usePathname()
  const router = useRouter()
  const onStartRef = useRef(onStart)
  useEffect(() => {
    onStartRef.current = onStart
  }, [onStart])

  const start = useCallback(() => {
    onStartRef.current?.() // 引き出しの育成パネルなどを閉じる
    setPhase('slides')
  }, [])

  // 見終わったと記録する(失敗しても、次に開いたときにもう一度出るだけなので、知らせない)
  const finish = useCallback(() => {
    setPhase('idle')
    void fetch('/api/tutorial', { method: 'PATCH' }).catch(() => {})
  }, [])

  // 初めて開いたとき: 見終わっていなければ出す。「使い方を見る」から来たとき(?tutorial=1)は、必ず出す
  useEffect(() => {
    if (!enabled) return
    let ignore = false
    const url = new URL(window.location.href)
    if (url.searchParams.has('tutorial')) {
      url.searchParams.delete('tutorial')
      window.history.replaceState(null, '', url.pathname + url.search)
      queueMicrotask(start)
      return
    }
    fetch('/api/tutorial')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { done: boolean } | null) => {
        if (!ignore && data && !data.done) start()
      })
      .catch(() => {})
    return () => {
      ignore = true
    }
  }, [enabled, start])

  // サイドバーの「使い方を見る」
  useEffect(() => {
    const onOpen = () => start()
    window.addEventListener(TUTORIAL_EVENT, onOpen)
    return () => window.removeEventListener(TUTORIAL_EVENT, onOpen)
  }, [start])

  // Esc でスキップ
  useEffect(() => {
    if (phase === 'idle') return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') finish()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [phase, finish])

  // 画面の案内は、リストの画面で行う(タスクの丸やボタンがあるため)
  const beginTour = () => {
    if (pathname !== '/tasks') router.push('/tasks')
    setPhase('tour')
  }

  if (phase === 'slides') return <Slides onDone={beginTour} onSkip={finish} />
  if (phase === 'tour') return <Tour onDone={finish} />
  return null
}
