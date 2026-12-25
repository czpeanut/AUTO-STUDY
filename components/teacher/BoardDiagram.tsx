'use client'

// 一個板書動作 → 對應的動畫元件。黑板（Chalkboard）和課本版筆記（LessonNotes）共用。
import MathText from '@/components/Tex'
import AnimatedEquation from '@/components/teacher/AnimatedEquation'
import { AnimatedDerive, AnimatedMotion, BoardCard, ParamPlot } from '@/components/teacher/AnimatedDynamics'
import { AnimatedCompare, AnimatedGrammar, AnimatedTimeline } from '@/components/teacher/AnimatedLangModules'
import { AnimatedModel } from '@/components/teacher/AnimatedModels'
import { AnimatedSolid } from '@/components/teacher/AnimatedSolid'
import { AnimatedBalance, AnimatedCircuit, AnimatedEnergy, AnimatedFlow, AnimatedOptics, AnimatedReaction, AnimatedThermo, AnimatedWave } from '@/components/teacher/AnimatedModules'
import AnimatedVisual, { AnimatedPlot, AnimatedVector } from '@/components/teacher/AnimatedVisual'
import type { BoardOp } from '@/lib/board'

const FRAME = 'w-full overflow-x-auto border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5'

export default function BoardDiagram({ op, ms }: { op: BoardOp; ms: number }) {
  switch (op.op) {
    case 'visual': return <div className={FRAME}><AnimatedVisual visual={op.visual} ms={ms} /></div>
    case 'plot': return <div className={FRAME}>{op.param ? <ParamPlot op={op} ms={ms} /> : <AnimatedPlot op={op} ms={ms} />}</div>
    case 'vector': return <div className={FRAME}><AnimatedVector op={op} ms={ms} /></div>
    case 'eq': return <AnimatedEquation op={op} ms={ms} />
    case 'flow': return <AnimatedFlow op={op} ms={ms} />
    case 'wave': return <AnimatedWave op={op} ms={ms} />
    case 'circuit': return <AnimatedCircuit op={op} ms={ms} />
    case 'reaction': return <AnimatedReaction op={op} ms={ms} />
    case 'optics': return <AnimatedOptics op={op} ms={ms} />
    case 'balance': return <AnimatedBalance op={op} ms={ms} />
    case 'energy': return <AnimatedEnergy op={op} ms={ms} />
    case 'model': return <div className={FRAME}><AnimatedModel op={op} ms={ms} /></div>
    case 'solid': return <div className={FRAME}><AnimatedSolid op={op} ms={ms} /></div>
    case 'thermo': return <AnimatedThermo op={op} ms={ms} />
    case 'grammar': return <AnimatedGrammar op={op} ms={ms} />
    case 'timeline': return <AnimatedTimeline op={op} ms={ms} />
    case 'compare': return <AnimatedCompare op={op} ms={ms} />
    case 'motion': return <AnimatedMotion op={op} ms={ms} />
    case 'card': return <BoardCard op={op} ms={ms} />
    case 'derive': return <AnimatedDerive op={op} ms={ms} />
    case 'cross': return <Cross op={op} ms={ms} />
  }
  return null
}

/** 板書動畫的 CSS（黑板上用一次即可） */
export function BoardStyles() {
  return <style>{CSS}</style>
}

const CSS = `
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
      `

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
