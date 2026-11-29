'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { BookOpen, PlayCircle, ScanLine, GitBranch } from 'lucide-react'
import { HudButton, HudCard, HudLabel, HudPanel, Meter, toneOf } from '@/components/hud'
import type { MeView } from '@/lib/me-server'
import { GRADE_NAME } from '@/lib/exam-calendar'

const STATUS: Record<string, string> = { draft: '待排版', ready: '可列印', sent: '已寄出', grading: '批改中', graded: '已批改' }
const TAG: Record<string, string> = { prereq_review: '先補前置', online_lesson: '看講解', workbook_section: '下一節', retake: '重測' }

function nextHref(n: MeView['students'][number]['next'][number]) {
  const wb = String(n.target.workbookId ?? ''), sec = Number(n.target.section)
  if (n.kind === 'prereq_review') return `/lesson/${wb}/${sec}?mode=prereq`
  if (n.kind === 'online_lesson') return `/lesson/${wb}/${sec}`
  if (n.kind === 'retake') return '/'
  return `/workbook/${wb}`
}

export default function MeDashboard() {
  const [me, setMe] = useState<MeView | null>(null)
  useEffect(() => { fetch('/api/me').then(r => r.json()).then(setMe).catch(() => setMe({ students: [] })) }, [])
  if (!me) return <HudPanel index="00" title="MY PLAN" sub="我的學習計畫"><p className="text-sm text-slate-500">載入中…</p></HudPanel>
  if (!me.students.length) return (
    <HudPanel index="00" title="MY PLAN" sub="我的學習計畫">
      <p className="text-sm text-slate-600">還沒有檢測紀錄。</p>
      <Link href="/" className="mt-3 inline-block"><HudButton tone="orange" className="flex items-center gap-1.5"><ScanLine className="h-3.5 w-3.5" />開始檢測</HudButton></Link>
    </HudPanel>
  )
  return (
    <div className="space-y-5">
      {me.students.map(s => (
        <HudPanel key={s.id} index="00" title="MY PLAN" sub={`${s.name}的學習計畫`}
          footer={<><span>{s.school ?? ''}{s.grade ? ` · ${GRADE_NAME[s.grade] ?? `${s.grade} 年級`}` : ''}</span><span className="font-mono-num">{s.workbooks.length} WORKBOOKS</span></>}>
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[1fr_1fr]">
            <div className="space-y-3">
              <HudLabel code="NEXT" tone="orange">下一步</HudLabel>
              {s.next.length ? (
                <div className="space-y-2">
                  {s.next.map(n => (
                    <Link key={n.id} href={nextHref(n)} className="block">
                      <HudCard tone={n.kind === 'prereq_review' ? 'violet' : n.kind === 'online_lesson' ? 'orange' : n.kind === 'retake' ? 'emerald' : 'sky'} className="transition hover:translate-x-0.5">
                        <div className="flex items-center gap-2">
                          <span className="bg-slate-900 px-1.5 py-0.5 font-hud text-[10px] font-bold text-white">{TAG[n.kind] ?? n.kind}</span>
                          {n.workbook && <span className="truncate text-[11px] text-slate-500">{n.workbook}</span>}
                          <PlayCircle className="ml-auto h-4 w-4 text-sky-700" />
                        </div>
                        <div className="mt-1 text-sm font-bold text-slate-900">{n.reason}</div>
                      </HudCard>
                    </Link>
                  ))}
                </div>
              ) : <p className="text-sm text-slate-500">先產生並寫完專屬教材，拍照批改後這裡會告訴你下一步。</p>}

              <HudLabel code="WORKBOOKS">專屬教材</HudLabel>
              <div className="space-y-2">
                {s.workbooks.map(w => (
                  <Link key={w.id} href={`/workbook/${w.id}`} className="block">
                    <HudCard tone={w.status === 'graded' ? 'emerald' : 'sky'} className="transition hover:translate-x-0.5">
                      <div className="flex items-center justify-between text-[11px] text-slate-500">
                        <span>{w.label} · 第 {w.round} 份</span><span>{STATUS[w.status] ?? w.status}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm font-bold text-slate-900"><BookOpen className="h-4 w-4 text-sky-700" />{w.subject}專屬教材</div>
                      <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><Meter pct={w.total ? (w.graded / w.total) * 100 : 0} tone="sky" /></div><span className="font-mono-num text-[11px] text-slate-500">{w.graded}/{w.total}</span></div>
                    </HudCard>
                  </Link>
                ))}
                {!s.workbooks.length && <p className="text-sm text-slate-500">還沒有教材，檢測完按「自己列印」或「寄紙本給我」。</p>}
              </div>
            </div>

            <div className="space-y-3">
              <HudLabel code="WEAK SKILLS" tone="orange">最需要加強</HudLabel>
              <div className="grid gap-2 sm:grid-cols-2">
                {s.weak.map(k => (
                  <HudCard key={k.skill} tone={toneOf(k.mastery)}>
                    <div className="text-[11px] text-slate-500">{k.label}</div>
                    <div className="text-sm font-bold text-slate-900">{k.name}</div>
                    <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><Meter pct={k.mastery} /></div><span className="font-mono-num text-[11px]">{k.mastery}%</span></div>
                  </HudCard>
                ))}
                {!s.weak.length && <p className="text-sm text-emerald-700">目前沒有明顯弱點</p>}
              </div>
              {s.gaps.length > 0 && (
                <>
                  <HudLabel code="PREREQUISITE" tone="violet"><GitBranch className="mr-1 inline h-3 w-3" />之前章節要補</HudLabel>
                  <div className="flex flex-wrap gap-1.5">
                    {s.gaps.map(g => <span key={g.skill} className="border border-violet-300 bg-violet-50 px-2 py-1 text-[11px] font-bold text-violet-800">{g.label}{g.status === 'scheduled' ? '（已排進教材）' : ''}</span>)}
                  </div>
                </>
              )}
              <HudLabel code="DIAGNOSTICS">檢測紀錄</HudLabel>
              <div className="space-y-1.5">
                {s.placements.map(p => (
                  <Link key={p.id} href={`/test/${p.id}`} className="flex items-center gap-3 border-b border-dashed border-slate-200 pb-1.5 text-sm hover:text-sky-700">
                    <span className="flex-1">{p.label} · {p.subject}</span>
                    <span className="font-mono-num text-xs text-slate-500">{new Date(p.at).toLocaleDateString('zh-TW')}</span>
                    {p.readiness != null && <span className="w-12 text-right font-mono-num font-bold">{p.readiness}%</span>}
                  </Link>
                ))}
              </div>
              <Link href="/" className="inline-block"><HudButton tone="orange" className="flex items-center gap-1.5"><ScanLine className="h-3.5 w-3.5" />再測一次</HudButton></Link>
            </div>
          </div>
        </HudPanel>
      ))}
    </div>
  )
}
