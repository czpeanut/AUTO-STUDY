'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Printer, Truck, Lock } from 'lucide-react'
import { HudButton, HudPanel } from '@/components/hud'

type Item = {
  id: string; status: string; round: number; subject: string; label: string; code: string; createdAt: string; sentAt: string | null; printed: boolean
  student: { display_name: string | null; contact_phone: string | null; contact_line: string | null; school_id: string | null; grade: number | null } | null
}

export default function AdminMail() {
  const [items, setItems] = useState<Item[] | null>(null)
  const [need, setNeed] = useState(false)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const r = await fetch('/api/admin/mail')
    if (r.status === 401) { setNeed(true); return }
    const j = await r.json()
    if (!r.ok) { setErr(j.error ?? '讀取失敗'); return }
    setNeed(false); setItems(j.items)
  }, [])
  useEffect(() => { void load() }, [load])

  const login = async () => {
    const r = await fetch('/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) })
    const j = await r.json().catch(() => ({}))
    if (!r.ok) setErr(j.error ?? '登入失敗'); else { setErr(''); void load() }
  }
  const sent = async (id: string) => { await fetch('/api/admin/mail', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) }); void load() }

  if (need) return (
    <HudPanel index="A1" title="ADMIN" sub="館方後台">
      <form onSubmit={e => { e.preventDefault(); void login() }} className="flex max-w-sm items-center gap-2">
        <Lock className="h-4 w-4 text-slate-400" />
        <input type="password" value={code} onChange={e => setCode(e.target.value)} placeholder="後台通行碼" className="flex-1 border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-sky-600" aria-label="後台通行碼" />
        <HudButton tone="sky" type="submit">登入</HudButton>
      </form>
      {err && <p className="mt-2 text-sm text-rose-700">{err}</p>}
    </HudPanel>
  )
  return (
    <HudPanel index="A1" title="MAIL QUEUE" sub="紙本寄送清單" footer={<><span>先列印、裝訂，再標記已寄出</span><span className="font-mono-num">{items?.filter(i => !i.sentAt).length ?? 0} PENDING</span></>}>
      {err && <p className="mb-2 text-sm text-rose-700">{err}</p>}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] text-sm">
          <thead><tr className="border-b-2 border-sky-600/30 text-left font-hud text-xs text-sky-700"><th className="py-2">學生</th><th>聯絡</th><th>教材</th><th>代碼</th><th>狀態</th><th /></tr></thead>
          <tbody>
            {(items ?? []).map(i => (
              <tr key={i.id} className="border-b border-dashed border-slate-200">
                <td className="py-2 font-bold">{i.student?.display_name || '同學'}<div className="text-[11px] font-normal text-slate-500">{i.student?.school_id?.replace('|', ' ')}</div></td>
                <td className="text-xs">{i.student?.contact_phone}<div>{i.student?.contact_line && `LINE ${i.student.contact_line}`}</div></td>
                <td>{i.label} · {i.subject} · 第 {i.round} 份</td>
                <td className="font-mono-num text-xs">{i.code}</td>
                <td className="text-xs">{i.sentAt ? `已寄出 ${new Date(i.sentAt).toLocaleDateString('zh-TW')}` : i.printed ? '已排版' : '待排版'}</td>
                <td className="space-x-2 whitespace-nowrap text-right">
                  <Link href={`/workbook/${i.id}/print`} target="_blank" className="inline-flex items-center gap-1 text-xs font-bold text-sky-700"><Printer className="h-3.5 w-3.5" />列印</Link>
                  {!i.sentAt && <button type="button" disabled={!i.printed} onClick={() => sent(i.id)} className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 disabled:opacity-30"><Truck className="h-3.5 w-3.5" />已寄出</button>}
                </td>
              </tr>
            ))}
            {items && !items.length && <tr><td colSpan={6} className="py-6 text-center text-slate-500">目前沒有要寄的教材</td></tr>}
          </tbody>
        </table>
      </div>
    </HudPanel>
  )
}
