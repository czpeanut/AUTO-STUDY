'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Presentation } from 'lucide-react'

// 頁首導覽鈕：連往動態板書實測專頁 /board-lab
export default function BoardLabLink() {
  const path = usePathname()
  const active = path === '/board-lab'
  return (
    <Link
      href="/board-lab"
      className={`chamfer-btn flex items-center gap-1.5 px-3 py-1.5 font-hud text-xs font-bold tracking-wider ${
        active
          ? 'bg-sky-600 text-white'
          : 'border border-sky-600/40 bg-sky-50 text-sky-800 hover:bg-sky-100'
      }`}
    >
      <Presentation className={`h-3.5 w-3.5 ${active ? 'text-white' : 'text-sky-600'}`} />
      BOARD LAB // 板書實測
    </Link>
  )
}
