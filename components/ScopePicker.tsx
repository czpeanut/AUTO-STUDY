'use client'

import { useEffect, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Search, MapPin, CalendarClock, ScanLine } from 'lucide-react'
import { Directive, HudButton, HudCard, HudDivider, HudLabel, HudPanel, Meter, Segment, toneOf } from '@/components/hud'

type School = { id: string; city: string; short: string; name: string; papers: number }
type Unit = { id: string; title: string; share: number }
type Result = { basis: 'school' | 'city' | 'all'; docs: number; publisher: string | null; units: Unit[]; suggested: string[]; reason: string }
type ScopeResp = {
  exam: { grade: number; semester: number; seq: number; label: string; count: number; auto: string | null }
  school: { id: string; name: string } | null
  results: Record<string, Result>
}

const GRADES = [{ value: 7, label: '國一' }, { value: 8, label: '國二' }, { value: 9, label: '國三' }]
const BASIS = { school: '同校歷屆', city: '同縣市', all: '全台' } as const
const unitCode = (id: string) => id.split('/').pop() ?? id

export default function ScopePicker() {
  const [grade, setGrade] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [options, setOptions] = useState<School[]>([])
  const [school, setSchool] = useState<School | null>(null)
  const [exam, setExam] = useState<{ semester: number; seq: number } | null>(null)
  const [data, setData] = useState<ScopeResp | null>(null)
  const [subject, setSubject] = useState('數學')
  const [picked, setPicked] = useState<Record<string, Set<string>>>({})
  const [starting, setStarting] = useState(false)
  const [band, setBand] = useState<'' | 'A' | 'B' | 'C'>('')
  const [err, setErr] = useState('')
  const router = useRouter()

  // 學校自動完成
  useEffect(() => {
    if (!query.trim() || school?.short === query) { setOptions([]); return }
    const ctl = new AbortController()
    const t = setTimeout(() => {
      fetch(`/api/schools?q=${encodeURIComponent(query)}`, { signal: ctl.signal })
        .then(r => r.json()).then(j => setOptions(j.schools ?? [])).catch(() => {})
    }, 150)
    return () => { clearTimeout(t); ctl.abort() }
  }, [query, school])

  // 推算範圍
  useEffect(() => {
    if (!grade) return
    const sp = new URLSearchParams({ grade: String(grade) })
    if (school) sp.set('schoolId', school.id)
    if (exam) { sp.set('semester', String(exam.semester)); sp.set('seq', String(exam.seq)) }
    const ctl = new AbortController()
    fetch(`/api/scope?${sp}`, { signal: ctl.signal }).then(r => r.json()).then((j: ScopeResp) => {
      setData(j)
      setPicked(Object.fromEntries(Object.entries(j.results).map(([s, r]) => [s, new Set(r.suggested)])))
    }).catch(() => {})
    return () => ctl.abort()
  }, [grade, school, exam])

  const subjects = useMemo(() => Object.keys(data?.results ?? {}), [data])
  const cur = data?.results[subject] ?? (subjects[0] ? data?.results[subjects[0]] : undefined)
  const curSubject = data?.results[subject] ? subject : subjects[0]
  const total = Object.values(picked).reduce((n, s) => n + s.size, 0)

  const start = async () => {
    if (!data || !cur) return
    const units = cur.units.filter(u => picked[curSubject]?.has(u.id)).map(u => ({ id: u.id, share: u.share }))
    setStarting(true); setErr('')
    try {
      const r = await fetch('/api/placement', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subject: curSubject, grade: data.exam.grade, semester: data.exam.semester, seq: data.exam.seq, schoolId: data.school?.id, basis: cur.basis, units, ...(band ? { band } : {}) }),
      })
      const j = await r.json()
      if (!r.ok) throw new Error(j.error ?? '無法開始')
      router.push(`/test/${j.id}${window.location.search}`)   // 帶著導流參數（utm）到結果頁
    } catch (e) { setErr(e instanceof Error ? e.message : '無法開始'); setStarting(false) }
  }

  const toggle = (id: string) => setPicked(p => {
    const s = new Set(p[curSubject] ?? [])
    if (s.has(id)) s.delete(id); else s.add(id)
    return { ...p, [curSubject]: s }
  })

  return (
    <HudPanel
      index="01"
      title="EXAM SCOPE"
      sub="段考範圍"
      action={data && (
        <span className="flex items-center gap-1.5 border border-sky-600/40 bg-sky-50 px-2.5 py-1 font-hud text-xs font-bold text-sky-700">
          <CalendarClock className="h-3.5 w-3.5" />{data.exam.label}
        </span>
      )}
      footer={<><span>SCOPE ENGINE // 5,913 份段考卷</span><span className="font-mono-num">{total} UNITS</span></>}
    >
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[320px_1fr]">
        {/* 左：年級、學校、哪一次段考 */}
        <div className="space-y-4">
          <div className="space-y-2">
            <HudLabel code="GRADE">年級</HudLabel>
            <Segment value={grade} options={GRADES} onChange={g => { setGrade(g); setExam(null) }} />
          </div>

          <div className="relative space-y-2">
            <HudLabel code="SCHOOL">學校</HudLabel>
            <div className="flex items-center gap-2 border border-slate-300 bg-slate-50 px-3 py-2 focus-within:border-sky-600">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                value={query}
                onChange={e => { setQuery(e.target.value); setSchool(null) }}
                placeholder="輸入校名，例：居仁"
                className="w-full bg-transparent text-sm outline-none"
                aria-label="學校"
              />
            </div>
            {options.length > 0 && (
              <ul className="absolute z-10 w-full border border-sky-600/40 bg-white shadow-lg">
                {options.map(s => (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => { setSchool(s); setQuery(s.short); setOptions([]) }}
                      className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-sky-50"
                    >
                      <span><span className="text-slate-500">{s.city}</span> {s.short}</span>
                      <span className="font-mono-num text-[11px] text-slate-400">{s.papers} 份</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {school && <p className="flex items-center gap-1 text-[11px] text-slate-500"><MapPin className="h-3 w-3" />{school.name}</p>}
            {!school && query && !options.length && <p className="text-[11px] text-slate-500">找不到這所學校，改用全台範圍</p>}
          </div>

          {data && (
            <div className="space-y-2">
              <HudLabel code="EXAM">哪一次段考</HudLabel>
              <Segment
                value={`${data.exam.semester}-${data.exam.seq}`}
                options={[1, 2].flatMap(sem => Array.from({ length: sem === 2 && data.exam.grade === 9 ? 2 : 3 }, (_, i) => ({
                  value: `${sem}-${i + 1}`, label: `${sem === 1 ? '上' : '下'}${i + 1}`,
                })))}
                onChange={v => { const [semester, seq] = v.split('-').map(Number); setExam({ semester, seq }) }}
              />
              {data.exam.auto && <p className="text-[11px] text-slate-500">{data.exam.auto}</p>}
            </div>
          )}
        </div>

        {/* 右：各科推算範圍 */}
        <div className="min-w-0 space-y-3">
          {!data ? (
            <div className="hud-grid-20 flex h-full min-h-48 items-center justify-center border-2 border-dashed border-sky-600/30 text-sm text-slate-500">
              先選年級
            </div>
          ) : (
            <>
              <div className="flex flex-wrap gap-1.5">
                {subjects.map(s => (
                  <button
                    key={s}
                    type="button"
                    onClick={() => setSubject(s)}
                    className={`chamfer-btn border px-3 py-1 text-xs font-bold ${s === curSubject ? 'border-sky-700 bg-sky-600 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
                  >
                    {s}<span className="ml-1 font-mono-num opacity-70">{picked[s]?.size ?? 0}</span>
                  </button>
                ))}
              </div>
              <HudDivider />
              {cur && (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-slate-700">
                      {BASIS[cur.basis]}{cur.publisher && ` · ${cur.publisher}版`}
                    </span>
                    <span className="text-slate-500">{cur.reason}</span>
                  </div>
                  <p className="text-[11px] text-slate-500">% ＝ 歷屆這次段考有考這單元的考卷比例；50% 以上預設勾選</p>
                  <div className="grid gap-2 sm:grid-cols-2">
                    {cur.units.map(u => {
                      const on = picked[curSubject]?.has(u.id) ?? false
                      const pct = Math.round(u.share * 100)
                      return (
                        <button key={u.id} type="button" onClick={() => toggle(u.id)} className="text-left" aria-pressed={on}>
                          <HudCard tone={on ? toneOf(pct) : 'slate'} className={on ? '' : 'opacity-60'}>
                            <div className="flex items-center justify-between text-[11px] text-slate-500">
                              <span className="font-mono-num">{unitCode(u.id)}</span>
                              <span className="font-mono-num" title={`歷屆考卷有 ${pct}% 考這單元`}>出題率 {pct}%</span>
                            </div>
                            <div className="mt-0.5 truncate text-sm font-bold text-slate-900">{u.title || unitCode(u.id)}</div>
                            <div className="mt-2"><Meter pct={pct} tone={on ? undefined : 'slate'} /></div>
                          </HudCard>
                        </button>
                      )
                    })}
                  </div>
                </>
              )}
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-bold text-slate-600">上次段考大約</span>
                {([['A', '80 分以上'], ['B', '60–79'], ['C', '60 以下'], ['', '不確定']] as const).map(([k, t]) => (
                  <button key={t} type="button" onClick={() => setBand(k)}
                    className={`border px-2 py-1 font-bold ${band === k ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:border-sky-400'}`}>{t}</button>
                ))}
              </div>
              <Directive action={
                <HudButton tone="orange" disabled={starting || !(picked[curSubject]?.size)} onClick={start} className="flex items-center gap-1.5">
                  <ScanLine className="h-3.5 w-3.5" />{starting ? '準備題目…' : `開始${curSubject}檢測`}
                </HudButton>
              }>
                {err || '約 10–20 題・每題選完按「確定」或「有點猶豫」'}
              </Directive>
            </>
          )}
        </div>
      </div>
    </HudPanel>
  )
}
