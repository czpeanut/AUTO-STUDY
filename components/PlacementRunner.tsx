'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Check, X, ArrowRight, Lock, GitBranch, Printer, Truck } from 'lucide-react'
import MathText from '@/components/MathText'
import { Directive, HudButton, HudCard, HudDivider, HudLabel, HudPanel, Meter, toneOf } from '@/components/hud'
import type { PlacementView } from '@/lib/placement-server'
import { BOOK_NAME } from '@/lib/exam-calendar'
import { autoMath } from '@/lib/mathify'

const LETTERS = ['A', 'B', 'C', 'D', 'E']
const ORDER = { weak: 0, untested: 1, ok: 2 } as const

export default function PlacementRunner({ id }: { id: string }) {
  const [v, setV] = useState<PlacementView | null>(null)
  const [err, setErr] = useState('')
  const [choice, setChoice] = useState<number | null>(null)
  const [graded, setGraded] = useState<{ correct: boolean; answer: number; next: PlacementView } | null>(null)
  const [busy, setBusy] = useState(false)

  const load = useCallback(() => {
    fetch(`/api/placement/${id}`).then(async r => {
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? '讀取失敗')
      setV(j)
    }).catch(e => setErr(e.message))
  }, [id])
  useEffect(load, [load])

  const submit = async () => {
    if (choice === null || !v?.question) return
    setBusy(true)
    try {
      const r = await fetch(`/api/placement/${id}/answer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qid: v.question.qid, choice }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? '送出失敗')
      setGraded({ correct: j.correct, answer: j.answer, next: j.view })
    } catch (e) { setErr(e instanceof Error ? e.message : '送出失敗') }
    setBusy(false)
  }
  const next = () => { if (graded) { setV(graded.next); setGraded(null); setChoice(null) } }

  if (err) return <HudPanel index="02" title="DIAGNOSTIC" sub="弱點檢測"><p className="text-sm text-rose-700">{err}</p><Link href="/" className="mt-3 inline-block text-sm font-bold text-sky-700">回首頁</Link></HudPanel>
  if (!v) return <HudPanel index="02" title="DIAGNOSTIC" sub="弱點檢測"><p className="text-sm text-slate-500">載入中…</p></HudPanel>
  if (v.status === 'done') return <ResultView v={v} onClaimed={setV} />

  const q = v.question!
  const answered = v.progress.answered + (graded ? 1 : 0)
  return (
    <HudPanel
      index="02"
      title="DIAGNOSTIC"
      sub="弱點檢測"
      action={<span className="font-mono-num text-xs font-bold text-slate-600">Q{String(q.index).padStart(2, '0')} / {String(v.progress.max).padStart(2, '0')}</span>}
      footer={<><span>{v.label}</span><span className="font-mono-num">{q.cite}</span></>}
    >
      <div className="mx-auto max-w-3xl space-y-4">
        <Meter pct={(answered / v.progress.max) * 100} tone="sky" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-sky-600 px-2 py-0.5 font-hud text-[11px] font-bold text-white">Q{String(q.index).padStart(2, '0')}</span>
          <span className="font-hud text-[11px] font-bold text-sky-700">{q.unitTitle}</span>
          {q.prereq && <span className="flex items-center gap-1 bg-violet-100 px-2 py-0.5 text-[11px] font-bold text-violet-700"><GitBranch className="h-3 w-3" />前置觀念</span>}
        </div>
        <div className="chamfer-card border border-slate-300 bg-slate-50 p-4 text-[15px] leading-relaxed text-slate-900">
          <MathText>{q.stem}</MathText>
          {q.images.map(src => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={src} src={src} alt="題目附圖" className="mt-3 max-h-64 max-w-full border border-slate-200 bg-white" />
          ))}
        </div>
        <div className="grid gap-2">
          {q.options.map((o, i) => {
            const isAns = graded && graded.answer === i
            const isWrongPick = graded && !graded.correct && choice === i
            const cls = isAns ? 'border-emerald-500 bg-emerald-50' : isWrongPick ? 'border-rose-500 bg-rose-50' : choice === i ? 'border-sky-600 bg-sky-50' : 'border-slate-300 bg-white hover:border-sky-400'
            return (
              <button key={i} type="button" disabled={Boolean(graded)} onClick={() => setChoice(i)}
                className={`chamfer-card flex items-start gap-3 border-2 px-3 py-2.5 text-left text-sm ${cls}`}>
                <span className={`font-hud text-sm font-bold ${choice === i ? 'text-sky-700' : 'text-slate-500'}`}>{LETTERS[i]}</span>
                <span className="flex-1"><MathText>{autoMath(o)}</MathText>
                  {q.optionImages?.[i] && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={q.optionImages[i]!} alt={`選項 ${LETTERS[i]}`} className="mt-1 max-h-32" />
                  )}
                </span>
                {isAns && <Check className="h-4 w-4 text-emerald-600" />}
                {isWrongPick && <X className="h-4 w-4 text-rose-600" />}
              </button>
            )
          })}
        </div>
        <div className="flex items-center justify-between">
          <span className={`text-sm font-bold ${graded ? (graded.correct ? 'text-emerald-700' : 'text-rose-700') : 'text-transparent'}`}>
            {graded ? (graded.correct ? '答對' : `正解 ${LETTERS[graded.answer]}`) : '.'}
          </span>
          {graded
            ? <HudButton tone="sky" onClick={next} className="flex items-center gap-1.5">{graded.next.status === 'done' ? '看結果' : '下一題'}<ArrowRight className="h-3.5 w-3.5" /></HudButton>
            : <HudButton tone="emerald" disabled={choice === null || busy} onClick={submit}>{busy ? '批改中…' : '送出'}</HudButton>}
        </div>
      </div>
    </HudPanel>
  )
}

function ResultView({ v, onClaimed }: { v: PlacementView; onClaimed: (v: PlacementView) => void }) {
  const r = v.result!
  const [form, setForm] = useState({ name: '', phone: '', line: '' })
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const claim = async () => {
    setBusy(true); setErr('')
    const body = Object.fromEntries(Object.entries(form).filter(([, x]) => x.trim()))
    const src = Object.fromEntries(new URLSearchParams(window.location.search))
    try {
      const res = await fetch(`/api/placement/${v.id}/claim`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...body, source: src }) })
      const j = await res.json()
      if (!res.ok) throw new Error(j.error ?? '送出失敗')
      onClaimed(j)
    } catch (e) { setErr(e instanceof Error ? e.message : '送出失敗') }
    setBusy(false)
  }
  const weak = r.skills.filter(s => s.status === 'weak')

  return (
    <HudPanel index="03" title="REPORT" sub="檢測結果" footer={<><span>{v.label}</span><span className="font-mono-num">{r.correct}/{r.tested} CORRECT</span></>}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]">
        <div className="space-y-3">
          <HudLabel code="READINESS">段考準備度</HudLabel>
          <div className={`font-mono-num text-6xl font-bold ${{ emerald: 'text-emerald-600', sky: 'text-sky-600', orange: 'text-orange-600', violet: 'text-violet-600', rose: 'text-rose-600', slate: 'text-slate-600' }[toneOf(r.readiness)]}`}>
            {r.readiness}<span className="text-2xl">%</span>
          </div>
          <Meter pct={r.readiness} />
          <div className="grid grid-cols-2 gap-2 text-center">
            <HudCard tone="rose"><div className="font-mono-num text-2xl font-bold">{r.tested - r.correct}</div><div className="text-[11px] text-slate-500">弱點題型</div></HudCard>
            <HudCard tone="violet"><div className="font-mono-num text-2xl font-bold">{r.gaps.length}</div><div className="text-[11px] text-slate-500">前置缺口</div></HudCard>
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          <HudLabel code={v.claimed ? 'SKILL MAP' : 'WEAK POINTS'} tone="orange">{v.claimed ? '各題型結果' : '要補強的地方'}</HudLabel>
          <div className="grid gap-2 sm:grid-cols-2">
            {(v.claimed ? [...r.skills].sort((a, b) => ORDER[a.status] - ORDER[b.status]) : weak).map(s => (
              <HudCard key={s.skill} tone={s.status === 'ok' ? 'emerald' : s.status === 'weak' ? 'rose' : 'slate'}>
                <div className="text-[11px] text-slate-500">{s.unitTitle}</div>
                <div className="text-sm font-bold text-slate-900">{s.name}</div>
                <div className={`mt-1 text-[11px] font-bold ${s.status === 'ok' ? 'text-emerald-700' : s.status === 'weak' ? 'text-rose-700' : 'text-slate-400'}`}>
                  {s.status === 'ok' ? '已掌握' : s.status === 'weak' ? '待補強' : '未測'}
                </div>
              </HudCard>
            ))}
            {!weak.length && !v.claimed && <p className="text-sm text-emerald-700">這次範圍都答對了</p>}
          </div>

          {v.claimed && r.gaps.length > 0 && (
            <>
              <HudDivider />
              <HudLabel code="PREREQUISITE" tone="violet">之前章節要先補</HudLabel>
              <div className="grid gap-2 sm:grid-cols-2">
                {r.gaps.map(g => (
                  <HudCard key={g.skill} tone="violet">
                    <div className="text-[11px] text-slate-500">{BOOK_NAME[g.book] ?? g.book} · {g.unitTitle}</div>
                    <div className="text-sm font-bold text-slate-900">{g.name}</div>
                  </HudCard>
                ))}
              </div>
            </>
          )}

          {!v.claimed ? (
            <div className="chamfer-card space-y-3 border-2 border-sky-600/40 bg-sky-50/60 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><Lock className="h-4 w-4 text-sky-600" />完整報告與專屬學習計畫</div>
              <div className="grid gap-2 sm:grid-cols-3">
                <input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="稱呼（選填）" className="border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600" />
                <input value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })} placeholder="手機 09xxxxxxxx" inputMode="numeric" className="border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600" />
                <input value={form.line} onChange={e => setForm({ ...form, line: e.target.value })} placeholder="或 LINE ID" className="border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-sky-600" />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] text-rose-700">{err}</span>
                <HudButton tone="sky" disabled={busy || !(form.phone.trim() || form.line.trim())} onClick={claim}>{busy ? '送出中…' : '看完整報告'}</HudButton>
              </div>
            </div>
          ) : (
            <MakeWorkbook placementId={v.id} />
          )}
        </div>
      </div>
    </HudPanel>
  )
}

function MakeWorkbook({ placementId }: { placementId: string }) {
  const router = useRouter()
  const [busy, setBusy] = useState<'' | 'self_print' | 'mail'>('')
  const [err, setErr] = useState('')
  const make = async (delivery: 'self_print' | 'mail') => {
    setBusy(delivery); setErr('')
    try {
      const r = await fetch('/api/workbooks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ placementId, delivery }) })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? '產生失敗')
      router.push(`/workbook/${j.id}`)
    } catch (e) { setErr(e instanceof Error ? e.message : '產生失敗'); setBusy('') }
  }
  return (
    <Directive action={
      <div className="flex flex-wrap gap-2">
        <HudButton tone="orange" disabled={Boolean(busy)} onClick={() => make('self_print')} className="flex items-center gap-1.5"><Printer className="h-3.5 w-3.5" />{busy === 'self_print' ? '產生中…' : '自己列印'}</HudButton>
        <HudButton tone="slate" disabled={Boolean(busy)} onClick={() => make('mail')} className="flex items-center gap-1.5"><Truck className="h-3.5 w-3.5" />{busy === 'mail' ? '產生中…' : '寄紙本給我'}</HudButton>
      </div>
    }>
      {err || '下一步：產生專屬教材'}
    </Directive>
  )
}
