'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Printer, Truck, GitBranch, Target } from 'lucide-react'
import { HudButton, HudCard, HudDivider, HudLabel, HudPanel } from '@/components/hud'
import { BOOK_NAME } from '@/lib/exam-calendar'
import type { WorkbookView } from '@/lib/workbook-server'

const STATUS: Record<string, string> = { draft: '待排版', ready: '可列印', sent: '已寄出', grading: '批改中', graded: '已批改' }

export default function WorkbookOverview({ id }: { id: string }) {
  const [wb, setWb] = useState<WorkbookView | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    fetch(`/api/workbooks/${id}`).then(async r => {
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? '讀取失敗')
      setWb(j)
    }).catch(e => setErr(e.message))
  }, [id])

  if (err) return <HudPanel index="04" title="WORKBOOK" sub="專屬教材"><p className="text-sm text-rose-700">{err}</p></HudPanel>
  if (!wb) return <HudPanel index="04" title="WORKBOOK" sub="專屬教材"><p className="text-sm text-slate-500">載入中…</p></HudPanel>
  const pre = wb.sections.filter(s => s.kind === 'prereq')
  const core = wb.sections.filter(s => s.kind === 'core')
  const Card = ({ s }: { s: WorkbookView['sections'][number] }) => (
    <HudCard tone={s.kind === 'prereq' ? 'violet' : 'sky'}>
      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>{BOOK_NAME[s.book] ?? s.book} · {s.unitTitle}</span>
        <span className="font-mono-num">Q{String(s.key.no).padStart(2, '0')}</span>
      </div>
      <div className="text-sm font-bold text-slate-900">{s.name}</div>
      {s.reason && <div className="mt-0.5 text-[11px] text-slate-500">{s.reason}</div>}
    </HudCard>
  )
  return (
    <HudPanel
      index="04" title="WORKBOOK" sub="專屬教材"
      action={<span className="border border-sky-600/40 bg-sky-50 px-2.5 py-1 font-hud text-xs font-bold text-sky-700">{STATUS[wb.status] ?? wb.status}</span>}
      footer={<><span>{wb.label} · 第 {wb.round} 份</span><span className="font-mono-num">CODE {wb.code}</span></>}
    >
      <div className="grid gap-5 lg:grid-cols-[260px_1fr]">
        <div className="space-y-3">
          <div className="text-lg font-bold text-slate-900">{wb.name}的{wb.subject}專屬教材</div>
          <div className="grid grid-cols-2 gap-2 text-center">
            <HudCard tone="violet"><div className="font-mono-num text-2xl font-bold">{pre.length}</div><div className="text-[11px] text-slate-500">前置補強</div></HudCard>
            <HudCard tone="sky"><div className="font-mono-num text-2xl font-bold">{core.length}</div><div className="text-[11px] text-slate-500">段考重點</div></HudCard>
          </div>
          <Link href={`/workbook/${id}/print`} className="block">
            <HudButton tone="sky" className="flex w-full items-center justify-center gap-1.5 py-2"><Printer className="h-4 w-4" />列印／下載 PDF</HudButton>
          </Link>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            {wb.delivery === 'mail' ? <><Truck className="h-3.5 w-3.5" />館方印好寄出</> : <><Printer className="h-3.5 w-3.5" />自己列印（A4、不要縮放）</>}
          </div>
        </div>
        <div className="min-w-0 space-y-3">
          {pre.length > 0 && (
            <>
              <HudLabel code="PART A" tone="violet"><GitBranch className="mr-1 inline h-3 w-3" />前置補強</HudLabel>
              <div className="grid gap-2 sm:grid-cols-2">{pre.map(s => <Card key={s.no} s={s} />)}</div>
              <HudDivider />
            </>
          )}
          <HudLabel code={pre.length ? 'PART B' : 'PART A'}><Target className="mr-1 inline h-3 w-3" />段考重點</HudLabel>
          <div className="grid gap-2 sm:grid-cols-2">{core.map(s => <Card key={s.no} s={s} />)}</div>
        </div>
      </div>
    </HudPanel>
  )
}
