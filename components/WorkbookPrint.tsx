'use client'

// 專屬教材列印頁（A4）：先準備內容（AI 講解、例題詳解、分段步驟）→ 隱藏區量每個區塊高度、分頁 → 畫出每一頁。
// 每頁四角定位方塊（左上中空）＋頁碼條碼；每個關鍵題作答區四角定位角＋題號、分段步驟列、劃記圈。
// 畫好後量出作答區位置（mm）存回伺服器，拍照閱卷依此裁切與判讀。做法沿用 Self-learning-sys 的列印頁。

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import ConceptCard from '@/components/ConceptCard'
import MathText from '@/components/MathText'
import { BRAND } from '@/lib/brand'
import { BOOK_NAME } from '@/lib/exam-calendar'
import { autoMath } from '@/lib/mathify'
import {
  BUBBLE_D, CODE_BITS, CODE_CELL, CODE_STEP, CODE_X0, CODE_Y, CONTENT, FID_CENTERS, FID_HOLE, FID_SIZE, LETTERS, MAX_PAGES,
  PAGE_H, PAGE_W, encodePage, type Layout,
} from '@/lib/workbook'
import type { WorkbookView } from '@/lib/workbook-server'

type Sec = WorkbookView['sections'][number]
type Block =
  | { key: string; kind: 'cover' }
  | { key: string; kind: 'part'; text: string; sub: string }
  | { key: string; kind: 'lesson' | 'example' | 'key'; sec: Sec }

const CIRCLED = ['①', '②', '③', '④', '⑤', '⑥']
const STEP_H = 11     // mm，每一步的書寫高度
const ANS_H = 8.5
const GAP = 3         // 區塊間距 mm

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init)
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? '讀取失敗')
  return j as T
}

export default function WorkbookPrint({ id }: { id: string }) {
  const [wb, setWb] = useState<WorkbookView | null>(null)
  const [msg, setMsg] = useState('載入中…')
  const [pages, setPages] = useState<Block[][] | null>(null)
  const [saved, setSaved] = useState(false)
  const measure = useRef<HTMLDivElement>(null)
  const sheets = useRef<HTMLDivElement>(null)

  const load = useCallback(async () => {
    try {
      let w = await api<WorkbookView>(`/api/workbooks/${id}`)
      for (let guard = 0; guard < 12 && w.prepared < w.sections.length; guard++) {
        setMsg(`準備講解與詳解 ${w.prepared}/${w.sections.length}…`)
        await api(`/api/workbooks/${id}/prepare`, { method: 'POST' }).catch(() => null)
        w = await api<WorkbookView>(`/api/workbooks/${id}`)
      }
      setWb(w); setMsg('排版中…')
    } catch (e) { setMsg(e instanceof Error ? e.message : '讀取失敗') }
  }, [id])
  useEffect(() => { void load() }, [load])

  const blocks = useMemo(() => (wb ? buildBlocks(wb) : []), [wb])

  // 1. 量高度、分頁（標題與小節開頭不留在頁尾）
  useLayoutEffect(() => {
    if (!wb || pages || !measure.current) return
    let alive = true
    // 等字型與附圖都載入完再量（附圖從題庫代理來，晚到會讓高度量錯、作答區跑出頁面）
    const imgs = Array.from(measure.current.querySelectorAll('img'))
    void Promise.all([document.fonts.ready, ...imgs.map(img => (img.complete ? null : new Promise(r => { img.onload = img.onerror = r })))]).then(() => {
      if (!alive || !measure.current) return
      const pxPerMm = measure.current.getBoundingClientRect().width / CONTENT.w
      const h = new Map<string, number>()
      measure.current.querySelectorAll<HTMLElement>('[data-block]').forEach(el => h.set(el.dataset.block!, el.getBoundingClientRect().height / pxPerMm + GAP))
      const out: Block[][] = [[]]
      let used = 0
      blocks.forEach((b, i) => {
        const need = h.get(b.key) ?? 20
        const sticky = b.kind === 'part' || b.kind === 'lesson'
        const withNext = sticky ? need + Math.min(h.get(blocks[i + 1]?.key ?? '') ?? 0, 60) : need
        if (used + withNext > CONTENT.h && out[out.length - 1].length) { out.push([]); used = 0 }
        out[out.length - 1].push(b); used += need
      })
      setPages(out)
    })
    return () => { alive = false }
  }, [wb, pages, blocks])

  // 2. 畫好後量作答區位置，存回伺服器
  useLayoutEffect(() => {
    if (!wb || !pages || !sheets.current || saved) return
    const layout: Layout = { total: pages.length, pages: [] }
    sheets.current.querySelectorAll<HTMLElement>('[data-page]').forEach(pg => {
      const pr = pg.getBoundingClientRect()
      const k = pr.width / PAGE_W
      const mm = (r: DOMRect) => ({ x: +((r.left - pr.left) / k).toFixed(2), y: +((r.top - pr.top) / k).toFixed(2), w: +(r.width / k).toFixed(2), h: +(r.height / k).toFixed(2) })
      layout.pages.push({
        page: Number(pg.dataset.page),
        regions: Array.from(pg.querySelectorAll<HTMLElement>('[data-area]')).map(a => ({
          no: Number(a.dataset.area),
          box: mm(a.getBoundingClientRect()),
          steps: Array.from(a.querySelectorAll<HTMLElement>('[data-step]')).map(s => mm(s.getBoundingClientRect())),
          bubbles: Array.from(a.querySelectorAll<HTMLElement>('[data-bubble]')).map(b => { const r = mm(b.getBoundingClientRect()); return { x: +(r.x + r.w / 2).toFixed(2), y: +(r.y + r.h / 2).toFixed(2) } }),
        })),
      })
    })
    setSaved(true)
    if (pages.length > MAX_PAGES) { setMsg(`超過 ${MAX_PAGES} 頁，頁碼條碼放不下`); return }
    api(`/api/workbooks/${wb.id}/layout`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ layout }) })
      .then(() => setMsg('')).catch(e => setMsg(`版面沒有存到：${e.message}`))
  }, [wb, pages, saved])

  return (
    <div className="print-root">
      <style>{`
        @page { size: A4; margin: 0 }
        @media print {
          body { background: #fff !important; background-image: none !important }
          .no-print { display: none !important }
          .sheet { margin: 0 !important; box-shadow: none !important }
        }
        .sheet { font-family: 'Noto Sans TC', system-ui, sans-serif; color: #111; }
        .sheet .katex { font-size: 1.05em }
      `}</style>
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-wrap items-center gap-3 border-2 border-sky-600/35 bg-white px-4 py-2">
        <Link href={`/workbook/${id}`} className="text-xs font-bold text-sky-700">← 教材總覽</Link>
        <span className="text-sm font-bold">{wb?.title ?? '專屬教材'}</span>
        {msg && <span className="text-xs text-slate-500">{msg}</span>}
        {pages && <span className="font-mono-num text-xs text-slate-500">{pages.length} 頁 · {wb?.sections.length} 節</span>}
        <button className="chamfer-btn ml-auto bg-sky-600 px-4 py-1.5 text-xs font-bold text-white disabled:opacity-40" disabled={!pages} onClick={() => window.print()}>
          列印／存成 PDF
        </button>
      </div>

      {wb && !pages && (
        <div ref={measure} className="sheet" style={{ position: 'absolute', left: -10000, top: 0, width: `${CONTENT.w}mm`, visibility: 'hidden' }}>
          {blocks.map(b => <div key={b.key} data-block={b.key}><BlockView b={b} wb={wb} /></div>)}
        </div>
      )}

      {wb && pages && (
        <div ref={sheets}>
          {pages.map((pg, i) => (
            <div key={i} data-page={i + 1} className="sheet relative mx-auto mb-6 bg-white shadow-xl" style={{ width: `${PAGE_W}mm`, height: `${PAGE_H}mm`, overflow: 'hidden', breakAfter: 'page' }}>
              <PageMarks page={i + 1} total={pages.length} wb={wb} />
              <div style={{ position: 'absolute', left: `${CONTENT.x}mm`, top: `${CONTENT.y}mm`, width: `${CONTENT.w}mm` }}>
                {pg.map(b => <div key={b.key} style={{ marginBottom: `${GAP}mm` }}><BlockView b={b} wb={wb} /></div>)}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function buildBlocks(wb: WorkbookView): Block[] {
  const out: Block[] = [{ key: 'cover', kind: 'cover' }]
  const pre = wb.sections.filter(s => s.kind === 'prereq')
  const core = wb.sections.filter(s => s.kind === 'core')
  const add = (s: Sec) => {
    out.push({ key: `l${s.no}`, kind: 'lesson', sec: s })
    if (s.example?.worked) out.push({ key: `e${s.no}`, kind: 'example', sec: s })
    out.push({ key: `k${s.no}`, kind: 'key', sec: s })
  }
  if (pre.length) { out.push({ key: 'p-pre', kind: 'part', text: 'PART A　前置補強', sub: '先把之前章節沒學穩的觀念補起來' }); pre.forEach(add) }
  if (core.length) { out.push({ key: 'p-core', kind: 'part', text: `PART ${pre.length ? 'B' : 'A'}　段考重點`, sub: '觀念講解 → 例題詳解 → 題型關鍵題' }); core.forEach(add) }
  return out
}

/** 頁面四角定位方塊、頁碼條碼、頁首頁尾 */
function PageMarks({ page, total, wb }: { page: number; total: number; wb: WorkbookView }) {
  const bits = encodePage(page)
  return (
    <>
      {FID_CENTERS.map(([cx, cy], i) => (
        <div key={i} style={{ position: 'absolute', left: `${cx - FID_SIZE / 2}mm`, top: `${cy - FID_SIZE / 2}mm`, width: `${FID_SIZE}mm`, height: `${FID_SIZE}mm`, background: '#000' }}>
          {i === 0 && <div style={{ position: 'absolute', left: `${(FID_SIZE - FID_HOLE) / 2}mm`, top: `${(FID_SIZE - FID_HOLE) / 2}mm`, width: `${FID_HOLE}mm`, height: `${FID_HOLE}mm`, background: '#fff' }} />}
        </div>
      ))}
      {Array.from({ length: CODE_BITS }, (_, i) => (
        <div key={i} style={{ position: 'absolute', left: `${CODE_X0 + i * CODE_STEP}mm`, top: `${CODE_Y - CODE_CELL / 2}mm`, width: `${CODE_CELL}mm`, height: `${CODE_CELL}mm`, background: bits[i] ? '#000' : '#fff', outline: '0.2mm solid #bbb' }} />
      ))}
      <div style={{ position: 'absolute', left: '18mm', top: '5mm', fontSize: '8pt', lineHeight: 1.35 }}>
        <div style={{ fontWeight: 700, fontSize: '10.5pt' }}>{BRAND.full}｜{wb.title}</div>
        <div>{wb.name} · 第 {wb.round} 份 · 代碼 {wb.code}</div>
      </div>
      <div style={{ position: 'absolute', left: `${CODE_X0}mm`, top: `${CODE_Y + 3}mm`, fontSize: '7pt', fontFamily: 'monospace' }}>{wb.code}-{String(page).padStart(2, '0')}</div>
      <div style={{ position: 'absolute', left: '18mm', right: '18mm', top: '21mm', borderTop: '0.5mm solid #111' }} />
      <div style={{ position: 'absolute', left: '18mm', right: '18mm', top: '284.5mm', display: 'flex', justifyContent: 'space-between', fontSize: '7.5pt', color: '#555' }}>
        <span>拍照批改時四角黑色方塊都要入鏡</span><span>{page} / {total}</span>
      </div>
    </>
  )
}

const label = (t: string, bg = '#111'): React.CSSProperties => ({ display: 'inline-block', background: bg, color: '#fff', padding: '0.3mm 2mm', fontSize: '8pt', fontWeight: 700, marginRight: '2mm', letterSpacing: '0.05em' })

function Options({ q }: { q: { options: string[]; optionImages?: (string | null)[] } }) {
  const long = q.options.some(o => o.length > 18)
  return (
    <div style={{ display: 'grid', gridTemplateColumns: long ? '1fr' : 'repeat(2, 1fr)', columnGap: '6mm', marginTop: '1mm' }}>
      {q.options.map((o, i) => (
        <span key={i}>({LETTERS[i]}) <MathText>{autoMath(o)}</MathText>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {q.optionImages?.[i] && <img src={q.optionImages[i]!} alt="" style={{ maxHeight: '22mm', display: 'block' }} />}
        </span>
      ))}
    </div>
  )
}

function Stem({ q }: { q: { stem: string; images?: string[] } }) {
  return (
    <div>
      <MathText>{q.stem}</MathText>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {q.images?.map(src => <img key={src} src={src} alt="附圖" style={{ maxHeight: '45mm', maxWidth: '100%', display: 'block', margin: '1.5mm 0' }} />)}
    </div>
  )
}

function BlockView({ b, wb }: { b: Block; wb: WorkbookView }) {
  if (b.kind === 'cover') {
    const pre = wb.sections.filter(s => s.kind === 'prereq').length
    return (
      <div style={{ border: '0.5mm solid #111', padding: '4mm 5mm' }}>
        <div style={{ fontSize: '18pt', fontWeight: 900 }}>{wb.name}的{wb.subject}專屬教材</div>
        <div style={{ fontSize: '10pt', marginTop: '1mm' }}>{wb.label} · {wb.sections.length} 個題型{pre > 0 && `（含前置補強 ${pre} 個）`}</div>
        <ol style={{ fontSize: '8.5pt', marginTop: '2mm', paddingLeft: '5mm', listStyle: 'decimal', lineHeight: 1.6 }}>
          <li>每一節先讀「觀念講解」與「例題詳解」，再寫「題型關鍵題」。</li>
          <li>關鍵題照作答欄的步驟一步一步寫，最後把答案圓圈塗滿。</li>
          <li>寫完拍照上傳批改，系統會找出卡住的步驟，排進下一份教材。</li>
        </ol>
      </div>
    )
  }
  if (b.kind === 'part') {
    return (
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '3mm', borderBottom: '0.6mm solid #111', paddingBottom: '1mm', marginTop: '2mm' }}>
        <span style={{ fontSize: '14pt', fontWeight: 900 }}>{b.text}</span><span style={{ fontSize: '8.5pt', color: '#555' }}>{b.sub}</span>
      </div>
    )
  }
  const s = b.sec
  if (b.kind === 'lesson') {
    return (
      <div style={{ fontSize: '9.5pt', lineHeight: 1.55 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '2mm', borderLeft: '1.5mm solid #111', paddingLeft: '2mm' }}>
          <span style={{ fontSize: '12pt', fontWeight: 900 }}>{s.no}. {s.name}</span>
          <span style={{ fontSize: '8pt', color: '#555' }}>{BOOK_NAME[s.book] ?? s.book} {s.unit.split('/').pop()} {s.unitTitle}</span>
        </div>
        {s.reason && <div style={{ fontSize: '8pt', color: '#555', marginTop: '0.5mm' }}>{s.kind === 'prereq' ? '補強原因：' : ''}{s.reason}</div>}
        <div style={{ marginTop: '1.5mm' }}><span style={label('觀念講解')}>觀念講解</span></div>
        {s.lesson && <ConceptCard card={s.lesson} />}
        {s.pitfalls && s.pitfalls.length > 0 && (
          <div style={{ marginTop: '1mm', border: '0.3mm dashed #555', padding: '1mm 2mm', fontSize: '8.5pt' }}>
            <b>常見錯誤　</b>{s.pitfalls.map((p, i) => <span key={i} style={{ marginRight: '3mm' }}>✗ <MathText>{p}</MathText></span>)}
          </div>
        )}
      </div>
    )
  }
  if (b.kind === 'example') {
    const ex = s.example!
    return (
      <div style={{ fontSize: '9.5pt', lineHeight: 1.55, background: '#f3f3f3', padding: '2mm 3mm' }}>
        <div><span style={label('例題')}>例題</span><span style={{ fontSize: '7.5pt', color: '#555' }}>{ex.cite.replace(/^\[|\]$/g, '')}</span></div>
        <div style={{ marginTop: '1mm' }}><Stem q={ex} /></div>
        <Options q={ex} />
        <div style={{ marginTop: '1.5mm', borderTop: '0.2mm solid #999', paddingTop: '1mm' }}>
          {ex.worked!.map((w, i) => (
            <div key={i} style={{ display: 'flex', gap: '2mm' }}>
              <span style={{ fontWeight: 700 }}>{CIRCLED[i]}</span>
              <span style={{ flex: 1 }}><MathText>{w.text}</MathText></span>
              {w.why && <span style={{ fontSize: '7.5pt', color: '#555', whiteSpace: 'nowrap' }}>← {w.why}</span>}
            </div>
          ))}
          {ex.answer != null && <div style={{ fontWeight: 700, marginTop: '0.5mm' }}>答：({LETTERS[ex.answer]})</div>}
        </div>
      </div>
    )
  }
  return (
    <div style={{ fontSize: '9.5pt', lineHeight: 1.55 }}>
      <div><span style={label('關鍵題')}>關鍵題</span><span style={{ fontSize: '7.5pt', color: '#555' }}>{s.key.cite.replace(/^\[|\]$/g, '')}</span></div>
      <div style={{ marginTop: '1mm' }}><Stem q={s.key} /></div>
      <Options q={s.key} />
      <AnswerArea sec={s} />
    </div>
  )
}

/** 分段引導作答欄：四角定位角＋題號，每一步一列（標題＋要用到的前置觀念），最後一列是選項劃記圈 */
function AnswerArea({ sec }: { sec: Sec }) {
  const k = sec.key
  const corner = (pos: React.CSSProperties, rot: number) => (
    <span style={{ position: 'absolute', width: '3mm', height: '3mm', borderTop: '0.7mm solid #000', borderLeft: '0.7mm solid #000', transform: `rotate(${rot}deg)`, ...pos }} />
  )
  return (
    <div data-area={k.no} style={{ position: 'relative', marginTop: '2mm', padding: '4mm 3mm 1mm', border: '0.2mm solid #bbb' }}>
      {corner({ left: '-0.2mm', top: '-0.2mm' }, 0)}
      {corner({ right: '-0.2mm', top: '-0.2mm' }, 90)}
      {corner({ right: '-0.2mm', bottom: '-0.2mm' }, 180)}
      {corner({ left: '-0.2mm', bottom: '-0.2mm' }, 270)}
      <span style={{ position: 'absolute', left: '4mm', top: '0.6mm', fontSize: '7pt', fontWeight: 700, fontFamily: 'monospace' }}>Q{String(k.no).padStart(2, '0')}</span>
      {k.guide.map((g, i) => (
        <div key={i} data-step={i + 1} style={{ display: 'flex', height: `${STEP_H}mm`, borderBottom: '0.2mm dashed #aaa' }}>
          <span style={{ width: '40mm', flexShrink: 0, fontSize: '8pt', color: '#333', paddingTop: '1mm', lineHeight: 1.3 }}>
            {CIRCLED[i]} {g.label}
            {g.prereqLabel && <span style={{ display: 'block', fontSize: '6.5pt', color: '#777', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>↺ 卡住先複習：{g.prereqLabel}</span>}
          </span>
        </div>
      ))}
      <div style={{ display: 'flex', alignItems: 'center', gap: '4mm', height: `${ANS_H}mm`, fontSize: '8.5pt' }}>
        <span style={{ width: '36mm', fontWeight: 700 }}>答案（塗滿）</span>
        {k.options.map((_, i) => (
          <span key={i} data-bubble={i} style={{ width: `${BUBBLE_D}mm`, height: `${BUBBLE_D}mm`, borderRadius: '50%', border: '0.3mm solid #333', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: '6.5pt', color: '#c8c8c8' }}>{LETTERS[i]}</span>
        ))}
      </div>
    </div>
  )
}
