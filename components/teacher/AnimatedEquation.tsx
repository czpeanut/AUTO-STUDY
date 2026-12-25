'use client'

// 動態等式移項變號元件：
// 1. 原式登場：要移項的幾個項目以不同高對比顏色＋虛線底標記區分；
// 2. 飛越等號＋變號：實測來源與目標位置座標，讓每個移項沿弧線飛越「=」，於中點翻轉正負號（+ ↔ -）後精準落位；
// 3. 目標式與結論：移過來的項保留對應顏色方便對照，完全支援 .board-paused 任意影格凍結。
import { useEffect, useMemo, useRef, useState } from 'react'
import MathText from '@/components/Tex'
import { BOARD_COLORS } from '@/components/teacher/AnimatedVisual'
import type { BoardColor, BoardOp, EqTerm } from '@/lib/board'

type EqOp = Extract<BoardOp, { op: 'eq' }>
type MoveItem = {
  id: number
  term: EqTerm
  color: BoardColor
  origTex: string
  flippedTex: string
  dir: 'left' | 'right'
}
type Flight = { dx: number; dy: number; x: number; y: number; w: number; h: number }

const PALETTE: BoardColor[] = ['sky', 'yellow', 'red', 'emerald']
const r2 = (n: number) => Math.round(n * 100) / 100

function fmtFirstTerm(tex: string): string {
  const t = tex.trim()
  return t.startsWith('+') ? t.slice(1).trimStart() : t
}

export default function AnimatedEquation({ op, ms }: { op: EqOp; ms: number }) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const [flights, setFlights] = useState<Record<number, Flight>>({})
  const [stageH, setStageH] = useState<number>(40)
  const [arcPath, setArcPath] = useState<{ d: string; head: string } | null>(null)

  const total = Math.max(2400, ms)

  const { moves, srcLhs, srcRhs, dstLhs, dstRhs } = useMemo(() => {
    const mv: MoveItem[] = []
    let colorIdx = 0
    const nextColor = (c?: BoardColor): BoardColor => c ?? PALETTE[colorIdx++ % PALETTE.length]

    const sL = op.lhs.map(t => {
      if (t.moveTo === 'right') {
        const color = nextColor(t.color)
        const id = mv.length
        mv.push({ id, term: t, color, origTex: t.tex, flippedTex: t.flippedTex ?? `-${fmtFirstTerm(t.tex)}`, dir: 'right' })
        return { term: t, color, moveId: id }
      }
      return { term: t, color: t.color ?? ('white' as BoardColor), moveId: null as number | null }
    })

    const sR = op.rhs.map(t => {
      if (t.moveTo === 'left') {
        const color = nextColor(t.color)
        const id = mv.length
        mv.push({ id, term: t, color, origTex: t.tex, flippedTex: t.flippedTex ?? `-${fmtFirstTerm(t.tex)}`, dir: 'left' })
        return { term: t, color, moveId: id }
      }
      return { term: t, color: t.color ?? ('white' as BoardColor), moveId: null as number | null }
    })

    const stayL = sL.filter(x => x.moveId === null).map(x => ({ tex: x.term.tex, color: x.color, moveId: null as number | null }))
    const stayR = sR.filter(x => x.moveId === null).map(x => ({ tex: x.term.tex, color: x.color, moveId: null as number | null }))
    const movedToL = mv.filter(m => m.dir === 'left').map(m => ({ tex: m.flippedTex, color: m.color, moveId: m.id as number | null }))
    const movedToR = mv.filter(m => m.dir === 'right').map(m => ({ tex: m.flippedTex, color: m.color, moveId: m.id as number | null }))

    return {
      moves: mv,
      srcLhs: sL,
      srcRhs: sR,
      dstLhs: [...stayL, ...movedToL],
      dstRhs: [...stayR, ...movedToR],
    }
  }, [op.lhs, op.rhs])

  useEffect(() => {
    const measure = () => {
      const root = wrapRef.current
      if (!root) return
      const rb = root.getBoundingClientRect()
      const srcRow = root.querySelector<HTMLElement>('[data-eq-row="src"]')
      const dstRow = root.querySelector<HTMLElement>('[data-eq-row="dst"]')
      if (srcRow && dstRow) {
        setStageH(Math.max(36, Math.ceil(Math.max(srcRow.getBoundingClientRect().height, dstRow.getBoundingClientRect().height))))
      }

      const next: Record<number, Flight> = {}
      let firstSrc: { x: number; y: number } | null = null
      let firstDst: { x: number; y: number } | null = null

      for (const m of moves) {
        const sEl = root.querySelector<HTMLElement>(`[data-eq-src="${m.id}"]`)
        const dEl = root.querySelector<HTMLElement>(`[data-eq-dst="${m.id}"]`)
        if (!sEl || !dEl) continue
        const sb = sEl.getBoundingClientRect()
        const db = dEl.getBoundingClientRect()
        const sx = r2(sb.left - rb.left)
        const sy = r2(sb.top - rb.top)
        const dx = r2(db.left - sb.left)
        const dy = r2(db.top - sb.top)
        next[m.id] = { x: sx, y: sy, dx, dy, w: r2(Math.max(sb.width, db.width)), h: r2(sb.height) }
        if (!firstSrc) {
          firstSrc = { x: r2(sb.left - rb.left + sb.width / 2), y: r2(sb.top - rb.top) }
          firstDst = { x: r2(db.left - rb.left + db.width / 2), y: r2(db.top - rb.top) }
        }
      }
      setFlights(next)

      if (firstSrc && firstDst) {
        const startX = firstSrc.x
        const startY = Math.max(10, firstSrc.y - 2)
        const endX = firstDst.x
        const endY = Math.max(10, firstDst.y - 2)
        const ctrlX = r2((startX + endX) / 2)
        const ctrlY = r2(Math.max(4, Math.min(startY, endY) - 26))
        const ux = endX - ctrlX, uy = endY - ctrlY
        const len = Math.hypot(ux, uy) || 1
        const nx = ux / len, ny = uy / len
        const head = `M${r2(endX - nx * 7 + ny * 4)},${r2(endY - ny * 7 - nx * 4)} L${r2(endX)},${r2(endY)} L${r2(endX - nx * 7 - ny * 4)},${r2(endY - ny * 7 + nx * 4)}`
        setArcPath({ d: `M${startX},${startY} Q${ctrlX},${ctrlY} ${endX},${endY}`, head })
      }
    }

    let r1 = 0, r2id = 0
    r1 = requestAnimationFrame(() => {
      measure()
      r2id = requestAnimationFrame(measure)
    })
    const ro = wrapRef.current ? new ResizeObserver(measure) : null
    if (wrapRef.current && ro) ro.observe(wrapRef.current)
    return () => {
      cancelAnimationFrame(r1)
      cancelAnimationFrame(r2id)
      ro?.disconnect()
    }
  }, [moves])

  const flyBaseDelay = Math.round(total * 0.22)
  const flyStagger = Math.min(260, Math.round((total * 0.16) / Math.max(1, moves.length)))
  const flyDur = Math.max(950, Math.round(total * 0.44))
  const landTime = flyBaseDelay + Math.max(0, moves.length - 1) * flyStagger + flyDur

  return (
    <div ref={wrapRef} className="relative w-full max-w-full overflow-x-auto border border-sky-400/25 bg-[#0d1f1c]/75 px-4 pb-3 pt-9">
      <style>{`
        @keyframes eq-fly {
          0%   { transform: translate3d(0, 0, 0) scale(1); opacity: 0; }
          10%  { transform: translate3d(0, -6px, 0) scale(1.08); opacity: 1; }
          50%  { transform: translate3d(calc(var(--dx) * 0.5), calc(var(--dy) * 0.5 - 32px), 0) scale(1.16); opacity: 1; }
          90%  { transform: translate3d(var(--dx), var(--dy), 0) scale(1.04); opacity: 1; }
          100% { transform: translate3d(var(--dx), var(--dy), 0) scale(1); opacity: 0; }
        }
        @keyframes eq-orig-out {
          0%, 44% { opacity: 1; }
          54%, 100% { opacity: 0; }
        }
        @keyframes eq-flip-in {
          0%, 46% { opacity: 0; }
          56%, 100% { opacity: 1; }
        }
        @keyframes eq-src-lift {
          0%, 10% { opacity: 1; }
          25%, 100% { opacity: 0; }
        }
        @keyframes eq-row-out {
          0%, 72% { opacity: 1; }
          100% { opacity: 0; }
        }
        @keyframes eq-row-in {
          0%, 72% { opacity: 0; }
          100% { opacity: 1; }
        }
        .eq-fly-box { animation: eq-fly var(--dur, 1100ms) cubic-bezier(0.22, 1, 0.36, 1) var(--delay, 0ms) both; }
        .eq-orig-out { animation: eq-orig-out var(--dur, 1100ms) linear var(--delay, 0ms) both; }
        .eq-flip-in { animation: eq-flip-in var(--dur, 1100ms) linear var(--delay, 0ms) both; }
        .eq-src-lift { animation: eq-src-lift var(--dur, 1100ms) ease-out var(--delay, 0ms) both; }
        .eq-row-out { animation: eq-row-out var(--dur, 600ms) ease-out var(--delay, 0ms) both; }
        .eq-row-in { animation: eq-row-in var(--dur, 600ms) ease-in var(--delay, 0ms) both; }
        .board-paused .eq-fly-box, .board-paused .eq-orig-out, .board-paused .eq-flip-in, .board-paused .eq-src-lift, .board-paused .eq-row-out, .board-paused .eq-row-in {
          animation-play-state: paused !important;
        }
      `}</style>

      {/* 上方弧線提示：從原位置跨過等號飛到對側 */}
      {arcPath && (
        <svg className="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden>
          <path
            d={arcPath.d}
            pathLength={1}
            fill="none"
            stroke="#fcd34d"
            strokeWidth={1.8}
            strokeDasharray="4 3"
            className="board-stroke"
            style={{ ['--dur' as string]: `${Math.round(total * 0.28)}ms`, ['--delay' as string]: `${Math.round(flyBaseDelay * 0.7)}ms` }}
          />
          <path
            d={arcPath.head}
            pathLength={1}
            fill="none"
            stroke="#fcd34d"
            strokeWidth={1.8}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="board-stroke"
            style={{ ['--dur' as string]: '180ms', ['--delay' as string]: `${Math.round(flyBaseDelay * 0.7 + total * 0.22)}ms` }}
          />
        </svg>
      )}
      {op.note && (
        <span
          className="board-fade absolute right-3 top-1.5 border border-amber-400/45 bg-amber-400/15 px-2 py-0.5 text-[11px] font-bold text-[#fcd34d]"
          style={{ ['--dur' as string]: '240ms', ['--delay' as string]: `${Math.round(flyBaseDelay * 0.6)}ms` }}
        >
          {op.note}
        </span>
      )}

      {/* 同列疊合舞台：原式與移項後等式在同一水平線切換，讓項明顯從等號一側跨到另一側 */}
      <div className="relative" style={{ minHeight: `${stageH}px` }}>
        {/* 移項前（原式）：移項起飛後隱藏，保留留守項直到切換完成 */}
        <div
          data-eq-row="src"
          className="eq-row-out absolute left-0 top-0 flex w-full flex-wrap items-center gap-x-1.5 gap-y-1 text-lg"
          style={{ ['--dur' as string]: '320ms', ['--delay' as string]: `${flyBaseDelay}ms` }}
        >
          {srcLhs.map((item, idx) => {
            const hex = BOARD_COLORS[item.color]
            const texStr = idx === 0 ? fmtFirstTerm(item.term.tex) : item.term.tex
            return (
              <span
                key={`sl${idx}`}
                data-eq-src={item.moveId ?? undefined}
                className={item.moveId != null ? 'eq-src-lift inline-block border-b border-dashed px-1' : 'inline-block'}
                style={{
                  color: hex,
                  ...(item.moveId != null ? { backgroundColor: `${hex}1f`, borderColor: hex, ['--dur' as string]: `${flyDur}ms`, ['--delay' as string]: `${flyBaseDelay + item.moveId * flyStagger}ms` } : {}),
                }}
              >
                <MathText>{`$${texStr}$`}</MathText>
              </span>
            )
          })}
          <span data-eq-sign="src" className="px-1 font-bold text-[#f1f5f9]">{op.rel ?? '='}</span>
          {srcRhs.map((item, idx) => {
            const hex = BOARD_COLORS[item.color]
            const texStr = idx === 0 ? fmtFirstTerm(item.term.tex) : item.term.tex
            return (
              <span
                key={`sr${idx}`}
                data-eq-src={item.moveId ?? undefined}
                className={item.moveId != null ? 'eq-src-lift inline-block border-b border-dashed px-1' : 'inline-block'}
                style={{
                  color: hex,
                  ...(item.moveId != null ? { backgroundColor: `${hex}1f`, borderColor: hex, ['--dur' as string]: `${flyDur}ms`, ['--delay' as string]: `${flyBaseDelay + item.moveId * flyStagger}ms` } : {}),
                }}
              >
                <MathText>{`$${texStr}$`}</MathText>
              </span>
            )
          })}
        </div>

        {/* 移項後（目標式）：同一水平線接手顯示留守項與落地變號項 */}
        <div data-eq-row="dst" className="relative flex w-full flex-wrap items-center gap-x-1.5 gap-y-1 text-lg">
          {dstLhs.length === 0 ? (
            <span className="eq-row-in font-bold text-[#94a3b8]" style={{ ['--dur' as string]: '280ms', ['--delay' as string]: `${Math.round(flyBaseDelay + flyDur * 0.4)}ms` }}>
              <MathText>{'$0$'}</MathText>
            </span>
          ) : (
            dstLhs.map((item, idx) => {
              const hex = BOARD_COLORS[item.color]
              const texStr = idx === 0 ? fmtFirstTerm(item.tex) : item.tex
              const isMoved = item.moveId != null
              const delay = isMoved ? flyBaseDelay + item.moveId! * flyStagger + Math.round(flyDur * 0.85) : flyBaseDelay
              return (
                <span
                  key={`dl${idx}`}
                  data-eq-dst={item.moveId ?? undefined}
                  className={`eq-row-in inline-block ${isMoved ? 'border-b-2 px-1 font-bold' : ''}`}
                  style={{
                    color: hex,
                    ...(isMoved ? { backgroundColor: `${hex}22`, borderColor: hex } : {}),
                    ['--dur' as string]: '260ms',
                    ['--delay' as string]: `${delay}ms`,
                  }}
                >
                  <MathText>{`$${texStr}$`}</MathText>
                </span>
              )
            })
          )}
          <span className="eq-row-in px-1 font-bold text-[#f1f5f9]" style={{ ['--dur' as string]: '260ms', ['--delay' as string]: `${flyBaseDelay}ms` }}>{op.rel ?? '='}</span>
          {dstRhs.length === 0 ? (
            <span className="eq-row-in font-bold text-[#94a3b8]" style={{ ['--dur' as string]: '280ms', ['--delay' as string]: `${Math.round(flyBaseDelay + flyDur * 0.4)}ms` }}>
              <MathText>{'$0$'}</MathText>
            </span>
          ) : (
            dstRhs.map((item, idx) => {
              const hex = BOARD_COLORS[item.color]
              const texStr = idx === 0 ? fmtFirstTerm(item.tex) : item.tex
              const isMoved = item.moveId != null
              const delay = isMoved ? flyBaseDelay + item.moveId! * flyStagger + Math.round(flyDur * 0.85) : flyBaseDelay
              return (
                <span
                  key={`dr${idx}`}
                  data-eq-dst={item.moveId ?? undefined}
                  className={`eq-row-in inline-block ${isMoved ? 'border-b-2 px-1 font-bold' : ''}`}
                  style={{
                    color: hex,
                    ...(isMoved ? { backgroundColor: `${hex}22`, borderColor: hex } : {}),
                    ['--dur' as string]: '260ms',
                    ['--delay' as string]: `${delay}ms`,
                  }}
                >
                  <MathText>{`$${texStr}$`}</MathText>
                </span>
              )
            })
          )}
        </div>
      </div>

      {/* 下方（選用）：合併同類項後的整理結果 */}
      {op.result && (
        <div
          className="board-fade mt-2.5 w-fit border-l-2 border-[#fcd34d] pl-2.5 text-lg font-bold text-[#fcd34d]"
          style={{ ['--dur' as string]: '320ms', ['--delay' as string]: `${Math.round(landTime + 180)}ms` }}
        >
          <MathText>{op.result}</MathText>
        </div>
      )}

      {/* 飛行替身層：每個移項沿弧線飛越等號並於中點翻轉符號 */}
      {moves.map(m => {
        const f = flights[m.id]
        if (!f) return null
        const hex = BOARD_COLORS[m.color]
        const delay = flyBaseDelay + m.id * flyStagger
        const vars = {
          ['--dx' as string]: `${f.dx}px`,
          ['--dy' as string]: `${f.dy}px`,
          ['--dur' as string]: `${flyDur}ms`,
          ['--delay' as string]: `${delay}ms`,
        } as React.CSSProperties
        return (
          <div
            key={`fly${m.id}`}
            className="eq-fly-box pointer-events-none absolute left-0 top-0 z-10 border px-1 text-lg font-bold shadow-lg"
            style={{
              left: `${f.x}px`,
              top: `${f.y}px`,
              minWidth: `${f.w}px`,
              height: `${f.h}px`,
              color: hex,
              borderColor: hex,
              backgroundColor: '#102420',
              ...vars,
            }}
            aria-hidden
          >
            <span className="relative block">
              <span className="eq-orig-out inline-block" style={vars}>
                <MathText>{`$${m.origTex}$`}</MathText>
              </span>
              <span className="eq-flip-in absolute left-0 top-0 inline-block whitespace-nowrap" style={vars}>
                <MathText>{`$${m.flippedTex}$`}</MathText>
              </span>
            </span>
          </div>
        )
      })}
    </div>
  )
}
