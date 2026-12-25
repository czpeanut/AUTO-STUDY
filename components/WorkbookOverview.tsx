'use client'

import { useCallback, useEffect, useState } from 'react'
import Link from 'next/link'
import { Printer, Truck, GitBranch, Target, Radio, Check, X, Minus, PlayCircle, BookOpen } from 'lucide-react'
import { HudButton, HudCard, HudDivider, HudLabel, HudPanel } from '@/components/hud'
import WorkbookScan from '@/components/WorkbookScan'
import MathText from '@/components/Tex'
import { clipMath } from '@/lib/mathify'
import { BOOK_NAME } from '@/lib/exam-calendar'
import { LETTERS } from '@/lib/workbook'
import { browserDb } from '@/lib/supabase-browser'
import type { WorkbookView } from '@/lib/workbook-server'

const STATUS: Record<string, string> = { draft: '待排版', ready: '可列印', sent: '已寄出', grading: '批改中', graded: '已批改' }
const NEXT_TONE: Record<string, string> = {
  prereq_review: 'border-l-violet-600 bg-violet-50/70', online_lesson: 'border-l-orange-600 bg-orange-50/70',
  workbook_section: 'border-l-sky-600 bg-sky-50/70', retake: 'border-l-emerald-600 bg-emerald-50/70',
}
const NEXT_TAG: Record<string, string> = { prereq_review: '先補前置', online_lesson: '看講解', workbook_section: '下一節', retake: '重測' }

type Sec = WorkbookView['sections'][number]

export default function WorkbookOverview({ id }: { id: string }) {
  const [wb, setWb] = useState<WorkbookView | null>(null)
  const [err, setErr] = useState('')
  const [live, setLive] = useState(false)

  const load = useCallback(() => {
    fetch(`/api/workbooks/${id}`).then(async r => {
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? '讀取失敗')
      setWb(j)
    }).catch(e => setErr(e.message))
  }, [id])
  useEffect(load, [load])

  // Realtime：伺服器批改完送 refresh（別台裝置拍照也會即時更新）
  const feed = wb?.feed
  useEffect(() => {
    const sb = browserDb()
    if (!sb || !feed) return
    const ch = sb.channel(feed).on('broadcast', { event: 'refresh' }, () => load()).subscribe(s => setLive(s === 'SUBSCRIBED'))
    return () => { void sb.removeChannel(ch) }
  }, [feed, load])

  if (err) return <HudPanel index="04" title="WORKBOOK" sub="專屬教材"><p className="text-sm text-rose-700">{err}</p></HudPanel>
  if (!wb) return <HudPanel index="04" title="WORKBOOK" sub="專屬教材"><p className="text-sm text-slate-500">載入中…</p></HudPanel>
  const pre = wb.sections.filter(s => s.kind === 'prereq')
  const core = wb.sections.filter(s => s.kind === 'core')
  const done = wb.sections.filter(s => s.result)

  return (
    <div className="space-y-5">
      {wb.next.length > 0 && (
        <HudPanel index="05" title="NEXT" sub="下一步" action={live ? <span className="flex items-center gap-1 font-hud text-[11px] font-bold text-emerald-700"><Radio className="h-3.5 w-3.5" />LIVE</span> : undefined}>
          <div className="grid gap-2 md:grid-cols-2">
            {wb.next.map((n, i) => (
              <NextCard key={n.id} n={n} i={i} wbId={id} />
            ))}
          </div>
        </HudPanel>
      )}

      <HudPanel
        index="04" title="WORKBOOK" sub="專屬教材"
        action={<span className="border border-sky-600/40 bg-sky-50 px-2.5 py-1 font-hud text-xs font-bold text-sky-700">{STATUS[wb.status] ?? wb.status}</span>}
        footer={<><span>{wb.label} · 第 {wb.round} 份</span><span className="font-mono-num">{done.length}/{wb.sections.length} GRADED · CODE {wb.code}</span></>}
      >
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]">
          <div className="space-y-3">
            <div className="text-lg font-bold text-slate-900">{wb.name}的{wb.subject}專屬教材</div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <HudCard tone="violet"><div className="font-mono-num text-xl font-bold">{pre.length}</div><div className="text-[10px] text-slate-500">前置補強</div></HudCard>
              <HudCard tone="sky"><div className="font-mono-num text-xl font-bold">{core.length}</div><div className="text-[10px] text-slate-500">段考重點</div></HudCard>
              <HudCard tone="emerald"><div className="font-mono-num text-xl font-bold">{done.filter(s => s.result!.status === 'correct').length}</div><div className="text-[10px] text-slate-500">答對</div></HudCard>
            </div>
            <Link href={`/workbook/${id}/print`} className="block">
              <HudButton tone="sky" className="flex w-full items-center justify-center gap-1.5 py-2"><Printer className="h-4 w-4" />列印／下載 PDF</HudButton>
            </Link>
            {wb.hasLayout
              ? <WorkbookScan id={id} onDone={load} />
              : <p className="text-[11px] text-slate-500">先開一次列印頁，才能拍照批改</p>}
            <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
              {wb.delivery === 'mail' ? <><Truck className="h-3.5 w-3.5" />館方印好寄出</> : <><Printer className="h-3.5 w-3.5" />自己列印（A4、不要縮放）</>}
            </div>
          </div>
          <div className="min-w-0 space-y-3">
            {pre.length > 0 && (
              <>
                <HudLabel code="PART A" tone="violet"><GitBranch className="mr-1 inline h-3 w-3" />前置補強</HudLabel>
                <div className="grid gap-2 sm:grid-cols-2">{pre.map(s => <SectionCard key={s.no} s={s} wbId={id} onChange={load} />)}</div>
                <HudDivider />
              </>
            )}
            <HudLabel code={pre.length ? 'PART B' : 'PART A'}><Target className="mr-1 inline h-3 w-3" />段考重點</HudLabel>
            <div className="grid gap-2 sm:grid-cols-2">{core.map(s => <SectionCard key={s.no} s={s} wbId={id} onChange={load} />)}</div>
          </div>
        </div>
      </HudPanel>
    </div>
  )
}

function SectionCard({ s, wbId, onChange }: { s: Sec; wbId: string; onChange: () => void }) {
  const r = s.result
  const [edit, setEdit] = useState(false)
  const tone = !r ? (s.kind === 'prereq' ? 'violet' : 'sky') : r.status === 'correct' ? 'emerald' : r.status === 'wrong' ? 'rose' : 'slate'
  const step = r?.firstWrongStep ? s.key.guide[r.firstWrongStep - 1] : undefined
  const set = async (chosen: number | null) => {
    await fetch(`/api/workbooks/${wbId}/answer`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ no: s.key.no, chosen }) })
    setEdit(false); onChange()
  }
  return (
    <HudCard tone={tone}>
      <div className="flex items-center justify-between text-[11px] text-slate-500">
        <span>{BOOK_NAME[s.book] ?? s.book} · {s.unitTitle}</span>
        <button type="button" onClick={() => setEdit(e => !e)} className="font-mono-num hover:text-sky-700" title="手動輸入答案">Q{String(s.key.no).padStart(2, '0')}</button>
      </div>
      <div className="text-sm font-bold text-slate-900">{s.name}</div>
      {!r && s.reason && <div className="mt-0.5 text-[11px] text-slate-500">{s.reason}</div>}
      {r && (
        <div className="mt-1 space-y-0.5 text-[11px]">
          <div className={`flex items-center gap-1 font-bold ${r.status === 'correct' ? 'text-emerald-700' : r.status === 'wrong' ? 'text-rose-700' : 'text-slate-500'}`}>
            {r.status === 'correct' ? <Check className="h-3.5 w-3.5" /> : r.status === 'wrong' ? <X className="h-3.5 w-3.5" /> : <Minus className="h-3.5 w-3.5" />}
            {r.status === 'blank' ? '沒有作答' : `選 ${r.chosen != null ? LETTERS[r.chosen] : '?'}${r.status === 'wrong' && s.key.answer != null ? `・正解 ${LETTERS[s.key.answer]}` : ''}`}
            {r.source === 'manual' && <span className="font-normal text-slate-400">（手動）</span>}
          </div>
          {step && <div className="text-slate-600">卡在 {'①②③④'[r.firstWrongStep! - 1]} {step.label}{r.errorType === 'careless' ? '（粗心）' : ''}</div>}
          {r.note && r.status !== 'correct' && <div className="text-slate-500"><MathText>{clipMath(r.note, 40)}</MathText></div>}
          {r.prereq && step?.prereqLabel && <div className="font-bold text-violet-700">↺ 前置缺口：{step.prereqLabel}</div>}
        </div>
      )}
      <Link href={`/lesson/${wbId}/${s.key.no}?mode=concept`} className="mr-3 mt-1.5 inline-flex items-center gap-1 font-hud text-[10px] font-bold tracking-wider text-violet-700 hover:text-violet-900"><BookOpen className="h-3.5 w-3.5" />觀念課</Link>
      <Link href={`/lesson/${wbId}/${s.key.no}`} className="mt-1.5 inline-flex items-center gap-1 font-hud text-[10px] font-bold tracking-wider text-sky-700 hover:text-sky-900"><PlayCircle className="h-3.5 w-3.5" />沂彥講解</Link>
      {edit && (
        <div className="mt-2 flex flex-wrap gap-1">
          {s.key.options.map((_, i) => (
            <button key={i} type="button" onClick={() => set(i)} className={`border px-2 py-0.5 text-xs font-bold ${r?.chosen === i ? 'border-sky-700 bg-sky-600 text-white' : 'border-slate-300 bg-white'}`}>{LETTERS[i]}</button>
          ))}
          <button type="button" onClick={() => set(null)} className="border border-slate-300 bg-white px-2 py-0.5 text-xs">空白</button>
        </div>
      )}
    </HudCard>
  )
}

function NextCard({ n, i, wbId }: { n: WorkbookView['next'][number]; i: number; wbId: string }) {
  const section = Number(n.target.section)
  const href = n.kind === 'prereq_review' ? `/lesson/${wbId}/${section}?mode=prereq` : n.kind === 'online_lesson' ? `/lesson/${wbId}/${section}` : n.kind === 'retake' ? '/' : null
  const body = (
    <div className={`chamfer-card animate-hud h-full border border-l-4 border-slate-300 px-3 py-2 ${NEXT_TONE[n.kind] ?? ''} ${href ? 'transition hover:translate-x-0.5' : ''}`}>
      <div className="flex items-center gap-2">
        <span className="font-mono-num text-[11px] font-bold text-slate-400">{String(i + 1).padStart(2, '0')}</span>
        <span className="bg-slate-900 px-1.5 py-0.5 font-hud text-[10px] font-bold text-white">{NEXT_TAG[n.kind] ?? n.kind}</span>
        {href && <span className="ml-auto flex items-center gap-1 font-hud text-[10px] font-bold text-sky-700"><PlayCircle className="h-3.5 w-3.5" />{n.kind === 'retake' ? 'GO' : 'PLAY'}</span>}
      </div>
      <div className="mt-1 text-sm font-bold text-slate-900">{n.reason}</div>
    </div>
  )
  return href ? <Link href={href} className="block">{body}</Link> : body
}
