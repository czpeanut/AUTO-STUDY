'use client'

// 課本方框、逐步推導，以及「會動、學生也能自己拖」的模組：參數函數圖、直線運動模擬。
import { createContext, useContext, useEffect, useRef, useState } from 'react'
import MathText from '@/components/Tex'
import { AnimatedPlot, BOARD_COLORS } from '@/components/teacher/AnimatedVisual'
import { bindParam, motionAt } from '@/lib/board-plot'
import { CARD_KINDS, type BoardOp, type CardKind } from '@/lib/board'

/** 黑板暫停時，用 JS 跑的動畫也要停 */
export const BoardPaused = createContext(false)
/** 旁白正在講、被圈選或指到的 id；會轉動的立體圖自己把那條線變亮，不用黑板上固定位置的圈 */
export const BoardLit = createContext<string[]>([])

const r2 = (n: number) => Math.round(n * 100) / 100
const delayStyle = (delay: number, dur = 320) => ({ ['--dur' as string]: `${Math.round(dur)}ms`, ['--delay' as string]: `${Math.round(delay)}ms` }) as React.CSSProperties
const show = (n: number) => String(Math.round(n * 10) / 10).replace('-', '−')

/** 0→1 的進度：先等 delay，再花 dur 跑完；學生一拖就停止自動播放 */
export function useSweep(delay: number, dur: number) {
  const paused = useContext(BoardPaused)
  const [t, setT] = useState(0)
  const elapsed = useRef(0)
  const manual = useRef(false)
  useEffect(() => {
    if (paused || manual.current || elapsed.current >= delay + dur) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) { elapsed.current = delay + dur; setT(1); return }
    let raf = 0, last = performance.now()
    const tick = (now: number) => {
      elapsed.current += Math.min(80, now - last); last = now
      const p = Math.min(1, Math.max(0, (elapsed.current - delay) / dur))
      setT(p)
      if (p < 1 && !manual.current) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [paused, delay, dur])
  const drag = (v: number) => { manual.current = true; setT(v) }
  return [t, drag] as const
}

export function Slider({ t, onDrag, label, value }: { t: number; onDrag: (v: number) => void; label: string; value: string }) {
  return (
    <label className="mt-1.5 flex cursor-default items-center gap-2 border-t border-white/10 pt-1.5 text-xs text-slate-300" onClick={e => e.stopPropagation()}>
      <span className="min-w-[84px] font-mono-num text-sm font-bold text-[#fcd34d]">{label} = {value}</span>
      <input
        type="range" min={0} max={1000} value={Math.round(t * 1000)} aria-label={`拖動 ${label}`}
        onChange={e => onDrag(Number(e.target.value) / 1000)}
        className="h-6 min-w-0 flex-1 cursor-pointer accent-[#fcd34d]"
      />
      <span className="shrink-0">拖拖看</span>
    </label>
  )
}

/** 帶參數的函數圖：圖形隨參數連續變化，起點留下淡淡的虛線方便比較 */
export function ParamPlot({ op, ms }: { op: Extract<BoardOp, { op: 'plot' }>; ms: number }) {
  const p = op.param!
  const draw = Math.max(1600, ms * 0.35)
  const [t, drag] = useSweep(draw, Math.max(1800, ms * 0.55))
  const v = Math.round((p.from + (p.to - p.from) * t) * 100) / 100
  const at = (val: number) => op.funcs.map(f => (f.expr ? { ...f, expr: bindParam(f.expr, p.name, val) } : f))
  const ghosts = t > 0 ? op.funcs.filter(f => f.expr && bindParam(f.expr, p.name, 1) !== f.expr)
    .map(f => ({ expr: bindParam(f.expr!, p.name, p.from), color: 'white' as const, dashed: true })) : []
  const bound = { ...op, funcs: [...at(v), ...ghosts], marks: t >= 1 ? op.marks : undefined }
  return (
    <div>
      <AnimatedPlot op={bound} ms={draw} />
      <Slider t={t} onDrag={drag} label={p.label ?? p.name} value={show(v)} />
    </div>
  )
}

/** 等加速度直線運動：小車每秒留一個影子，v–t 圖同步長出來，底下面積就是位移 */
export function AnimatedMotion({ op, ms }: { op: Extract<BoardOp, { op: 'motion' }>; ms: number }) {
  const [t, drag] = useSweep(500, Math.max(3000, ms))
  const { v0, a, duration: T } = op
  const time = T * t
  const now = motionAt(v0, a, time)
  const turn = a !== 0 && -v0 / a > 0 && -v0 / a < T ? [-v0 / a] : []
  const keyX = [0, T, ...turn].map(s => motionAt(v0, a, s).x)
  const xMin = Math.min(...keyX), xMax = Math.max(...keyX)
  const vEnd = v0 + a * T
  const vMin = Math.min(0, v0, vEnd), vMax = Math.max(0, v0, vEnd)
  const W = 380, L = 44, R = W - 46
  const px = (x: number) => r2(L + ((x - xMin) / (xMax - xMin || 1)) * (R - L))
  const top = 98, bottom = 214
  const tx = (s: number) => r2(L + (s / T) * (R - L))
  const vy = (v: number) => r2(bottom - ((v - vMin) / (vMax - vMin || 1)) * (bottom - top))
  const every = Math.max(1, Math.ceil(T / 6))
  const secs = Array.from({ length: Math.floor(T / every) + 1 }, (_, i) => i * every)
  // v 中途變號時，面積要分成上下兩塊三角形，直接用折線圍出來
  const area = `M${tx(0)},${vy(0)} L${tx(0)},${vy(v0)} L${tx(time)},${vy(now.v)} L${tx(time)},${vy(0)} Z`
  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} 246`} className="h-auto w-full max-w-[440px] select-none">
        <line x1={L - 14} y1={52} x2={R + 14} y2={52} stroke="#94a3b8" strokeWidth={1.6} />
        {secs.filter(s => s <= time + 1e-6).map(s => (
          <g key={s}>
            <circle cx={px(motionAt(v0, a, s).x)} cy={52} r={3} fill="#38bdf8" fillOpacity={0.8} />
            <text x={px(motionAt(v0, a, s).x)} y={66} fill="#94a3b8" fontSize={9} textAnchor="middle">{s}s</text>
          </g>
        ))}
        <g transform={`translate(${px(now.x)},0)`}>
          <rect x={-15} y={30} width={30} height={13} fill="#38bdf8" />
          <circle cx={-8} cy={46} r={4.5} fill="#142a26" stroke="#38bdf8" strokeWidth={2} />
          <circle cx={8} cy={46} r={4.5} fill="#142a26" stroke="#38bdf8" strokeWidth={2} />
          {Math.abs(now.v) > 0.01 && (() => {
            const len = (now.v / Math.max(Math.abs(v0), Math.abs(vEnd))) * 34, d = Math.sign(len)
            return <path d={`M0,21 L${r2(len)},21 M${r2(len - d * 5)},17 L${r2(len)},21 L${r2(len - d * 5)},25`} fill="none" stroke="#fcd34d" strokeWidth={2.2} />
          })()}
        </g>
        {op.label && <text x={L - 14} y={13} fill="#38bdf8" fontSize={11} fontWeight={700}>{op.label}</text>}
        <text x={R + 14} y={13} fill="#f1f5f9" fontSize={11} fontWeight={700} textAnchor="end">
          {`t = ${show(time)} s　v = ${show(now.v)} m/s　位移 = ${show(now.x)} m`}
        </text>

        <path d={area} fill="#34d399" fillOpacity={0.25} />
        <line x1={L} y1={vy(0)} x2={R + 12} y2={vy(0)} stroke="#cbd5e1" strokeWidth={1.4} />
        <line x1={L} y1={bottom + 4} x2={L} y2={top - 12} stroke="#cbd5e1" strokeWidth={1.4} />
        <line x1={tx(0)} y1={vy(v0)} x2={tx(time)} y2={vy(now.v)} stroke="#fcd34d" strokeWidth={2.6} />
        <circle cx={tx(time)} cy={vy(now.v)} r={4} fill="#fcd34d" />
        <text x={L + 6} y={top - 6} fill="#cbd5e1" fontSize={10}>v (m/s)</text>
        <text x={R + 12} y={bottom + 28} fill="#cbd5e1" fontSize={10} textAnchor="end">t (s)</text>
        {[...new Set([v0, vEnd])].map(v => <text key={v} x={L - 6} y={vy(v) + 3.5} fill="#fcd34d" fontSize={10} textAnchor="end">{show(v)}</text>)}
        {secs.map(s => <text key={s} x={tx(s)} y={bottom + 16} fill="#94a3b8" fontSize={10} textAnchor="middle">{s}</text>)}
      </svg>
      <Slider t={t} onDrag={drag} label="t" value={`${show(time)}s`} />
    </div>
  )
}

const CARD_TONE: Record<CardKind, string> = {
  definition: BOARD_COLORS.sky, theorem: BOARD_COLORS.emerald, formula: BOARD_COLORS.yellow, keypoint: BOARD_COLORS.white, mistake: BOARD_COLORS.red,
}

/** 課本方框：定義、性質、公式、重點、易錯 */
export function BoardCard({ op, ms }: { op: Extract<BoardOp, { op: 'card' }>; ms: number }) {
  const c = CARD_TONE[op.kind]
  const step = Math.min(500, ms / (op.lines.length + 1))
  return (
    <div className="border" style={{ borderColor: `${c}88`, backgroundColor: `${c}12` }}>
      <div className="flex items-center gap-2 border-b px-3 py-1 text-sm font-bold" style={{ borderColor: `${c}44`, color: c }}>
        <span className="px-1.5 text-xs text-[#0e201d]" style={{ backgroundColor: c }}>{CARD_KINDS[op.kind]}</span>
        {op.head && <MathText>{op.head}</MathText>}
      </div>
      <div className="space-y-1 px-3 py-2 text-base leading-relaxed text-[#f1f5f9]">
        {op.lines.map((l, i) => <div key={i} className="board-fade" style={delayStyle((i + 1) * step)}><MathText>{l}</MathText></div>)}
      </div>
    </div>
  )
}

/** 逐步推導：一行一步，理由寫在右邊，最後一行標成結果 */
export function AnimatedDerive({ op, ms }: { op: Extract<BoardOp, { op: 'derive' }>; ms: number }) {
  // 瞬間重建（跳段）時 ms 很小，全部一起出現
  const at = op.steps.map((_, i) => op.stepAt?.[i] ?? (i * ms) / op.steps.length), step = Math.min(1100, ms / op.steps.length)
  return (
    <div className="space-y-1 border-l-2 border-[#38bdf8]/60 pl-3">
      {op.steps.map((s, i) => {
        const last = i === op.steps.length - 1
        return (
          <div key={i} className="flex flex-wrap items-center gap-x-4 gap-y-0.5">
            <div className={`board-wipe overflow-x-auto py-0.5 text-lg ${last ? 'font-bold text-[#fcd34d]' : 'text-[#f1f5f9]'}`} style={delayStyle(at[i], Math.min(900, step * 0.8))}>
              <MathText>{`$${s.tex}$`}</MathText>
            </div>
            {s.why && <div className="board-fade text-sm text-[#7dd3fc]" style={delayStyle(at[i] + Math.min(600, step * 0.5))}>← <MathText>{s.why}</MathText></div>}
          </div>
        )
      })}
    </div>
  )
}
