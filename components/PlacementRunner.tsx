'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Check, X, ArrowRight, Lock, GitBranch, Printer, Truck } from 'lucide-react'
import MathText from '@/components/MathText'
import { Directive, HudButton, HudCard, HudDivider, HudLabel, HudPanel, Meter, toneOf } from '@/components/hud'
import type { PlacementView } from '@/lib/placement-server'
import { BOOK_NAME } from '@/lib/exam-calendar'
import { autoMath } from '@/lib/mathify'
import type { NodeResult, NodeState } from '@/lib/diagnosis'

const LETTERS = ['A', 'B', 'C', 'D', 'E']
const ORDER = { weak: 0, untested: 1, ok: 2 } as const

type Graded = { correct: boolean | null; answer: number; followup: string[] | null; next: PlacementView }
const STATE_STYLE: Record<NodeState, { cls: string; label: string }> = {
  mastered: { cls: 'bg-emerald-500 text-white', label: '已掌握' },
  fragile: { cls: 'bg-amber-300 text-amber-950', label: '不穩' },
  unsure: { cls: 'bg-slate-200 text-slate-600', label: '待確認' },
  untested: { cls: 'bg-slate-100 text-slate-400', label: '未測' },
  gap: { cls: 'bg-rose-500 text-white', label: '不會' },
  misconception: { cls: 'bg-violet-600 text-white', label: '迷思' },
}
const TIER = { 1: '基礎', 2: '標準', 3: '進階' } as const

export default function PlacementRunner({ id }: { id: string }) {
  const [v, setV] = useState<PlacementView | null>(null)
  const [err, setErr] = useState('')
  const [choice, setChoice] = useState<number | null>(null)
  const [graded, setGraded] = useState<Graded | null>(null)
  const [tag, setTag] = useState('')
  const [busy, setBusy] = useState(false)
  const shownAt = useRef(0)

  const load = useCallback(() => {
    fetch(`/api/placement/${id}`).then(async r => {
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? '讀取失敗')
      setV(j)
    }).catch(e => setErr(e.message))
  }, [id])
  useEffect(load, [load])
  const qid = v?.question?.qid
  useEffect(() => { shownAt.current = Date.now() }, [qid])

  const submit = async (confidence: 'sure' | 'unsure' | 'skip') => {
    if (!v?.question || (confidence !== 'skip' && choice === null)) return
    setBusy(true)
    try {
      const r = await fetch(`/api/placement/${id}/answer`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ qid: v.question.qid, choice: confidence === 'skip' ? null : choice, confidence, ms: Date.now() - shownAt.current }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? '送出失敗')
      if (confidence === 'skip') setChoice(null)
      setGraded({ correct: j.correct, answer: j.answer, followup: j.followup, next: j.view })
    } catch (e) { setErr(e instanceof Error ? e.message : '送出失敗') }
    setBusy(false)
  }
  const pickTag = (t: string) => {
    if (!v?.question) return
    setTag(t)
    fetch(`/api/placement/${id}/tag`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ qid: v.question.qid, tag: t }) }).catch(() => {})
  }
  const next = () => { if (graded) { setV(graded.next); setGraded(null); setChoice(null); setTag('') } }

  if (err) return <HudPanel index="02" title="DIAGNOSTIC" sub="弱點檢測"><p className="text-sm text-rose-700">{err}</p><Link href="/" className="mt-3 inline-block text-sm font-bold text-sky-700">回首頁</Link></HudPanel>
  if (!v) return <HudPanel index="02" title="DIAGNOSTIC" sub="弱點檢測"><p className="text-sm text-slate-500">載入中…</p></HudPanel>
  if (v.status === 'done') return <ResultView v={v} onClaimed={setV} />
  if (!v.question) return <HudPanel index="02" title="DIAGNOSTIC" sub="弱點檢測"><p className="text-sm text-slate-600">檢測方式已更新，請重新開始。</p><Link href="/" className="mt-3 inline-block text-sm font-bold text-sky-700">回首頁</Link></HudPanel>

  const q = v.question
  const answered = v.progress.answered + (graded ? 1 : 0)
  return (
    <HudPanel
      index="02"
      title="DIAGNOSTIC"
      sub="弱點檢測"
      action={<span className="font-mono-num text-xs font-bold text-slate-600">Q{String(q.index).padStart(2, '0')} / ≤{String(v.progress.max).padStart(2, '0')}</span>}
      footer={<><span>{v.label}</span><span className="font-mono-num">{q.cite}</span></>}
    >
      <div className="mx-auto max-w-3xl space-y-4">
        {v.mode && (
          <div className="flex flex-wrap items-baseline gap-x-2 text-[11px]">
            <span className="bg-slate-800 px-2 py-0.5 font-hud font-bold text-white">{v.mode.label}</span>
            <span className="text-slate-500">{v.mode.goal}</span>
          </div>
        )}
        <Meter pct={(answered / v.progress.max) * 100} tone="sky" />
        <div className="flex flex-wrap items-center gap-2">
          <span className="bg-sky-600 px-2 py-0.5 font-hud text-[11px] font-bold text-white">Q{String(q.index).padStart(2, '0')}</span>
          <span className="font-hud text-[11px] font-bold text-sky-700">{q.unitTitle}</span>
          <span className="border border-slate-300 px-1.5 py-0.5 text-[10px] font-bold text-slate-500">{q.stage === 1 ? '定位' : '追蹤'} · {TIER[q.tier]}</span>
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
            const isWrongPick = graded && graded.correct === false && choice === i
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
        {graded?.followup && (
          <div className="chamfer-card space-y-2 border border-violet-300 bg-violet-50 p-3">
            <div className="text-xs font-bold text-violet-800">你剛剛是怎麼想的？</div>
            <div className="flex flex-wrap gap-1.5">
              {graded.followup.map(t => (
                <button key={t} type="button" onClick={() => pickTag(t)}
                  className={`border px-2 py-1 text-xs font-bold ${tag === t ? 'border-violet-600 bg-violet-600 text-white' : 'border-violet-300 bg-white text-violet-800 hover:border-violet-500'}`}>{t}</button>
              ))}
            </div>
          </div>
        )}
        {graded ? (
          <div className="flex items-center justify-between">
            <span className={`text-sm font-bold ${graded.correct ? 'text-emerald-700' : graded.correct === false ? 'text-rose-700' : 'text-slate-600'}`}>
              {graded.correct ? '答對' : `正解 ${LETTERS[graded.answer]}`}
            </span>
            <HudButton tone="sky" onClick={next} className="flex items-center gap-1.5">{graded.next.status === 'done' ? '看結果' : '下一題'}<ArrowRight className="h-3.5 w-3.5" /></HudButton>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" disabled={busy} onClick={() => submit('skip')} className="text-xs font-bold text-slate-500 underline-offset-2 hover:underline">不會／還沒教</button>
            <div className="flex gap-2">
              <HudButton tone="slate" disabled={choice === null || busy} onClick={() => submit('unsure')}>有點猶豫</HudButton>
              <HudButton tone="emerald" disabled={choice === null || busy} onClick={() => submit('sure')}>{busy ? '批改中…' : '確定'}</HudButton>
            </div>
          </div>
        )}
      </div>
    </HudPanel>
  )
}

/** 健康地圖：每個單元一列，基礎／標準／進階三格 */
function HealthMap({ nodes }: { nodes: NodeResult[] }) {
  const units = new Map<string, NodeResult[]>()
  for (const n of nodes) units.set(`${n.book}:${n.unit}`, [...(units.get(`${n.book}:${n.unit}`) ?? []), n])
  const rows = [...units.values()].sort((a, b) => a[0].depth - b[0].depth || b[0].book.localeCompare(a[0].book) || a[0].unit.localeCompare(b[0].unit, 'en', { numeric: true }))
  return (
    <div className="space-y-1">
      <div className="grid grid-cols-[1fr_repeat(3,56px)] gap-1 text-center text-[10px] font-bold text-slate-400"><span /><span>基礎</span><span>標準</span><span>進階</span></div>
      {rows.map(ns => (
        <div key={`${ns[0].book}:${ns[0].unit}`} className="grid grid-cols-[1fr_repeat(3,56px)] items-center gap-1">
          <div className="truncate text-xs text-slate-700">{ns[0].depth > 0 && <span className="mr-1 text-[10px] font-bold text-violet-600">{BOOK_NAME[ns[0].book] ?? ns[0].book}</span>}{ns[0].unitTitle}</div>
          {([1, 2, 3] as const).map(t => {
            const n = ns.find(x => x.tier === t)
            if (!n) return <span key={t} />
            const st = STATE_STYLE[n.state]
            return <span key={t} title={`${n.name}：${Math.round(n.p * 100)}%`} className={`py-1 text-center text-[10px] font-bold ${st.cls}`}>{st.label}</span>
          })}
        </div>
      ))}
    </div>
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
  const d = r.diag
  const byId = new Map(d?.nodes.map(n => [n.id, n]) ?? [])
  const top = d ? d.priorities.map(x => byId.get(x)).filter((n): n is NodeResult => Boolean(n)) : []

  return (
    <HudPanel index="03" title="REPORT" sub="檢測結果" footer={<><span>{v.label}</span><span className="font-mono-num">{r.correct}/{r.tested} CORRECT</span></>}>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[260px_1fr]">
        <div className="space-y-3">
          <HudLabel code="READINESS">段考準備度</HudLabel>
          <div className={`font-mono-num text-6xl font-bold ${{ emerald: 'text-emerald-600', sky: 'text-sky-600', orange: 'text-orange-600', violet: 'text-violet-600', rose: 'text-rose-600', slate: 'text-slate-600' }[toneOf(r.readiness)]}`}>
            {r.readiness}<span className="text-2xl">%</span>
          </div>
          <Meter pct={r.readiness} />
          {d && (
            <div className="space-y-1 text-[11px] text-slate-600">
              <div>預估段考等級 <span className="font-mono-num text-sm font-bold text-slate-900">{d.band}</span><span className="ml-1 text-slate-400">（參考）</span></div>
              {r.routing && <div>{r.routing.label}：{r.routing.goal}</div>}
              <div>{d.items} 題{d.rapidGuess > 0 && <span className="text-orange-700"> · {d.rapidGuess} 題太快（不採計）</span>}{d.fluency < 0.7 && <span className="text-orange-700"> · 作答偏慢</span>}</div>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2 text-center">
            <HudCard tone="rose"><div className="font-mono-num text-2xl font-bold">{d ? d.nodes.filter(n => n.depth === 0 && n.state !== 'mastered').length : r.tested - r.correct}</div><div className="text-[11px] text-slate-500">{d ? '待補觀念' : '弱點題型'}</div></HudCard>
            <HudCard tone="violet"><div className="font-mono-num text-2xl font-bold">{r.gaps.length}</div><div className="text-[11px] text-slate-500">前置缺口</div></HudCard>
          </div>
        </div>

        <div className="min-w-0 space-y-3">
          {d && top.length > 0 && (
            <>
              <HudLabel code="PRIORITY" tone="orange">最該先補</HudLabel>
              <div className="grid gap-2 sm:grid-cols-3">
                {top.map((n, i) => (
                  <HudCard key={n.id} tone={n.state === 'misconception' ? 'violet' : 'rose'}>
                    <div className="font-mono-num text-[10px] font-bold text-slate-400">#{i + 1} · {TIER[n.tier]}</div>
                    <div className="text-[11px] text-slate-500">{n.unitTitle}</div>
                    <div className="text-sm font-bold text-slate-900">{n.name}</div>
                    <div className="mt-1 text-[11px] font-bold text-slate-600">{STATE_STYLE[n.state].label}{n.misconception ? `：${n.misconception}` : ''}</div>
                  </HudCard>
                ))}
              </div>
            </>
          )}
          {d && v.claimed ? (
            <>
              <HudLabel code="HEALTH MAP" tone="sky">觀念健康地圖</HudLabel>
              <HealthMap nodes={d.nodes.filter(n => n.depth === 0 || n.asked > 0 || d.deferred.includes(n.id))} />
              {d.deferred.length > 0 && (
                <div className="chamfer-card border border-violet-300 bg-violet-50 p-3 text-xs text-violet-900">
                  <div className="mb-1 font-bold">考後修復清單（這次先不追）</div>
                  {d.deferred.map(x => byId.get(x)).filter(Boolean).map(n => <div key={n!.id}>{BOOK_NAME[n!.book] ?? n!.book} · {n!.unitTitle} · {n!.name}</div>)}
                </div>
              )}
            </>
          ) : d ? null : (<>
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
          </>)}
          {d && !top.length && !v.claimed && <p className="text-sm text-emerald-700">這次範圍都掌握了</p>}

          {v.claimed && !d && r.gaps.length > 0 && (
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
