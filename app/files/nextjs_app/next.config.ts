import type { NextConfig } from 'next'

const isDev = process.env.NODE_ENV !== 'production'

// CSP(このサイトが読み込んでよいものの一覧)。XSS が見つかったときの被害を抑える。
// - Next.js はページの中に小さなスクリプトを直接書き込むので、script-src に 'unsafe-inline' がいる
// - 開発用の画面(npm run dev)だけ、'unsafe-eval' がいる
// - 文字は Google Fonts から読む(globals.css の @import)
// - 動物園の描画(pixi.js)は、blob: の画像や部品を使う
// X-Frame-Options・X-Content-Type-Options・Referrer-Policy・HSTS は nginx(インフラ班)が付けるので、ここでは付けない
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob:",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ')

// 使わないブラウザの機能(カメラ・マイク・位置情報など)を、使わないと宣言する
const permissionsPolicy = ['camera=()', 'microphone=()', 'geolocation=()', 'payment=()', 'usb=()'].join(', ')

const nextConfig: NextConfig = {
  output: 'standalone',
  poweredByHeader: false, // X-Powered-By: Next.js を出さない(中身を知らせない)
  typescript: {
    ignoreBuildErrors: false,
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'Content-Security-Policy', value: csp },
          { key: 'Permissions-Policy', value: permissionsPolicy },
        ],
      },
    ]
  },
}

export default nextConfig
