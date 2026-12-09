/* ============================================================
 * 回数制限(ログイン・新規登録の、総当たりや大量登録を防ぐ)
 *
 * アプリのメモリで数える(ライブラリやデータベースは使わない)。
 * - 最初に数えたときから WINDOW の間、回数を数える。時間が過ぎたら 0 から数え直す
 * - アプリを再起動すると、数えた回数は消える。コンテナを複数にすると、コンテナごとに数える
 *   (今のサーバーはコンテナ1つなので困らない)
 * - 教室では、みんなが同じ IP に見えることがあるので、IP ごとの制限はゆるめにしている
 * ============================================================ */

const MINUTE = 60 * 1000

// 制限の数。変えるときは、ここだけ直す
export const RATE_LIMITS = {
  loginPerEmail: { limit: 20, windowMs: 15 * MINUTE }, // ログインの失敗(メールアドレスごと)
  loginPerIp: { limit: 50, windowMs: 15 * MINUTE }, // ログインの失敗(IP ごと)
  registerPerIp: { limit: 20, windowMs: 60 * MINUTE }, // 新規登録(IP ごと。失敗も数える)
} as const

export type RateLimitRule = (typeof RATE_LIMITS)[keyof typeof RATE_LIMITS]

interface Bucket {
  count: number
  resetAt: number // この時刻(ミリ秒)を過ぎたら、0 から数え直す
}

// Next.js はルートごとに別のまとまりとして読み込むことがあるので、プロセスで1つになるよう globalThis に置く
const globalForRateLimit = globalThis as unknown as { zootaskRateLimit?: Map<string, Bucket> }
const buckets = (globalForRateLimit.zootaskRateLimit ??= new Map<string, Bucket>())
const SWEEP_AT = 10000 // 数えている件数がこれを超えたら、時間が過ぎたものを片付ける

function current(key: string, now: number): Bucket | null {
  const bucket = buckets.get(key)
  if (!bucket) return null
  if (bucket.resetAt <= now) {
    buckets.delete(key)
    return null
  }
  return bucket
}

// 制限に達しているか
export function isLimited(key: string, rule: RateLimitRule, now = Date.now()): boolean {
  const bucket = current(key, now)
  return bucket !== null && bucket.count >= rule.limit
}

// 1回数える
export function hit(key: string, rule: RateLimitRule, now = Date.now()): void {
  const bucket = current(key, now)
  if (bucket) {
    bucket.count += 1
    return
  }
  if (buckets.size >= SWEEP_AT) {
    for (const [k, b] of buckets) if (b.resetAt <= now) buckets.delete(k)
  }
  buckets.set(key, { count: 1, resetAt: now + rule.windowMs })
}

// 数え直す(ログインに成功したとき)
export function resetLimit(key: string): void {
  buckets.delete(key)
}

// あと何秒で数え直しになるか(Retry-After に使う)
export function retryAfterSeconds(key: string, now = Date.now()): number {
  const bucket = current(key, now)
  return bucket ? Math.max(1, Math.ceil((bucket.resetAt - now) / 1000)) : 0
}

// 利用者の IP。nginx が付ける X-Real-IP を使う(アプリのポートは外に出ていないので、nginx が必ず上書きする)
export function clientIp(headers: { get(name: string): string | null } | Record<string, unknown> | undefined): string {
  const read = (name: string): string | null => {
    if (!headers) return null
    if (typeof (headers as { get?: unknown }).get === 'function') {
      return (headers as { get(name: string): string | null }).get(name)
    }
    const value = (headers as Record<string, unknown>)[name]
    return typeof value === 'string' ? value : Array.isArray(value) ? String(value[0]) : null
  }
  const real = read('x-real-ip')?.trim()
  if (real) return real
  const forwarded = read('x-forwarded-for')?.split(',')[0]?.trim()
  return forwarded || 'unknown'
}

// ログインで止めたときに、画面へ返す合図(ログイン画面で文に直す)
export const LOGIN_RATE_LIMITED = 'TooManyAttempts'
