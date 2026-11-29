'use client'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { UserRound } from 'lucide-react'

// 頁首「我的學習計畫」：這個瀏覽器有檢測紀錄才顯示
export default function MeLink() {
  const [show, setShow] = useState(false)
  useEffect(() => { fetch('/api/me').then(r => r.json()).then(j => setShow(Boolean(j.students?.length))).catch(() => {}) }, [])
  if (!show) return null
  return (
    <Link href="/me" className="chamfer-btn flex items-center gap-1.5 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white">
      <UserRound className="h-3.5 w-3.5 text-sky-300" />我的學習計畫
    </Link>
  )
}
