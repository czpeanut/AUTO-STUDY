'use client'

// 俐落向量動態板書：零手繪抖動、高對比數位粉筆配色、左右智慧分區（左圖右式）、
// 頂層 SVG 標註（螢光、底線、圈選、交叉劃除）與 HUD 光筆游標，支援暫停影格凍結與點擊步驟跳段。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import MathText from '@/components/Tex'
import AnimatedEquation from '@/components/teacher/AnimatedEquation'
import { AnimatedCompare, AnimatedGrammar, AnimatedTimeline } from '@/components/teacher/AnimatedLangModules'
import {
  AnimatedBalance,
  AnimatedCircuit,
  AnimatedEnergy,
  AnimatedFlow,
  AnimatedOptics,
  AnimatedReaction,
  AnimatedThermo,
  AnimatedWave,
} from '@/components/teacher/AnimatedModules'
import AnimatedVisual, { AnimatedPlot, AnimatedVector, BOARD_COLORS } from '@/components/teacher/AnimatedVisual'
import type { BoardColor, BoardOp } from '@/lib/board'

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
  const content = useMemo(
    () => ops.filter(o => o.op !== 'tip' && o.op !== 'mark' && o.op !== 'point' && o.op !== 'clear'),
    [ops],
  )
  const titleOps = useMemo(() => content.filter((o): o is Extract<Placed, { op: 'title' }> => o.op === 'title'), [content])
  const bodyOps = useMemo(() => content.filter(o => o.op !== 'title'), [content])

  const isLeft = (o: Placed) => (('zone' in o && o.zone) ? o.zone === 'left' : o.op === 'plot' || o.op === 'vector' || o.op === 'visual' || o.op === 'flow' || o.op === 'wave' || o.op === 'circuit' || o.op === 'reaction' || o.op === 'optics' || o.op === 'balance' || o.op === 'energy' || o.op === 'thermo' || o.op === 'grammar' || o.op === 'timeline' || o.op === 'compare')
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
    const hoverCls = interactive ? 'cursor-pointer rounded-md transition hover:bg-white/[0.04]' : ''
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
    if (o.op === 'cross') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-fit p-1 ${hoverCls} ${activeCls} ${panelCls}`}>
          <Cross op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'visual') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full overflow-x-auto border border-sky-400/20 bg-[#0d1f1c]/70 p-3 ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedVisual visual={o.visual} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'plot') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full overflow-x-auto border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5 ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedPlot op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'vector') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full overflow-x-auto border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5 ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedVector op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'eq') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedEquation op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'flow') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedFlow op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'wave') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedWave op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'circuit') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedCircuit op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'reaction') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedReaction op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'optics') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedOptics op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'balance') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedBalance op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'energy') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedEnergy op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'thermo') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedThermo op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'grammar') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedGrammar op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'timeline') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedTimeline op={o} ms={o.ms} />
        </div>
      )
    }
    if (o.op === 'compare') {
      return (
        <div key={o.key} data-op-id={opId} {...clickProps} className={`w-full ${hoverCls} ${activeCls} ${panelCls}`}>
          <AnimatedCompare op={o} ms={o.ms} />
        </div>
      )
    }
    return null
  }

  return (
    <div
      ref={boardRef}
      className={`chalkboard relative flex h-full min-h-[340px] flex-col overflow-hidden border-2 border-sky-600/40 p-5 text-[#f1f5f9] ${paused ? 'board-paused' : ''}`}
    >
      <style>{`
        .chalkboard { background: radial-gradient(120% 90% at 30% 20%, #1d3933, #142a26 60%, #0e201d); box-shadow: inset 0 0 36px rgba(0,0,0,.45) }
        .chalkboard::before { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .07;
          background-image: linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px); background-size: 28px 28px }
        .chalk { animation: chalk-in var(--ms, 560ms) cubic-bezier(0.22, 1, 0.36, 1) both }
        @keyframes chalk-in { from { clip-path: inset(0 100% 0 0); opacity: 0 } to { clip-path: inset(0 0 0 0); opacity: 1 } }
        .board-panel-in { animation: board-panel-in 440ms cubic-bezier(0.22, 1, 0.36, 1) both }
        @keyframes board-panel-in { from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: none } }
        .board-exit { animation: board-exit 360ms cubic-bezier(0.4, 0, 1, 1) forwards !important }
        @keyframes board-exit { from { opacity: 1; transform: none } to { opacity: 0; transform: translateY(-4px) } }
        .board-stroke { stroke-dasharray: 1; stroke-dashoffset: 1; animation: board-draw var(--dur, 450ms) cubic-bezier(0.22, 1, 0.36, 1) var(--delay, 0ms) both }
        @keyframes board-draw { to { stroke-dashoffset: 0 } }
        .board-fade { animation: board-fade var(--dur, 240ms) cubic-bezier(0.22, 1, 0.36, 1) var(--delay, 0ms) both }
        @keyframes board-fade { from { opacity: 0; transform: translateY(3px) } to { opacity: 1; transform: none } }
        .board-pop { transform-box: fill-box; transform-origin: center; animation: board-pop var(--dur, 220ms) cubic-bezier(0.22, 1, 0.36, 1) var(--delay, 0ms) both }
        @keyframes board-pop { from { opacity: 0; transform: scale(0.35) } to { opacity: 1; transform: scale(1) } }
        .board-wipe { animation: board-wipe var(--dur, 380ms) cubic-bezier(0.22, 1, 0.36, 1) var(--delay, 0ms) both }
        @keyframes board-wipe { from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0 0 0 0) } }
        .board-bar { transform-box: fill-box; animation: board-bar var(--dur, 320ms) cubic-bezier(0.22, 1, 0.36, 1) var(--delay, 0ms) both }
        @keyframes board-bar { from { transform: scaleY(0) } to { transform: scaleY(1) } }
        .board-move { animation: board-move var(--dur, 1200ms) cubic-bezier(0.25, 0.85, 0.35, 1) var(--delay, 0ms) both }
        @keyframes board-move { 0% { transform: translate(0, 0) } 100% { transform: translate(var(--dx, 0px), var(--dy, 0px)) } }
        .board-bounce { animation: board-bounce var(--dur, 1600ms) cubic-bezier(0.35, 0.1, 0.25, 1) var(--delay, 0ms) both }
        @keyframes board-bounce { 0% { transform: translate(0, 0) } 48% { transform: translate(var(--dx, 0px), var(--dy, 0px)) } 54% { transform: translate(var(--dx, 0px), var(--dy, 0px)) } 100% { transform: translate(0, 0) } }
        .board-impact { transform-box: fill-box; transform-origin: center; animation: board-impact var(--dur, 520ms) cubic-bezier(0.16, 1, 0.3, 1) var(--delay, 0ms) both }
        @keyframes board-impact { 0% { opacity: 0; transform: scale(0.25) } 28% { opacity: 0.95; transform: scale(1) } 100% { opacity: 0; transform: scale(1.75) } }
        .board-bounce-loop { animation: board-bounce-loop var(--dur, 2200ms) linear var(--delay, 0ms) infinite both }
        @keyframes board-bounce-loop {
          0% { opacity: 0; transform: translate(0, 0) scale(0.85); animation-timing-function: ease-out }
          10% { opacity: 1; transform: translate(0, 0) scale(1); animation-timing-function: cubic-bezier(0.32, 0, 0.72, 0.55) }
          46% { opacity: 1; transform: translate(var(--dx, 0px), var(--dy, 0px)) scale(1); animation-timing-function: cubic-bezier(0.22, 0.75, 0.45, 1) }
          82% { opacity: 0; transform: translate(0, 0) scale(0.9) }
          100% { opacity: 0; transform: translate(0, 0) scale(0.9) }
        }
        .board-impact-loop { transform-box: fill-box; transform-origin: center; animation: board-impact-loop var(--dur, 2200ms) linear var(--delay, 0ms) infinite both }
        @keyframes board-impact-loop {
          0%, 44% { opacity: 0; transform: scale(0.25) }
          46% { opacity: 0.95; transform: scale(0.65); animation-timing-function: cubic-bezier(0.16, 1, 0.3, 1) }
          68% { opacity: 0; transform: scale(1.85) }
          100% { opacity: 0; transform: scale(1.85) }
        }
        .board-arrow-loop { animation: board-arrow-loop var(--dur, 2200ms) linear var(--delay, 0ms) infinite both }
        @keyframes board-arrow-loop {
          0%, 44% { opacity: 0; transform: scale(0.3) }
          52% { opacity: 1; transform: scale(1) }
          78% { opacity: 1; transform: scale(1) }
          90%, 100% { opacity: 0; transform: scale(1) }
        }
        .board-arrow-label-loop { animation: board-arrow-label-loop var(--dur, 2200ms) linear var(--delay, 0ms) infinite both }
        @keyframes board-arrow-label-loop {
          0%, 46% { opacity: 0 }
          54% { opacity: 1 }
          78% { opacity: 1 }
          90%, 100% { opacity: 0 }
        }
        .board-zoom-out { transform-box: fill-box; transform-origin: center; animation: board-zoom-out 720ms cubic-bezier(0.22, 1, 0.36, 1) both }
        @keyframes board-zoom-out { from { opacity: 0.4; transform: scale(1.26) } to { opacity: 1; transform: scale(1) } }
        .board-swarm-ball { animation: board-swarm-ball var(--dur, 1700ms) linear var(--delay, 0ms) infinite both }
        @keyframes board-swarm-ball {
          0% { opacity: 0; transform: translate(0, 0) }
          10% { opacity: 0.95; transform: translate(0, 0); animation-timing-function: ease-in }
          48% { opacity: 0.95; transform: translate(var(--dx, 0px), var(--dy, 0px)); animation-timing-function: ease-out }
          86% { opacity: 0; transform: translate(var(--rx, 0px), var(--ry, 0px)) }
          100% { opacity: 0; transform: translate(var(--rx, 0px), var(--ry, 0px)) }
        }
        .board-swarm-arrow { animation: board-swarm-arrow var(--dur, 1700ms) linear var(--delay, 0ms) infinite both }
        @keyframes board-swarm-arrow {
          0%, 45% { opacity: 0; transform: scale(0.3) }
          53% { opacity: 0.95; transform: scale(1) }
          76% { opacity: 0.85; transform: scale(1) }
          90%, 100% { opacity: 0; transform: scale(1) }
        }
        .board-sum-pulse { transform-box: fill-box; transform-origin: left center; animation: board-sum-pulse 1800ms ease-in-out 700ms infinite }
        @keyframes board-sum-pulse { 0%, 100% { transform: scale(1) } 50% { transform: scale(1.04) } }
        .board-flow-dash { animation: board-flow-dash 900ms linear infinite }
        @keyframes board-flow-dash { to { stroke-dashoffset: -16 } }
        .board-current-dash { animation: board-current-dash 750ms linear infinite }
        @keyframes board-current-dash { to { stroke-dashoffset: -20 } }
        .board-wave-shift { animation: board-wave-shift 1800ms linear infinite }
        @keyframes board-wave-shift { from { transform: translateX(-120px) } to { transform: translateX(0px) } }
        .board-wave-stand { transform-box: fill-box; transform-origin: center; animation: board-wave-stand 1600ms ease-in-out infinite }
        @keyframes board-wave-stand { 0%, 100% { transform: scaleY(1) } 50% { transform: scaleY(-1) } }
        .board-wave-bob { animation: board-wave-bob 1800ms linear infinite }
        @keyframes board-wave-bob {
          0% { transform: translateY(0px) }
          6.25% { transform: translateY(13.78px) }
          12.5% { transform: translateY(25.46px) }
          18.75% { transform: translateY(33.26px) }
          25% { transform: translateY(36px) }
          31.25% { transform: translateY(33.26px) }
          37.5% { transform: translateY(25.46px) }
          43.75% { transform: translateY(13.78px) }
          50% { transform: translateY(0px) }
          56.25% { transform: translateY(-13.78px) }
          62.5% { transform: translateY(-25.46px) }
          68.75% { transform: translateY(-33.26px) }
          75% { transform: translateY(-36px) }
          81.25% { transform: translateY(-33.26px) }
          87.5% { transform: translateY(-25.46px) }
          93.75% { transform: translateY(-13.78px) }
          100% { transform: translateY(0px) }
        }
        .board-wave-long { animation: board-wave-long 1440ms ease-in-out var(--delay, 0ms) infinite }
        @keyframes board-wave-long { 0%, 100% { transform: translateX(-8px) } 50% { transform: translateX(8px) } }
        .board-react-drift { animation: board-react-drift 2200ms ease-in-out var(--delay, 0ms) infinite alternate }
        @keyframes board-react-drift { from { transform: translateX(0) } to { transform: translateX(96px) } }
        .board-balance-beam { animation: board-balance-beam var(--dur, 1100ms) cubic-bezier(0.22, 1, 0.36, 1) both }
        @keyframes board-balance-beam { 0% { transform: rotate(-10deg) } 55% { transform: rotate(4deg) } 100% { transform: rotate(var(--tilt, 0deg)) } }
        .board-energy-bar { animation: board-energy-bar var(--dur, 1400ms) cubic-bezier(0.22, 1, 0.36, 1) both }
        @keyframes board-energy-bar { from { width: var(--from, 0%) } to { width: var(--to, 100%) } }
        .chalkboard .katex { color: inherit }
        .board-paused .chalk, .board-paused .board-panel-in, .board-paused .board-exit, .board-paused .board-stroke, .board-paused .board-fade, .board-paused .board-pop, .board-paused .board-wipe, .board-paused .board-bar, .board-paused .board-move, .board-paused .board-bounce, .board-paused .board-impact, .board-paused .board-bounce-loop, .board-paused .board-impact-loop, .board-paused .board-arrow-loop, .board-paused .board-arrow-label-loop, .board-paused .board-zoom-out, .board-paused .board-swarm-ball, .board-paused .board-swarm-arrow, .board-paused .board-sum-pulse, .board-paused .board-flow-dash, .board-paused .board-current-dash, .board-paused .board-wave-shift, .board-paused .board-wave-stand, .board-paused .board-wave-bob, .board-paused .board-wave-long, .board-paused .board-react-drift, .board-paused .board-balance-beam, .board-paused .board-energy-bar {
          animation-play-state: paused !important;
        }
        @media (prefers-reduced-motion: reduce) {
          .chalk, .board-panel-in, .board-exit, .board-stroke, .board-fade, .board-pop, .board-wipe, .board-bar, .board-move, .board-bounce, .board-impact, .board-bounce-loop, .board-impact-loop, .board-arrow-loop, .board-arrow-label-loop, .board-zoom-out, .board-swarm-ball, .board-swarm-arrow, .board-sum-pulse, .board-flow-dash, .board-current-dash, .board-wave-shift, .board-wave-stand, .board-wave-bob, .board-wave-long, .board-react-drift, .board-balance-beam, .board-energy-bar {
            animation: none !important; stroke-dashoffset: 0 !important; clip-path: none !important; opacity: 1 !important; transform: none !important;
          }
        }
      `}</style>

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
  )
}

/** 十字交乘圖：左欄首項兩個因式、右欄常數項兩個因式，俐落向量交叉線依序描繪 */
function Cross({ op, ms }: { op: Extract<BoardOp, { op: 'cross' }>; ms: number }) {
  const m = (t: string) => <MathText>{t.includes('$') ? t : `$${t}$`}</MathText>
  const dur = Math.max(700, ms)
  const fStyle = (d: number) => ({ ['--dur' as string]: '220ms', ['--delay' as string]: `${Math.round(d)}ms` }) as React.CSSProperties
  return (
    <div className="w-fit">
      <div className="grid grid-cols-[auto_96px_auto] grid-rows-2 items-center gap-x-2 text-xl">
        <div className="board-fade text-right" style={fStyle(0)}>{m(op.left[0])}</div>
        <svg className="row-span-2 h-[88px] w-[96px]" viewBox="0 0 96 88" aria-hidden>
          <path
            d="M6,16 L90,72"
            pathLength={1}
            fill="none"
            stroke="#38bdf8"
            strokeWidth={2.5}
            strokeLinecap="round"
            className="board-stroke"
            style={{ ['--dur' as string]: `${Math.round(dur * 0.42)}ms`, ['--delay' as string]: `${Math.round(dur * 0.22)}ms` }}
          />
          <path
            d="M6,72 L90,16"
            pathLength={1}
            fill="none"
            stroke="#fcd34d"
            strokeWidth={2.5}
            strokeLinecap="round"
            className="board-stroke"
            style={{ ['--dur' as string]: `${Math.round(dur * 0.42)}ms`, ['--delay' as string]: `${Math.round(dur * 0.5)}ms` }}
          />
        </svg>
        <div className="board-fade" style={fStyle(dur * 0.08)}>{m(op.right[0])}</div>
        <div className="board-fade text-right" style={fStyle(dur * 0.14)}>{m(op.left[1])}</div>
        <div className="board-fade" style={fStyle(dur * 0.18)}>{m(op.right[1])}</div>
      </div>
      {op.check && (
        <div className="board-fade mt-1 text-lg text-[#fcd34d]" style={fStyle(dur * 0.78)}>
          {m(op.check)}
        </div>
      )}
      {op.result && (
        <div className="board-fade mt-1 w-fit border-2 border-[#fb7185] bg-[#fb7185]/10 px-3 py-0.5 text-lg font-bold text-[#fecdd3]" style={fStyle(dur * 0.9)}>
          {m(op.result)}
        </div>
      )}
    </div>
  )
}
