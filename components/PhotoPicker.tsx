'use client'

// 一張照片很多題：點選要問的題目，框錯可以拖角落，漏掉可以自己框。
import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react'
import { Camera, Check, LoaderCircle, Play, SquareDashedMousePointer, X } from 'lucide-react'
import { HudButton } from '@/components/hud'
import { cropImage, type Photo } from '@/lib/photo-client'
import { cropBoxes, dragCorner, drawBox, MAX_PICK, viewOf, type Box, type PhotoQuestion, type PhotoSplit } from '@/lib/photo-split'

type Item = PhotoQuestion & { id: number; mine?: boolean; retake?: string }
export type Picked = { label: string; image: string }

const labelOf = (q: Item, all: Item[]) => q.no || (q.mine ? `自選${all.filter(x => x.mine && x.id <= q.id).length}` : String(all.indexOf(q) + 1))
const longLabel = (s: string) => (/^\d+$/.test(s) ? `第 ${s} 題` : s)

export default function PhotoPicker({ photo, split, finding, error, onStart, onWhole, onRetake, onCancel }: {
  photo: Photo; split: PhotoSplit | null; finding: boolean; error?: string
  onStart: (picked: Picked[]) => void
  /** 沒找到題目時整張直接講 */
  onWhole: () => void
  /** 補拍一題：回傳裁好的圖 */
  onRetake: (file: File) => Promise<string>
  onCancel: () => void
}) {
  const [items, setItems] = useState<Item[]>(() => (split?.questions ?? []).map((q, id) => ({ ...q, id })))
  const [picked, setPicked] = useState<number[]>([])   // 依點選順序
  const [active, setActive] = useState<number | null>(null)
  const [drawing, setDrawing] = useState(false)
  const [draft, setDraft] = useState<Box | null>(null)
  const [note, setNote] = useState('')
  const [view, setView] = useState<Box>(() => viewOf([...(split?.questions ?? []).map(q => q.box), ...(split?.shared ?? [])]))
  const area = useRef<HTMLDivElement>(null)
  const start = useRef<{ x: number; y: number } | null>(null)
  const corner = useRef<'tr' | 'bl' | null>(null)
  const file = useRef<HTMLInputElement>(null)
  const retakeId = useRef<number | null>(null)

  const at = (e: PointerEvent) => {
    const r = area.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height }
  }
  const patch = (id: number, v: Partial<Item>) => setItems(s => s.map(q => (q.id === id ? { ...q, ...v } : q)))
  const drop = (q: Item) => {
    setPicked(p => p.filter(x => x !== q.id))
    setActive(a => (a === q.id ? null : a))
    setNote('')
    if (q.mine) setItems(s => s.filter(x => x.id !== q.id))
  }
  const add = (id: number) => {
    if (picked.length >= MAX_PICK) return setNote(`一次最多 ${MAX_PICK} 題`)
    setNote('')
    setPicked(p => [...p, id])
    setActive(id)
  }

  const drawEnd = () => {
    const box = draft
    start.current = null
    setDraft(null)
    if (!box) return
    const id = Math.max(-1, ...items.map(q => q.id)) + 1
    setItems(s => [...s, { id, no: '', box, shared: [], state: 'ok', brief: '', mine: true }])
    setView(viewOf([...items.map(q => q.box), ...(split?.shared ?? []), box]))
    setDrawing(false)
    add(id)
  }
  const nudge = (e: KeyboardEvent, q: Item, c: 'tr' | 'bl') => {
    const d = { ArrowLeft: [-0.01, 0], ArrowRight: [0.01, 0], ArrowUp: [0, -0.01], ArrowDown: [0, 0.01] }[e.key]
    if (!d) return
    e.preventDefault()
    const p = c === 'tr' ? { x: q.box.x + q.box.w, y: q.box.y } : { x: q.box.x, y: q.box.y + q.box.h }
    patch(q.id, { box: dragCorner(q.box, c, { x: p.x + d[0], y: p.y + d[1] }) })
  }

  const chosen = picked.map(id => items.find(q => q.id === id)).filter((q): q is Item => Boolean(q))
  const css = (b: Box) => ({ left: `${b.x * 100}%`, top: `${b.y * 100}%`, width: `${b.w * 100}%`, height: `${b.h * 100}%` })
  // 自己框的時候要看得到整張
  const shown = drawing ? { x: 0, y: 0, w: 1, h: 1 } : view, ratio = (shown.w * photo.w) / (shown.h * photo.h)
  const act = items.find(q => q.id === active)

  return (
    <section aria-label="選題目" className="border-2 border-sky-600 bg-sky-50 p-3 sm:p-4">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-lg font-bold text-slate-900" aria-live="polite">
          {finding ? '找題目中…' : drawing ? '在照片上拖出一個框' : items.length ? '點要問的題目' : '沒找到題目'}
        </h3>
        <div className="flex items-center gap-2">
          {!finding && (
            <button
              type="button" aria-pressed={drawing} onClick={() => { setDrawing(v => !v); setActive(null); setNote('') }}
              className={`flex items-center gap-1.5 whitespace-nowrap border px-3 py-2 text-sm font-bold ${drawing ? 'border-sky-600 bg-sky-600 text-white' : 'border-sky-400 bg-white text-sky-800 hover:border-sky-600'}`}
            >
              <SquareDashedMousePointer className="h-4 w-4" />自己框
            </button>
          )}
          <button type="button" onClick={onCancel} aria-label="移除照片" className="bg-slate-900 p-2.5 text-white hover:bg-rose-600"><X className="h-4 w-4" /></button>
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[1fr_300px]">
        <div className="-mx-3 flex items-start justify-center bg-slate-800 sm:mx-0">
         <div className="relative overflow-hidden" style={{ aspectRatio: ratio, width: `min(100%, calc(min(80dvh, 760px) * ${ratio}))` }}>
          <div
            ref={area}
            style={{ width: `${100 / shown.w}%`, height: `${100 / shown.h}%`, left: `${(-shown.x / shown.w) * 100}%`, top: `${(-shown.y / shown.h) * 100}%` }}
            className={`absolute select-none ${drawing ? 'cursor-crosshair touch-none' : ''}`}
            onPointerDown={e => { if (drawing) { start.current = at(e); e.currentTarget.setPointerCapture(e.pointerId) } }}
            onPointerMove={e => { if (start.current) setDraft(drawBox(start.current, at(e))) }}
            onPointerUp={drawEnd}
            onPointerCancel={() => { start.current = null; setDraft(null) }}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photo.url} alt="你拍的照片" draggable={false} className={`block h-full w-full ${finding ? 'opacity-60' : ''}`} />
            {finding && <span className="absolute inset-0 flex items-center justify-center"><LoaderCircle className="h-12 w-12 animate-spin text-sky-300" /></span>}
            {items.map(q => {
              const on = picked.includes(q.id), label = labelOf(q, items)
              return (
                <button
                  key={q.id} type="button" disabled={drawing} aria-pressed={on} style={css(q.box)}
                  aria-label={`${longLabel(label)}${q.brief ? `：${q.brief}` : ''}${q.state !== 'ok' ? '（看不清楚）' : ''}`}
                  onClick={() => (!on ? add(q.id) : active === q.id ? drop(q) : setActive(q.id))}
                  className={`absolute border-2 transition-colors ${on ? 'z-[1] border-orange-500 bg-orange-400/25' : q.state !== 'ok' ? 'border-dashed border-rose-500 bg-rose-400/10' : 'border-sky-500 bg-sky-400/10 hover:bg-sky-400/25'}`}
                >
                  <span className={`absolute ${q.box.h < 0.025 ? 'left-1/4' : 'left-0'} top-0 flex min-w-5 -translate-x-1/2 -translate-y-1/3 items-center justify-center px-1 text-xs font-bold leading-5 text-white ${on ? 'bg-orange-600' : q.state !== 'ok' ? 'bg-rose-600' : 'bg-sky-600'}`}>
                    {on && <Check className="h-3 w-3" />}{label}
                  </span>
                </button>
              )
            })}
            {act && !drawing && !act.retake && (['tr', 'bl'] as const).map(c => (
              <button
                key={c} type="button" aria-label={c === 'tr' ? '調整右上角' : '調整左下角'}
                style={{ left: `${(act.box.x + (c === 'tr' ? act.box.w : 0)) * 100}%`, top: `${(act.box.y + (c === 'bl' ? act.box.h : 0)) * 100}%` }}
                onPointerDown={e => { corner.current = c; e.currentTarget.setPointerCapture(e.pointerId) }}
                onPointerMove={e => { if (corner.current === c) patch(act.id, { box: dragCorner(act.box, c, at(e)) }) }}
                onPointerUp={() => { corner.current = null }} onPointerCancel={() => { corner.current = null }}
                onKeyDown={e => nudge(e, act, c)}
                className="absolute z-10 flex h-10 w-10 -translate-x-1/2 -translate-y-1/2 cursor-nesw-resize touch-none items-center justify-center"
              >
                <span className="h-4 w-4 border-2 border-white bg-orange-600 shadow" />
              </button>
            ))}
            {draft && <span className="pointer-events-none absolute border-2 border-orange-500 bg-orange-400/25" style={css(draft)} />}
          </div>
         </div>
        </div>

        <div className="flex flex-col gap-2">
          {(note || error) && <p role="alert" className="text-sm font-bold text-rose-700">{note || error}</p>}
          <input
            ref={file} type="file" accept="image/*" capture="environment" className="hidden" aria-label="補拍題目"
            onChange={e => {
              const f = e.target.files?.[0], id = retakeId.current
              e.target.value = ''
              if (f && id != null) void onRetake(f).then(retake => patch(id, { retake, state: 'ok' })).catch(() => setNote('圖片讀不到，請再拍一次'))
            }}
          />
          <ul className="space-y-2">
            {chosen.map(q => (
              <PickedCard
                key={q.id} photo={photo} q={q} shared={split?.shared ?? []} label={longLabel(labelOf(q, items))} active={active === q.id}
                onFocus={() => setActive(q.id)} onRemove={() => drop(q)}
                onRetake={() => { retakeId.current = q.id; file.current?.click() }}
              />
            ))}
          </ul>
          {!finding && !items.length && <HudButton type="button" tone="slate" onClick={onWhole} className="!py-2.5 !text-base">整張直接講</HudButton>}
          {!finding && items.length > 0 && (
            <div className="sticky bottom-2 mt-auto lg:static">
              <HudButton
                type="button" disabled={!chosen.length}
                onClick={() => onStart(chosen.map(q => ({ label: labelOf(q, items), image: q.retake ?? cropImage(photo, cropBoxes(q, split?.shared ?? [])) })))}
                className="flex w-full items-center justify-center gap-1.5 !py-3 !text-base disabled:!bg-slate-400 disabled:!opacity-100"
              >
                <Play className="h-4 w-4" />{chosen.length ? `開始講解（${chosen.length} 題）` : '開始講解'}
              </HudButton>
            </div>
          )}
        </div>
      </div>
    </section>
  )
}

function PickedCard({ photo, q, shared, label, active, onFocus, onRemove, onRetake }: {
  photo: Photo; q: Item; shared: Box[]; label: string; active: boolean; onFocus: () => void; onRemove: () => void; onRetake: () => void
}) {
  const thumb = useMemo(() => q.retake ?? cropImage(photo, cropBoxes(q, shared), 560), [photo, q, shared])
  return (
    <li className={`border border-l-4 bg-white ${active ? 'border-orange-400 border-l-orange-600' : 'border-slate-300 border-l-slate-400'}`}>
      <div className="flex items-center justify-between pl-2.5">
        <button type="button" onClick={onFocus} className="flex-1 py-2 text-left text-sm font-bold">{label}</button>
        <button type="button" onClick={onRemove} aria-label={`移除${label}`} className="p-2.5 text-slate-600 hover:text-rose-600"><X className="h-4 w-4" /></button>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={thumb} alt={`${label}的內容`} className="max-h-36 w-full border-t border-slate-200 object-contain object-left-top p-1" />
      {q.state !== 'ok' && (
        <button type="button" onClick={onRetake} className="flex w-full items-center justify-center gap-1.5 bg-rose-50 px-2 py-2 text-sm font-bold text-rose-700 hover:bg-rose-100">
          <Camera className="h-4 w-4" />看不清楚，補拍這題
        </button>
      )}
    </li>
  )
}
