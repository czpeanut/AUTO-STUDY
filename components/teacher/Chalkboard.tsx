'use client'

// 俐落向量動態板書：零手繪抖動、高對比數位粉筆配色、左右智慧分區（左圖右式）、
// 頂層 SVG 標註（螢光、底線、圈選、交叉劃除）與 HUD 光筆游標，支援暫停影格凍結與點擊步驟跳段。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MathText from '@/components/Tex'
import { BOARD_COLORS } from '@/components/teacher/AnimatedVisual'
import { BoardLit, BoardPaused } from '@/components/teacher/AnimatedDynamics'
import BoardDiagram, { BoardStyles } from '@/components/teacher/BoardDiagram'
import { isDiagramOp, type BoardColor, type BoardOp } from '@/lib/board'

export type Placed = BoardOp & { key: string; ms: number; beat?: number; exiting?: boolean }

type Box = { x: number; y: number; w: number; h: number }

const LINE_TONE: Record<BoardColor, string> = {
  white: 'text-[#f1f5f9]',
  yellow: 'text-[#fcd34d]',
  sky: 'text-[#38bdf8]',
  emerald: 'text-[#34d399]',
  red: 'text-[#fb7185]',
}

const r2 = (n: number) => Math.round(n * 100) / 100

export default function Chalkboard({
  ops,
  title,
  paused = false,
  activeBeat,
  activeTargetId,
  onSelectBeat,
  onAskBlock,
  askingBlock = false,
  boardRef,
}: {
  ops: Placed[]
  title?: string
  paused?: boolean
  activeBeat?: number
  activeTargetId?: string | null
  onSelectBeat?: (beat: number, opId?: string, text?: string) => void
  onAskBlock?: (ctx: { beat?: number; opId: string; text?: string; prompt: string }) => void
  askingBlock?: boolean
  boardRef?: React.RefObject<HTMLDivElement | null>
}) {
  const innerRef = useRef<HTMLDivElement>(null)
  const [rects, setRects] = useState<Record<string, Box>>({})
  const [stageSize, setStageSize] = useState({ w: 0, h: 0 })
  const [selectedBlock, setSelectedBlock] = useState<{
    key: string
    opId: string
    beat?: number
    text?: string
  } | null>(null)

  useEffect(() => {
    if (ops.length === 0) setSelectedBlock(null)
  }, [ops.length])

  const tips = useMemo(() => ops.filter((o): o is Extract<Placed, { op: 'tip' }> => o.op === 'tip'), [ops])
  const marks = useMemo(() => ops.filter((o): o is Extract<Placed, { op: 'mark' }> => o.op === 'mark'), [ops])
  const lit = useMemo(() => ops.flatMap(o => (o.op === 'mark' || o.op === 'point' ? [o.target] : [])), [ops])
  const content = useMemo(
    () => ops.filter(o => o.op !== 'tip' && o.op !== 'mark' && o.op !== 'point' && o.op !== 'clear'),
    [ops],
  )
  const titleOps = useMemo(() => content.filter((o): o is Extract<Placed, { op: 'title' }> => o.op === 'title'), [content])
  const bodyOps = useMemo(() => content.filter(o => o.op !== 'title'), [content])

  const isLeft = (o: Placed) => ('zone' in o && o.zone ? o.zone === 'left' : isDiagramOp(o) && o.op !== 'cross')
  const leftOps = useMemo(() => bodyOps.filter(isLeft), [bodyOps])
  const mainOps = useMemo(() => bodyOps.filter(o => !isLeft(o)), [bodyOps])
  const split = leftOps.length > 0 && mainOps.length > 0

  const measure = useCallback(() => {
    const root = innerRef.current
    if (!root) return
    setStageSize({ w: root.clientWidth, h: root.clientHeight })
    const rb = root.getBoundingClientRect()
    const next: Record<string, Box> = {}
    root.querySelectorAll<HTMLElement | SVGGElement>('[data-op-id]').forEach(el => {
      const id = el.getAttribute('data-op-id')
      if (!id) return
      const b = el.getBoundingClientRect()
      if (b.width <= 0 && b.height <= 0) return
      next[id] = {
        x: r2(b.left - rb.left),
        y: r2(b.top - rb.top),
        w: r2(b.width),
        h: r2(b.height),
      }
    })
    setRects(prev => {
      const pKeys = Object.keys(prev), nKeys = Object.keys(next)
      if (pKeys.length === nKeys.length && nKeys.every(k => {
        const a = prev[k], b = next[k]
        return a && Math.abs(a.x - b.x) < 0.8 && Math.abs(a.y - b.y) < 0.8 && Math.abs(a.w - b.w) < 0.8 && Math.abs(a.h - b.h) < 0.8
      })) return prev
      return next
    })
  }, [])

  useEffect(() => {
    let raf1 = 0, raf2 = 0, timer: ReturnType<typeof setTimeout> | null = null
    raf1 = requestAnimationFrame(() => {
      measure()
      raf2 = requestAnimationFrame(measure)
    })
    timer = setTimeout(measure, 180)
    const root = innerRef.current
    const ro = root ? new ResizeObserver(() => measure()) : null
    if (root && ro) ro.observe(root)
    return () => {
      cancelAnimationFrame(raf1)
      cancelAnimationFrame(raf2)
      if (timer) clearTimeout(timer)
      ro?.disconnect()
    }
  }, [ops, split, measure])

  const pointerPos = useMemo(() => {
    const pick = () => {
      if (activeTargetId && rects[activeTargetId]) return rects[activeTargetId]
      const last = [...ops].reverse().find(o => {
        if (o.op === 'point' || o.op === 'mark') return Boolean(rects[o.target])
        if (o.op === 'clear' || o.op === 'tip') return false
        const id = ('id' in o && o.id) || o.key
        return Boolean(rects[id])
      })
      if (!last) return null
      const id = last.op === 'point' || last.op === 'mark' ? last.target : (('id' in last && last.id) || last.key)
      return rects[id] ?? null
    }
    const box = pick()
    if (!box) return null
    const rawX = box.x + box.w + 6
    const rawY = box.y + box.h * 0.5 - 6
    const x = stageSize.w > 28 ? Math.max(6, Math.min(stageSize.w - 22, rawX)) : Math.max(6, rawX)
    const y = stageSize.h > 28 ? Math.max(6, Math.min(stageSize.h - 22, rawY)) : Math.max(6, rawY)
    return { x: r2(x), y: r2(y) }
  }, [activeTargetId, ops, rects, stageSize])

  const renderOp = (o: Placed) => {
    const style = { ['--ms' as string]: `${o.ms}ms` } as React.CSSProperties
    const opId = ('id' in o && o.id) || o.key
    const isCurrentBeat = activeBeat != null && o.beat === activeBeat
    const isSelected = selectedBlock?.key === o.key
    const interactive = !o.exiting && ((onSelectBeat && o.beat != null) || Boolean(onAskBlock))
    const clickProps = interactive
      ? {
          onClick: (e: React.MouseEvent) => {
            e.stopPropagation()
            const domText = (e.currentTarget as HTMLElement).innerText?.trim()
            const rawText = 'text' in o && typeof o.text === 'string' && o.text.trim() ? o.text : domText
            if (onAskBlock) {
              setSelectedBlock(prev =>
                prev?.key === o.key
                  ? null
                  : {
                      key: o.key,
                      opId,
                      beat: o.beat,
                      text: rawText,
                    },
              )
            }
            if (onSelectBeat && o.beat != null) {
              onSelectBeat(o.beat, 'id' in o ? o.id : undefined, 'text' in o ? o.text : undefined)
            }
          },
          title: onAskBlock ? '點擊選取此區塊以追問或跳至講解' : '點擊跳至此段講解',
        }
      : {}
    const hoverCls = interactive ? 'cursor-pointer transition hover:bg-white/[0.04]' : ''
    const activeCls = isSelected
      ? 'ring-2 ring-sky-400/75 bg-sky-500/10'
      : isCurrentBeat
        ? 'ring-1 ring-sky-400/35 bg-sky-500/[0.06]'
        : ''
    const exitCls = o.exiting ? 'board-exit pointer-events-none' : ''
    const panelCls = o.exiting ? 'board-exit pointer-events-none' : 'board-panel-in'

    if (o.op === 'title') {
      return (
        <div key={o.key} data-op-id={opId} style={style} {...clickProps} className={`chalk w-fit border-b-2 border-[#38bdf8]/70 pb-1 text-xl font-bold text-[#f8fafc] ${hoverCls} ${isSelected ? 'ring-2 ring-sky-400/75 bg-sky-500/10' : ''} ${exitCls}`}>
          # <MathText>{o.text}</MathText>
        </div>
      )
    }
    if (o.op === 'line') {
      return (
        <div key={o.key} data-op-id={opId} style={style} {...clickProps} className={`chalk w-fit px-1 py-0.5 text-lg leading-relaxed ${LINE_TONE[o.color] ?? LINE_TONE.white} ${hoverCls} ${activeCls} ${exitCls}`}>
          <MathText>{o.text}</MathText>
        </div>
      )
    }
    if (o.op === 'note') {
      return (
        <div key={o.key} data-op-id={opId} style={style} {...clickProps} className={`chalk w-fit px-1 text-sm text-[#cbd5e1] ${hoverCls} ${activeCls} ${exitCls}`}>
          <MathText>{o.text}</MathText>
        </div>
      )
    }
    if (o.op === 'answer') {
      return (
        <div key={o.key} data-op-id={opId} style={style} {...clickProps} className={`chalk w-fit border-2 border-[#fb7185] bg-[#fb7185]/10 px-3 py-1 text-lg font-bold text-[#fecdd3] ${hoverCls} ${isSelected ? 'ring-2 ring-sky-400/75' : ''} ${exitCls}`}>
          <MathText>{o.text}</MathText>
        </div>
      )
    }
    const wide = o.op === 'cross' ? 'w-fit p-1' : 'w-full'
    return (
      <div key={o.key} data-op-id={opId} {...clickProps} className={`${wide} ${hoverCls} ${activeCls} ${panelCls}`}>
        <BoardDiagram op={o} ms={o.ms} />
      </div>
    )
  }

  return (
    <BoardPaused.Provider value={paused}>
    <BoardLit.Provider value={lit}>
    <div
      ref={boardRef}
      className={`chalkboard relative flex h-full min-h-[340px] flex-col overflow-hidden border-2 border-sky-600/40 p-5 text-[#f1f5f9] ${paused ? 'board-paused' : ''}`}
    >
      <BoardStyles />

      {title && titleOps.length === 0 && (
        <div className="mb-2.5 flex items-center justify-between border-b border-sky-400/20 pb-1.5">
          <span className="font-hud text-xs font-bold tracking-widest text-sky-200/80">{title}</span>
          {paused && <span className="bg-amber-500/20 px-2 py-0.5 font-hud text-[10px] font-bold tracking-widest text-amber-300">PAUSED</span>}
        </div>
      )}

      <div className="scrollbar-hud relative flex-1 overflow-y-auto overflow-x-hidden pr-1">
        <div ref={innerRef} className="relative min-h-full">
          {titleOps.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="space-y-1">{titleOps.map(renderOp)}</div>
              {paused && <span className="bg-amber-500/20 px-2 py-0.5 font-hud text-[10px] font-bold tracking-widest text-amber-300">PAUSED</span>}
            </div>
          )}

          <div className={split ? 'grid grid-cols-1 items-start gap-4 md:grid-cols-[minmax(250px,46%)_1fr]' : 'space-y-2.5'}>
            <div className={leftOps.length === 0 ? 'hidden' : split ? 'space-y-3' : 'space-y-2.5'}>{leftOps.map(renderOp)}</div>
            <div className={mainOps.length === 0 ? 'hidden' : 'space-y-2.5'}>{mainOps.map(renderOp)}</div>
          </div>

          {/* 頂層 SVG 標註與光筆游標層（鎖在 overflow-hidden 內，絕不撐開或跳動邊界） */}
          <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
            <svg className="absolute inset-0 h-full w-full overflow-visible" aria-hidden>
            {marks.map(m => {
              const box = rects[m.target]
              if (!box || box.w < 1 || box.h < 1) return null
              const defaultColor: BoardColor = m.style === 'cross-out' || m.style === 'circle' ? 'red' : 'yellow'
              const color = BOARD_COLORS[m.color ?? defaultColor]
              const dur = Math.max(280, m.ms)

              if (m.style === 'highlight') {
                return (
                  <g key={m.key}>
                    <rect
                      x={box.x - 5}
                      y={box.y - 2}
                      width={box.w + 10}
                      height={box.h + 4}
                      fill={color}
                      fillOpacity={0.18}
                      className="board-wipe"
                      style={{ ['--dur' as string]: `${dur}ms` }}
                    />
                    <line
                      x1={box.x - 5}
                      y1={box.y - 2}
                      x2={box.x - 5}
                      y2={box.y + box.h + 2}
                      stroke={color}
                      strokeWidth={2.5}
                      className="board-fade"
                      style={{ ['--dur' as string]: '180ms' }}
                    />
                  </g>
                )
              }

              if (m.style === 'underline') {
                return (
                  <path
                    key={m.key}
                    d={`M${r2(box.x - 2)},${r2(box.y + box.h + 3)} L${r2(box.x + box.w + 2)},${r2(box.y + box.h + 3)}`}
                    pathLength={1}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.5}
                    strokeLinecap="round"
                    className="board-stroke"
                    style={{ ['--dur' as string]: `${dur}ms` }}
                  />
                )
              }

              if (m.style === 'circle') {
                const cx = box.x + box.w / 2, cy = box.y + box.h / 2
                const rx = box.w / 2 + 8, ry = box.h / 2 + 5
                const d = `M${r2(cx - rx)},${r2(cy)} A${r2(rx)},${r2(ry)} 0 1,0 ${r2(cx + rx)},${r2(cy)} A${r2(rx)},${r2(ry)} 0 1,0 ${r2(cx - rx)},${r2(cy)}`
                return (
                  <path
                    key={m.key}
                    d={d}
                    pathLength={1}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.2}
                    strokeLinecap="round"
                    className="board-stroke"
                    style={{ ['--dur' as string]: `${dur}ms` }}
                  />
                )
              }

              // cross-out
              const half = Math.round(dur * 0.52)
              return (
                <g key={m.key}>
                  <path
                    d={`M${r2(box.x - 4)},${r2(box.y - 2)} L${r2(box.x + box.w + 4)},${r2(box.y + box.h + 2)}`}
                    pathLength={1}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    className="board-stroke"
                    style={{ ['--dur' as string]: `${half}ms`, ['--delay' as string]: '0ms' }}
                  />
                  <path
                    d={`M${r2(box.x + box.w + 4)},${r2(box.y - 2)} L${r2(box.x - 4)},${r2(box.y + box.h + 2)}`}
                    pathLength={1}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.6}
                    strokeLinecap="round"
                    className="board-stroke"
                    style={{ ['--dur' as string]: `${half}ms`, ['--delay' as string]: `${Math.round(dur * 0.42)}ms` }}
                  />
                </g>
              )
            })}
          </svg>

          {/* HUD 光筆游標 */}
          {pointerPos && (
            <div
              className="pointer-events-none absolute left-0 top-0 z-20"
              style={{
                transform: `translate3d(${pointerPos.x}px, ${pointerPos.y}px, 0)`,
                transition: 'transform 360ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease',
              }}
              aria-hidden
            >
              <span className="relative flex h-4 w-4 items-center justify-center">
                {!paused && <span className="absolute inset-0 animate-pulse rounded-full bg-sky-400/35" />}
                <span className="h-2.5 w-2.5 rounded-full border border-white bg-sky-400 shadow-[0_0_8px_rgba(56,189,248,0.9)]" />
              </span>
            </div>
          )}

          {/* 點擊區塊追問浮動列 */}
          {onAskBlock && selectedBlock && rects[selectedBlock.opId] && (() => {
            const box = rects[selectedBlock.opId]
            const preferBelow = stageSize.h === 0 || box.y + box.h + 52 <= stageSize.h
            const top = preferBelow ? box.y + box.h + 8 : Math.max(8, box.y - 46)
            const maxLeft = Math.max(8, stageSize.w - 340)
            const left = stageSize.w > 0 ? Math.min(Math.max(8, box.x), maxLeft) : Math.max(8, box.x)
            return (
              <div
                onClick={e => e.stopPropagation()}
                className="pointer-events-auto absolute z-30 flex flex-wrap items-center gap-1.5 rounded-full border border-sky-400/35 bg-[#0b1917]/95 px-3 py-1.5 text-xs text-slate-100 shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md"
                style={{ left: `${r2(left)}px`, top: `${r2(top)}px` }}
              >
                <span className="mr-0.5 font-medium text-sky-300">提問</span>
                <span className="h-3.5 w-px bg-white/15" />
                {['解釋一下', '再簡單一點', '舉個例子'].map(label => (
                  <button
                    key={label}
                    type="button"
                    disabled={askingBlock}
                    onClick={e => {
                      e.stopPropagation()
                      onAskBlock({
                        beat: selectedBlock.beat,
                        opId: selectedBlock.opId,
                        text: selectedBlock.text,
                        prompt: label,
                      })
                      setSelectedBlock(null)
                    }}
                    className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-1 text-xs text-slate-100 transition hover:border-sky-400/50 hover:bg-sky-400/20 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  disabled={askingBlock}
                  onClick={e => {
                    e.stopPropagation()
                    setSelectedBlock(null)
                  }}
                  aria-label="關閉追問列"
                  className="ml-0.5 rounded-full px-1.5 py-0.5 text-slate-400 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
                >
                  ×
                </button>
              </div>
            )
          })()}
          </div>
        </div>
      </div>

      {tips.map(o => (
        <div key={o.key} style={{ ['--ms' as string]: `${o.ms}ms` } as React.CSSProperties} className="chalk mt-2 w-fit self-end border-t border-dashed border-[#f1f5f9]/45 pt-1 text-sm text-[#fcd34d]">
          ＊速解：<MathText>{o.text}</MathText>
        </div>
      ))}
    </div>
    </BoardLit.Provider>
    </BoardPaused.Provider>
  )
}
