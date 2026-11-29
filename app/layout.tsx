import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'AUTO-STUDY',
  description: '段考弱點檢測與專屬教材',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-Hant-TW">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  )
}
