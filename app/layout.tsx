import type { Metadata, Viewport } from 'next'
import { JetBrains_Mono, Rajdhani } from 'next/font/google'
import './globals.css'

const hud = Rajdhani({ weight: ['600', '700'], subsets: ['latin'], variable: '--font-hud', display: 'swap' })
const mono = JetBrains_Mono({ weight: ['400', '600', '700'], subsets: ['latin'], variable: '--font-mono', display: 'swap' })

export const metadata: Metadata = {
  title: 'CODEX STUDY — 段考弱點檢測',
  description: '選學校與年級，推算段考範圍，檢測弱點，產生專屬教材。',
}
export const viewport: Viewport = { themeColor: '#eef3f8' }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW" className={`${hud.variable} ${mono.variable}`}>
      <head>
        {/* 中文字型分片多，next/font 無法處理，改用 Google Fonts 樣式表 */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+TC:wght@400;500;700&display=swap" rel="stylesheet" />
      </head>
      <body className="flex min-h-screen flex-col antialiased">{children}</body>
    </html>
  )
}
