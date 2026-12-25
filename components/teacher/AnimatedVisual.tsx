'use client'

// 黑板專用俐落向量動態圖解（不修改唯讀快照 ConceptCard.tsx / GeometryFigure.tsx）：
// 零手繪抖動，採用精準幾何線條 + pathLength=1 實線描邊 + userSpaceOnUse <mask> 虛線揭示。
import { useId } from 'react'
import MathText from '@/components/Tex'
import { sampleFunctionPath } from '@/lib/board-plot'
import type { BoardColor, BoardOp } from '@/lib/board'
import type { FigurePoint, FigureSpec } from '@/components/GeometryFigure'
import type { Visual } from '@/lib/concept'

export const BOARD_COLORS: Record<BoardColor, string> = {
  white: '#f1f5f9',
  yellow: '#fcd34d',
  sky: '#38bdf8',
  emerald: '#34d399',
  red: '#fb7185',
}

const BOARD_BG = '#142a26'
const r2 = (n: number) => Math.round(n * 100) / 100

function useMaskPrefix() {
  return useId().replace(/[^a-zA-Z0-9_-]/g, '')
}

function chevronPath(x1: number, y1: number, x2: number, y2: number, headLen = 8, halfW = 4.2): string {
  const dx = x2 - x1, dy = y2 - y1
  const len = Math.hypot(dx, dy)
  if (len < 1) return ''
  const ux = dx / len, uy = dy / len
  const p1x = r2(x2 - ux * headLen + uy * halfW)
  const p1y = r2(y2 - uy * headLen - ux * halfW)
  const p2x = r2(x2 - ux * headLen - uy * halfW)
  const p2y = r2(y2 - uy * headLen + ux * halfW)
  return `M${p1x},${p1y} L${r2(x2)},${r2(y2)} L${p2x},${p2y}`
}

function AnimatedStroke({
  d,
  color = BOARD_COLORS.white,
  strokeWidth = 2.2,
  dashed = false,
  dashArray = '6 5',
  delay = 0,
  dur = 450,
  fill = 'none',
  fillOpacity,
  opacity = 1,
  maskBounds,
}: {
  d: string
  color?: string
  strokeWidth?: number
  dashed?: boolean
  dashArray?: string
  delay?: number
  dur?: number
  fill?: string
  fillOpacity?: number
  opacity?: number
  maskBounds?: { x: number; y: number; w: number; h: number }
}) {
  const maskId = useMaskPrefix()
  if (!d) return null
  const style = { ['--dur' as string]: `${Math.max(120, Math.round(dur))}ms`, ['--delay' as string]: `${Math.max(0, Math.round(delay))}ms` } as React.CSSProperties

  if (!dashed) {
    return (
      <path
        d={d}
        pathLength={1}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={opacity}
        className="board-stroke"
        style={style}
      />
    )
  }

  const mb = maskBounds ?? { x: -40, y: -40, w: 520, h: 400 }
  return (
    <>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={mb.x} y={mb.y} width={mb.w} height={mb.h}>
          <path
            d={d}
            pathLength={1}
            fill="none"
            stroke="#ffffff"
            strokeWidth={strokeWidth + 6}
            strokeLinecap="round"
            strokeLinejoin="round"
            className="board-stroke"
            style={style}
          />
        </mask>
      </defs>
      <path
        d={d}
        fill={fill}
        fillOpacity={fillOpacity}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeDasharray={dashArray}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={opacity}
        mask={`url(#${maskId})`}
      />
    </>
  )
}

function AnimatedArrow({
  x1, y1, x2, y2,
  color = BOARD_COLORS.white,
  strokeWidth = 2.4,
  dashed = false,
  delay = 0,
  dur = 420,
  headLen = 9,
  halfW = 4.6,
  maskBounds,
}: {
  x1: number; y1: number; x2: number; y2: number
  color?: string; strokeWidth?: number; dashed?: boolean; delay?: number; dur?: number
  headLen?: number; halfW?: number
  maskBounds?: { x: number; y: number; w: number; h: number }
}) {
  const shaft = `M${r2(x1)},${r2(y1)} L${r2(x2)},${r2(y2)}`
  const head = chevronPath(x1, y1, x2, y2, headLen, halfW)
  const headDelay = delay + dur * 0.72
  return (
    <>
      <AnimatedStroke d={shaft} color={color} strokeWidth={strokeWidth} dashed={dashed} delay={delay} dur={dur} maskBounds={maskBounds} />
      {head && <AnimatedStroke d={head} color={color} strokeWidth={strokeWidth} delay={headDelay} dur={Math.max(150, dur * 0.35)} />}
    </>
  )
}

function fadeStyle(delay: number, dur = 280): React.CSSProperties {
  return { ['--dur' as string]: `${Math.round(dur)}ms`, ['--delay' as string]: `${Math.max(0, Math.round(delay))}ms` } as React.CSSProperties
}

const charWidthOf = (ch: string, fs: number) => ((ch.codePointAt(0) ?? 0) > 0x2e80 ? fs * 1.02 : fs * 0.6)
const estimateTextW = (s: string, fs: number) => Array.from(s).reduce((w, c) => w + charWidthOf(c, fs), 0)

const SVG_FRAC_RE = /^(.*?)([A-Za-z0-9²³]+)\s*\/\s*([A-Za-z0-9²³]+)(.*)$/
const UNIT_FRACS = new Set(['m/s', 'km/h', 'km/hr', 'cm/s', 'g/cm³', 'kg/m³'])

function SvgMathLabel({
  text,
  cx,
  cy,
  fill,
  fontSize = 11.5,
  style,
  className = 'board-fade',
}: {
  text: string
  cx: number
  cy: number
  fill: string
  fontSize?: number
  style?: React.CSSProperties
  className?: string
}) {
  const m = text.match(SVG_FRAC_RE)
  const rawPair = m ? `${m[2]}/${m[3]}` : ''
  const useStacked =
    Boolean(m) &&
    m![2].length <= 4 &&
    m![3].length <= 4 &&
    !UNIT_FRACS.has(rawPair.toLowerCase())

  if (!useStacked || !m) {
    return (
      <text
        x={r2(cx)}
        y={r2(cy)}
        fill={fill}
        fontSize={fontSize}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="middle"
        stroke={BOARD_BG}
        strokeWidth={5}
        strokeLinejoin="round"
        style={{ ...style, paintOrder: 'stroke' }}
        className={className}
      >
        {text}
      </text>
    )
  }

  const [, pre, num, den, suf] = m
  const subFs = r2(fontSize * 0.84)
  const preW = pre ? estimateTextW(pre, fontSize) : 0
  const fracW = Math.max(estimateTextW(num, subFs), estimateTextW(den, subFs)) + 6
  const sufW = suf ? estimateTextW(suf, fontSize) : 0
  const totalW = preW + fracW + sufW
  const x0 = cx - totalW / 2
  const fracCx = r2(x0 + preW + fracW / 2)
  const barHalf = r2(fracW / 2 - 1)

  return (
    <g className={className} style={style}>
      {pre && (
        <text
          x={r2(x0 + preW / 2)}
          y={r2(cy)}
          fill={fill}
          fontSize={fontSize}
          fontWeight={700}
          textAnchor="middle"
          dominantBaseline="middle"
          stroke={BOARD_BG}
          strokeWidth={5}
          strokeLinejoin="round"
          style={{ paintOrder: 'stroke' }}
        >
          {pre}
        </text>
      )}
      <text
        x={fracCx}
        y={r2(cy - 6.5)}
        fill={fill}
        fontSize={subFs}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="middle"
        stroke={BOARD_BG}
        strokeWidth={4.5}
        strokeLinejoin="round"
        style={{ paintOrder: 'stroke' }}
      >
        {num}
      </text>
      <line
        x1={r2(fracCx - barHalf)}
        y1={r2(cy)}
        x2={r2(fracCx + barHalf)}
        y2={r2(cy)}
        stroke={BOARD_BG}
        strokeWidth={4.5}
        strokeLinecap="round"
      />
      <line
        x1={r2(fracCx - barHalf)}
        y1={r2(cy)}
        x2={r2(fracCx + barHalf)}
        y2={r2(cy)}
        stroke={fill}
        strokeWidth={1.5}
        strokeLinecap="round"
      />
      <text
        x={fracCx}
        y={r2(cy + 8)}
        fill={fill}
        fontSize={subFs}
        fontWeight={700}
        textAnchor="middle"
        dominantBaseline="middle"
        stroke={BOARD_BG}
        strokeWidth={4.5}
        strokeLinejoin="round"
        style={{ paintOrder: 'stroke' }}
      >
        {den}
      </text>
      {suf && (
        <text
          x={r2(x0 + preW + fracW + sufW / 2)}
          y={r2(cy)}
          fill={fill}
          fontSize={fontSize}
          fontWeight={700}
          textAnchor="middle"
          dominantBaseline="middle"
          stroke={BOARD_BG}
          strokeWidth={5}
          strokeLinejoin="round"
          style={{ paintOrder: 'stroke' }}
        >
          {suf}
        </text>
      )}
    </g>
  )
}

type LabelNode = {
  key: string
  cx: number
  cy: number
  w: number
  h: number
  fixed?: boolean
}

function resolveSvgLabels<T extends LabelNode>(
  items: T[],
  bounds?: { x0: number; y0: number; x1: number; y1: number },
  gap = 7,
): T[] {
  for (let iter = 0; iter < 80; iter++) {
    let moved = false
    for (let i = 0; i < items.length; i++) {
      for (let j = i + 1; j < items.length; j++) {
        const a = items[i], b = items[j]
        if (a.fixed && b.fixed) continue
        const dx = b.cx - a.cx
        const dy = b.cy - a.cy
        const ox = (a.w + b.w) / 2 + gap - Math.abs(dx)
        const oy = (a.h + b.h) / 2 + gap - Math.abs(dy)
        if (ox > 0 && oy > 0) {
          const sx = dx === 0 ? (i % 2 === 0 ? 1 : -1) : Math.sign(dx)
          const sy = dy === 0 ? (j % 2 === 0 ? -1 : 1) : Math.sign(dy)
          if (ox < oy) {
            if (a.fixed) b.cx += sx * ox
            else if (b.fixed) a.cx -= sx * ox
            else { a.cx -= (sx * ox) / 2; b.cx += (sx * ox) / 2 }
          } else {
            if (a.fixed) b.cy += sy * oy
            else if (b.fixed) a.cy -= sy * oy
            else { a.cy -= (sy * oy) / 2; b.cy += (sy * oy) / 2 }
          }
          moved = true
        }
      }
      if (bounds && !items[i].fixed) {
        const it = items[i]
        it.cx = Math.max(bounds.x0 + it.w / 2, Math.min(bounds.x1 - it.w / 2, it.cx))
        it.cy = Math.max(bounds.y0 + it.h / 2, Math.min(bounds.y1 - it.h / 2, it.cy))
      }
    }
    if (!moved) break
  }
  return items
}

type PlotOp = Extract<BoardOp, { op: 'plot' }>
type VectorOp = Extract<BoardOp, { op: 'vector' }>

export function AnimatedPlot({ op, ms }: { op: PlotOp; ms: number }) {
  const clipId = useMaskPrefix()
  const pad = 34
  const [xMin, xMax] = op.xDomain
  const [yMin, yMax] = op.yDomain
  const xSpan = xMax - xMin, ySpan = yMax - yMin
  // 兩軸範圍差不多時用同樣的單位長：圓才是圓的，斜率 1 才是 45 度
  const equal = ySpan / xSpan >= 0.5 && ySpan / xSpan <= 2
  const unit = Math.min(312 / xSpan, 264 / ySpan)
  const plotW = equal ? r2(unit * xSpan) : 312, plotH = equal ? r2(unit * ySpan) : 180
  const W = r2(plotW + pad * 2), H = r2(plotH + pad * 2)
  const sx = (x: number) => r2(pad + ((x - xMin) / (xMax - xMin)) * plotW)
  const sy = (y: number) => r2(pad + ((yMax - y) / (yMax - yMin)) * plotH)
  const mb = { x: -20, y: -20, w: W + 40, h: H + 40 }
  const total = Math.max(2200, ms)

  const niceTicks = (min: number, max: number) => {
    const span = max - min
    if (span <= 0) return []
    const raw = span / 5
    const pow = Math.pow(10, Math.floor(Math.log10(raw)))
    const norm = raw / pow
    const step = (norm <= 1.2 ? 1 : norm <= 2.5 ? 2 : norm <= 5 ? 5 : 10) * pow
    const out: number[] = []
    for (let v = Math.ceil(min / step) * step; v <= max + step * 0.001; v += step) {
      out.push(Math.round(v * 1000) / 1000)
    }
    return out
  }

  const xTicks = niceTicks(xMin, xMax)
  const yTicks = niceTicks(yMin, yMax)
  const yAxisX = xMin <= 0 && xMax >= 0 ? sx(0) : pad
  const xAxisY = yMin <= 0 && yMax >= 0 ? sy(0) : H - pad
  const fmtTick = (n: number) => (Math.abs(n) < 1e-9 ? '0' : Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100))

  const fnCount = Math.max(1, op.funcs.length)
  const fnWindow = total * 0.48
  const fnStep = fnWindow / fnCount
  const mkCount = Math.max(1, op.marks?.length ?? 0)
  const mkStart = total * 0.66
  const mkStep = (total * 0.3) / mkCount

  const sampledFuncs = op.funcs.map((fn, i) => ({
    fn,
    i,
    ...sampleFunctionPath({
      expr: fn.expr,
      points: fn.points,
      xDomain: op.xDomain,
      yDomain: op.yDomain,
      width: W,
      height: H,
      pad,
      samples: 180,
    }),
  }))

  // 統一收集曲線標籤、交點標籤與交點圓點障礙物，做 2D 防重疊計算
  const labelNodes: LabelNode[] = []
  ;(op.marks ?? []).forEach((mk, i) => {
    const mx = sx(mk.x), my = sy(mk.y)
    labelNodes.push({ key: `dot_${i}`, cx: mx, cy: my, w: 16, h: 16, fixed: true })
    if (mk.label) {
      const w = estimateTextW(mk.label, 11.5) + 8
      const labelRight = mx < W - pad - 56
      const labelUp = my > pad + 26
      const cx = mx + (labelRight ? 10 + w / 2 : -10 - w / 2)
      const cy = my + (labelUp ? -12 : 14)
      labelNodes.push({ key: `mk_${i}`, cx, cy, w, h: 16 })
    }
  })
  sampledFuncs.forEach(({ fn, endPoint, i, d }) => {
    if (!d || !fn.label) return
    const w = estimateTextW(fn.label, 11.5) + 8
    const anchorRight = endPoint ? endPoint[0] > W - pad - 54 : true
    const rawCx = endPoint
      ? (anchorRight ? Math.min(W - pad - w / 2, endPoint[0] - 8) : Math.max(pad + w / 2, endPoint[0] + w / 2 + 8))
      : W - pad - w / 2 - 4
    const rawCy = endPoint ? Math.min(H - pad - 10, Math.max(pad + 12, endPoint[1] - 12)) : pad + 18 + i * 20
    labelNodes.push({ key: `fn_${i}`, cx: rawCx, cy: rawCy, w, h: 16 })
  })
  resolveSvgLabels(labelNodes, { x0: pad + 2, y0: pad, x1: W - 4, y1: H - 6 }, 7)
  const labelMap = new Map(labelNodes.map(n => [n.key, n]))

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto h-auto w-full select-none overflow-visible" style={{ maxWidth: Math.round(W * 1.16) }}>
      <defs>
        <clipPath id={clipId}>
          <rect x={pad - 2} y={pad - 2} width={plotW + 4} height={plotH + 4} />
        </clipPath>
      </defs>

      {/* 格線 */}
      {op.showGrid && (
        <g className="board-fade" style={fadeStyle(0, 320)}>
          {xTicks.map(tx => (
            <line key={`gx${tx}`} x1={sx(tx)} y1={pad} x2={sx(tx)} y2={H - pad} stroke="#ffffff" strokeOpacity={0.1} strokeWidth={1} />
          ))}
          {yTicks.map(ty => (
            <line key={`gy${ty}`} x1={pad} y1={sy(ty)} x2={W - pad} y2={sy(ty)} stroke="#ffffff" strokeOpacity={0.1} strokeWidth={1} />
          ))}
        </g>
      )}

      {/* X / Y 坐標軸 */}
      <AnimatedArrow x1={pad - 8} y1={xAxisY} x2={W - pad + 12} y2={xAxisY} color="#cbd5e1" strokeWidth={1.6} delay={0} dur={Math.max(360, total * 0.2)} headLen={7} halfW={3.5} />
      <AnimatedArrow x1={yAxisX} y1={H - pad + 8} x2={yAxisX} y2={pad - 12} color="#cbd5e1" strokeWidth={1.6} delay={total * 0.06} dur={Math.max(360, total * 0.2)} headLen={7} halfW={3.5} />

      {/* 刻度與軸標籤 */}
      <g className="board-fade" style={fadeStyle(total * 0.14, 280)}>
        {xTicks.map(tx => {
          const x = sx(tx)
          const skipZero = Math.abs(tx) < 1e-9 && xMin <= 0 && xMax >= 0 && yMin <= 0 && yMax >= 0
          return (
            <g key={`xt${tx}`}>
              <line x1={x} y1={xAxisY - 3} x2={x} y2={xAxisY + 3} stroke="#cbd5e1" strokeWidth={1.2} />
              {!skipZero && (
                <text x={x} y={xAxisY + 14} fill="#94a3b8" fontSize={10} textAnchor="middle" className="font-mono-num">
                  {fmtTick(tx)}
                </text>
              )}
            </g>
          )
        })}
        {yTicks.map(ty => {
          const y = sy(ty)
          const skipZero = Math.abs(ty) < 1e-9 && xMin <= 0 && xMax >= 0 && yMin <= 0 && yMax >= 0
          return (
            <g key={`yt${ty}`}>
              <line x1={yAxisX - 3} y1={y} x2={yAxisX + 3} y2={y} stroke="#cbd5e1" strokeWidth={1.2} />
              {!skipZero && (
                <text x={yAxisX - 8} y={y + 3.5} fill="#94a3b8" fontSize={10} textAnchor="end" className="font-mono-num">
                  {fmtTick(ty)}
                </text>
              )}
            </g>
          )
        })}
        {xMin <= 0 && xMax >= 0 && yMin <= 0 && yMax >= 0 && (
          <text x={yAxisX - 7} y={xAxisY + 13} fill="#94a3b8" fontSize={10} textAnchor="end" className="font-mono-num">0</text>
        )}
        <text x={W - pad + 16} y={xAxisY + 4} fill="#cbd5e1" fontSize={11} fontWeight={700}>{op.xLabel ?? 'x'}</text>
        <text x={yAxisX + 8} y={pad - 10} fill="#cbd5e1" fontSize={11} fontWeight={700}>{op.yLabel ?? 'y'}</text>
      </g>

      {/* 函數曲線（精算取樣，裁切在座標框內） */}
      {sampledFuncs.map(({ fn, i, d }) => {
        if (!d) return null
        const color = BOARD_COLORS[fn.color ?? (i === 0 ? 'sky' : 'yellow')]
        const dDelay = total * 0.22 + i * fnStep
        const dDur = Math.max(580, fnStep * 0.92)
        const pos = labelMap.get(`fn_${i}`)
        return (
          <g key={`fn${i}`} data-op-id={fn.id}>
            <g clipPath={`url(#${clipId})`}>
              <AnimatedStroke d={d} color={color} strokeWidth={2.5} dashed={fn.dashed} dashArray="6 4" delay={dDelay} dur={dDur} maskBounds={mb} />
            </g>
            {fn.label && pos && (
              <SvgMathLabel
                text={fn.label}
                cx={pos.cx}
                cy={pos.cy}
                fill={color}
                fontSize={11.5}
                style={fadeStyle(dDelay + dDur * 0.72, 240)}
              />
            )}
          </g>
        )
      })}

      {/* 關鍵交點 / 極值點與投影虛線 */}
      {(op.marks ?? []).map((mk, i) => {
        const mx = sx(mk.x), my = sy(mk.y)
        const color = BOARD_COLORS[mk.color ?? 'red']
        const dDelay = mkStart + i * mkStep
        const pos = labelMap.get(`mk_${i}`)
        return (
          <g key={`mk${i}`} data-op-id={mk.id}>
            {mk.projectAxes && (
              <>
                <AnimatedStroke d={`M${mx},${my} L${mx},${xAxisY}`} color="#94a3b8" strokeWidth={1.3} dashed dashArray="4 4" delay={dDelay} dur={380} opacity={0.8} maskBounds={mb} />
                <AnimatedStroke d={`M${mx},${my} L${yAxisX},${my}`} color="#94a3b8" strokeWidth={1.3} dashed dashArray="4 4" delay={dDelay + 90} dur={380} opacity={0.8} maskBounds={mb} />
              </>
            )}
            <g className="board-pop" style={fadeStyle(dDelay + 50, 260)}>
              <circle cx={mx} cy={my} r={6.5} fill={color} fillOpacity={0.22} />
              <circle cx={mx} cy={my} r={3.8} fill={color} stroke={BOARD_BG} strokeWidth={1.4} />
            </g>
            {mk.label && pos && (
              <SvgMathLabel
                text={mk.label}
                cx={pos.cx}
                cy={pos.cy}
                fill={color}
                fontSize={11.5}
                style={fadeStyle(dDelay + 140, 220)}
              />
            )}
          </g>
        )
      })}
    </svg>
  )
}

function buildTrajectoryPath(pts: [number, number][], px: (x: number) => number, py: (y: number) => number): string {
  if (pts.length < 2) return ''
  if (pts.length === 2) {
    return `M${r2(px(pts[0][0]))},${r2(py(pts[0][1]))} L${r2(px(pts[1][0]))},${r2(py(pts[1][1]))}`
  }
  if (pts.length === 3) {
    // 讓二次貝茲曲線在 t=0.5 精準通過中間點 P1：C = 2*P1 - 0.5*(P0 + P2)
    const x0 = px(pts[0][0]), y0 = py(pts[0][1])
    const x1 = px(pts[1][0]), y1 = py(pts[1][1])
    const x2 = px(pts[2][0]), y2 = py(pts[2][1])
    const cx = r2(2 * x1 - 0.5 * (x0 + x2))
    const cy = r2(2 * y1 - 0.5 * (y0 + y2))
    return `M${r2(x0)},${r2(y0)} Q${cx},${cy} ${r2(x2)},${r2(y2)}`
  }
  return pts.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${r2(px(x))},${r2(py(y))}`).join(' ')
}

export function AnimatedVector({ op, ms }: { op: VectorOp; ms: number }) {
  const W = 380, H = 240
  const px = (x: number) => r2(22 + (x / 100) * (W - 44))
  const py = (y: number) => r2(16 + (y / 100) * (H - 34))
  const mb = { x: -20, y: -20, w: W + 40, h: H + 40 }
  const total = Math.max(2200, ms)

  const bodyMap = new Map<string, { x: number; y: number }>()
  for (const b of op.bodies) {
    if (b.id) bodyMap.set(b.id, { x: b.x, y: b.y })
  }

  const deg = op.inclineAngle ?? 0
  const groundY = op.groundY != null ? py(op.groundY) : null
  const rampBaseY = groundY ?? py(86)
  const rampLeftX = px(14), rampRightX = px(86)
  const rampHeight = deg > 0 ? Math.min(py(86) - py(16), (rampRightX - rampLeftX) * Math.tan((deg * Math.PI) / 180)) : 0
  const rampTopY = rampBaseY - rampHeight

  const trajList = op.trajectories ?? []
  const arrowList = op.arrows ?? []

  // 統一收集物體障礙物、軌跡標籤、物體標籤與箭頭標籤，做 2D 防重疊計算
  const vLabels: LabelNode[] = []
  op.bodies.forEach((b, i) => {
    const cx = px(b.x), cy = py(b.y)
    const rW = b.shape === 'box' ? 38 : b.shape === 'wall' ? 24 : b.shape === 'point' ? 14 : 28
    const rH = b.shape === 'wall' ? 128 : rW
    vLabels.push({ key: `obs_${i}`, cx, cy, w: rW, h: rH, fixed: true })
    if (b.label) {
      const w = estimateTextW(b.label, 11.5) + 8
      vLabels.push({
        key: `bd_${i}`,
        cx,
        cy: b.shape === 'wall' ? Math.max(16, cy - 72) : cy - 22,
        w,
        h: 16,
      })
    }
  })
  trajList.forEach((tr, i) => {
    if (!tr.points.length) return
    const mid = tr.points[Math.floor(tr.points.length / 2)]
    const mx = px(mid[0]), my = py(mid[1])
    vLabels.push({ key: `tr_obs_${i}`, cx: mx, cy: my, w: 36, h: 12, fixed: true })
    if (tr.label) {
      const w = estimateTextW(tr.label, 11.5) + 8
      vLabels.push({
        key: `tr_${i}`,
        cx: mx,
        cy: my - 16,
        w,
        h: 16,
      })
    }
  })
  arrowList.forEach((a, i) => {
    const origin = a.body ? bodyMap.get(a.body) : undefined
    const sx0 = origin ? origin.x : (a.from?.[0] ?? 50)
    const sy0 = origin ? origin.y : (a.from?.[1] ?? 50)
    const x1 = px(sx0), y1 = py(sy0)
    const x2 = px(sx0 + a.dx), y2 = py(sy0 + a.dy)
    const minX = Math.min(x1, x2), maxX = Math.max(x1, x2)
    const minY = Math.min(y1, y2), maxY = Math.max(y1, y2)
    vLabels.push({
      key: `ar_obs_${i}`,
      cx: (minX + maxX) / 2,
      cy: (minY + maxY) / 2,
      w: Math.max(18, maxX - minX + 12),
      h: Math.max(16, maxY - minY + 12),
      fixed: true,
    })
    if (!a.label) return
    const w = estimateTextW(a.label, 12) + 8
    const vertical = Math.abs(a.dy) > Math.abs(a.dx)
    const cx = vertical ? (x1 + x2) / 2 + 14 + w / 2 : (x1 + x2) / 2
    const cy = vertical ? (y1 + y2) / 2 : (y1 + y2) / 2 - 18
    vLabels.push({ key: `ar_${i}`, cx, cy, w, h: 16 })
  })
  resolveSvgLabels(vLabels, { x0: 8, y0: 10, x1: W - 8, y1: H - 8 }, 8)
  const vMap = new Map(vLabels.map(n => [n.key, n]))
  const hasCollisionLoop = op.bodies.some(b => b.bounce === true && (b.toX != null || b.toY != null))
  const loopDelay = total * 0.16
  const loopCycleMs = 2200
  const wallBodyIds = new Set(op.bodies.filter(b => b.shape === 'wall' && b.id).map(b => b.id!))

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
      <g className={op.zoomOut ? 'board-zoom-out' : undefined}>
      {/* 水平地面或桌面 */}
      {groundY != null && (
        <g>
          <AnimatedStroke d={`M${px(4)},${groundY} L${px(96)},${groundY}`} color="#94a3b8" strokeWidth={2} delay={0} dur={Math.max(360, total * 0.18)} />
          <g className="board-fade" style={fadeStyle(total * 0.1, 240)}>
            {Array.from({ length: 16 }, (_, i) => {
              const hx = px(8) + i * ((px(92) - px(8)) / 15)
              return <line key={i} x1={hx} y1={groundY} x2={hx - 6} y2={groundY + 7} stroke="#64748b" strokeWidth={1.2} />
            })}
          </g>
        </g>
      )}

      {/* 斜面 */}
      {deg > 0 && (
        <g>
          <AnimatedStroke
            d={`M${r2(rampLeftX)},${r2(rampBaseY)} L${r2(rampRightX)},${r2(rampBaseY)} L${r2(rampRightX)},${r2(rampTopY)} Z`}
            color="#cbd5e1"
            strokeWidth={2}
            fill="#38bdf8"
            fillOpacity={0.07}
            delay={total * 0.04}
            dur={Math.max(400, total * 0.22)}
          />
          <text x={rampLeftX + 34} y={rampBaseY - 7} fill="#94a3b8" fontSize={11} fontWeight={700} className="board-fade" style={fadeStyle(total * 0.18, 220)}>
            {deg}°
          </text>
        </g>
      )}

      {/* 運動軌跡 */}
      {trajList.map((tr, i) => {
        const d = buildTrajectoryPath(tr.points, px, py)
        const color = BOARD_COLORS[tr.color ?? 'yellow']
        const dDelay = total * 0.22 + i * (total * 0.16)
        const dDur = Math.max(560, total * 0.28)
        const pos = vMap.get(`tr_${i}`)
        return (
          <g key={`tr${i}`} data-op-id={tr.id}>
            <AnimatedStroke d={d} color={color} strokeWidth={2.3} dashed={tr.dashed ?? true} dashArray="6 5" delay={dDelay} dur={dDur} maskBounds={mb} />
            {tr.label && pos && (
              <text
                x={r2(pos.cx)}
                y={r2(pos.cy)}
                fill={color}
                fontSize={11.5}
                fontWeight={700}
                textAnchor="middle"
                dominantBaseline="middle"
                stroke={BOARD_BG}
                strokeWidth={5}
                strokeLinejoin="round"
                style={{ ...fadeStyle(dDelay + dDur * 0.7, 220), paintOrder: 'stroke' }}
                className="board-fade"
              >
                {tr.label}
              </text>
            )}
          </g>
        )
      })}

      {/* 物體（支援 wall 長條器壁與 toX/toY/bounce 淡入→碰撞→淡出循環動畫） */}
      {op.bodies.map((b, i) => {
        const cx = px(b.x), cy = py(b.y)
        const tx = b.toX != null ? px(b.toX) : cx
        const ty = b.toY != null ? py(b.toY) : cy
        const dxPx = r2(tx - cx)
        const dyPx = r2(ty - cy)
        const hasMotion = Math.abs(dxPx) > 0.5 || Math.abs(dyPx) > 0.5
        const isBounceLoop = hasMotion && b.bounce === true
        const color = BOARD_COLORS[b.color ?? 'sky']
        const dDelay = total * 0.14 + i * 120
        const moveDelay = isBounceLoop ? loopDelay + i * 240 : dDelay + 260
        const moveDur = isBounceLoop ? loopCycleMs : Math.max(900, total * 0.48)
        const pos = vMap.get(`bd_${i}`)
        const motionStyle = hasMotion
          ? ({
              ['--dx' as string]: `${dxPx}px`,
              ['--dy' as string]: `${dyPx}px`,
              ['--dur' as string]: `${Math.round(moveDur)}ms`,
              ['--delay' as string]: `${Math.round(moveDelay)}ms`,
            } as React.CSSProperties)
          : undefined

        const shapeNode =
          b.shape === 'wall' ? (
            <g transform={`translate(${cx},${cy})`}>
              <rect x={-6} y={-62} width={12} height={124} fill="#1e3a34" stroke={color} strokeWidth={2.2} />
              {Array.from({ length: 11 }, (_, k) => {
                const hy = -54 + k * 11
                return <line key={k} x1={6} y1={hy} x2={13} y2={hy - 6} stroke="#64748b" strokeWidth={1.3} />
              })}
            </g>
          ) : b.shape === 'box' ? (
            <g transform={`translate(${cx},${cy}) rotate(${-deg})`}>
              <rect x={-18} y={-13} width={36} height={26} fill="#1e3a34" stroke={color} strokeWidth={2.2} />
            </g>
          ) : b.shape === 'point' ? (
            <circle cx={cx} cy={cy} r={4.5} fill={color} stroke={BOARD_BG} strokeWidth={1.5} />
          ) : (
            <circle cx={cx} cy={cy} r={12} fill="#1e3a34" stroke={color} strokeWidth={2.2} />
          )

        return (
          <g key={`bd${i}`} data-op-id={b.id}>
            {isBounceLoop ? (
              <g className="board-bounce-loop" style={{ ...motionStyle, transformOrigin: `${cx}px ${cy}px` }}>
                {shapeNode}
              </g>
            ) : (
              <g className={hasMotion ? 'board-move' : undefined} style={motionStyle}>
                <g className="board-pop" style={fadeStyle(dDelay, 280)}>
                  {shapeNode}
                </g>
              </g>
            )}
            {isBounceLoop && (
              <g transform={`translate(${tx},${ty})`}>
                <g className="board-impact-loop" style={fadeStyle(moveDelay, loopCycleMs)}>
                  <circle cx={0} cy={0} r={14} fill="none" stroke="#fb7185" strokeWidth={2} />
                  <circle cx={0} cy={0} r={7} fill="#fcd34d" fillOpacity={0.3} />
                </g>
              </g>
            )}
            {b.label && pos && (
              <text
                x={r2(pos.cx)}
                y={r2(pos.cy)}
                fill={color}
                fontSize={11.5}
                fontWeight={700}
                textAnchor="middle"
                dominantBaseline="middle"
                stroke={BOARD_BG}
                strokeWidth={5}
                strokeLinejoin="round"
                style={{ ...fadeStyle(dDelay + 80, 220), paintOrder: 'stroke' }}
                className="board-fade"
              >
                {b.label}
              </text>
            )}
          </g>
        )
      })}

      {/* 向量箭頭（每個箭頭各自包在 <g data-op-id> 方便 mark/point 直接標註或打叉；碰撞場景隨碰撞週期反覆出現） */}
      {arrowList.map((a, i) => {
        const origin = a.body ? bodyMap.get(a.body) : undefined
        const sx0 = origin ? origin.x : (a.from?.[0] ?? 50)
        const sy0 = origin ? origin.y : (a.from?.[1] ?? 50)
        const isWallOrigin = Boolean(a.body && wallBodyIds.has(a.body))
        const rawX1 = px(sx0), y1 = py(sy0)
        const x1 = isWallOrigin && Math.abs(a.dx) > 0 ? rawX1 + Math.sign(a.dx) * 7 : rawX1
        const x2 = px(sx0 + a.dx), y2 = py(sy0 + a.dy)
        const color = BOARD_COLORS[a.color ?? 'yellow']
        const dDelay = total * 0.45 + i * Math.min(320, (total * 0.4) / Math.max(1, arrowList.length))
        const dDur = Math.max(460, total * 0.25)
        const pos = vMap.get(`ar_${i}`)
        const head = chevronPath(x1, y1, x2, y2, 9, 4.6)

        return (
          <g key={`ar${i}`} data-op-id={a.id}>
            {hasCollisionLoop ? (
              <>
                <g
                  className="board-arrow-loop"
                  style={{ ...fadeStyle(loopDelay, loopCycleMs), transformOrigin: `${r2(x1)}px ${r2(y1)}px` }}
                >
                  <path
                    d={`M${r2(x1)},${r2(y1)} L${r2(x2)},${r2(y2)}`}
                    fill="none"
                    stroke={color}
                    strokeWidth={2.6}
                    strokeDasharray={a.dashed ? '6 5' : undefined}
                    strokeLinecap="round"
                  />
                  {head && (
                    <path
                      d={head}
                      fill="none"
                      stroke={color}
                      strokeWidth={2.6}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                </g>
                {a.label && pos && (
                  <text
                    x={r2(pos.cx)}
                    y={r2(pos.cy)}
                    fill={color}
                    fontSize={12}
                    fontWeight={700}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    stroke={BOARD_BG}
                    strokeWidth={5}
                    strokeLinejoin="round"
                    style={{ ...fadeStyle(loopDelay, loopCycleMs), paintOrder: 'stroke' }}
                    className="board-arrow-label-loop"
                  >
                    {a.label}
                  </text>
                )}
              </>
            ) : (
              <>
                <AnimatedArrow x1={x1} y1={y1} x2={x2} y2={y2} color={color} strokeWidth={2.6} dashed={a.dashed} delay={dDelay} dur={dDur} maskBounds={mb} />
                {a.label && pos && (
                  <text
                    x={r2(pos.cx)}
                    y={r2(pos.cy)}
                    fill={color}
                    fontSize={12}
                    fontWeight={700}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    stroke={BOARD_BG}
                    strokeWidth={5}
                    strokeLinejoin="round"
                    style={{ ...fadeStyle(dDelay + dDur * 0.72, 220), paintOrder: 'stroke' }}
                    className="board-fade"
                  >
                    {a.label}
                  </text>
                )}
              </>
            )}
          </g>
        )
      })}

      {/* 巨觀多粒子連續碰撞與小箭頭彙整成大箭頭（swarm） */}
      {op.swarm && (() => {
        const sw = op.swarm
        const count = sw.count ?? 12
        const ballColor = BOARD_COLORS[sw.color ?? 'sky']
        const tinyColor = BOARD_COLORS[sw.arrowColor ?? 'yellow']
        const sumColor = BOARD_COLORS[sw.sumColor ?? 'red']
        const sy0 = py(sw.yRange[0]), sy1 = py(sw.yRange[1])
        const midY = r2((sy0 + sy1) / 2)
        const startX = px(sw.fromX)
        const hitX = px(sw.toX)
        const wallRightX = hitX + 14
        const sumX1 = r2(wallRightX + 42)
        const sumX2 = r2(Math.min(W - 14, wallRightX + 86))
        const sumHead = chevronPath(sumX1, midY, sumX2, midY, 12, 6.2)
        const cycleMs = 1700

        return (
          <g>
            {Array.from({ length: count }, (_, k) => {
              const frac = count === 1 ? 0.5 : k / (count - 1)
              const hy = r2(sy0 + 6 + frac * (sy1 - sy0 - 12))
              const jitterY = ((k % 3) - 1) * 11
              const py0 = r2(hy + jitterY)
              const pyRebound = r2(hy - jitterY)
              const jitterX = ((k % 4) - 1.5) * 4
              const dx = r2(hitX - startX - jitterX)
              const dy = r2(hy - py0)
              const rx = r2(dx * 0.25)
              const ry = r2(pyRebound - py0)
              // 交錯負延遲讓粒子群一開始就呈現連續不斷的撞擊流
              const phaseMs = -Math.round(((k * 5) % count) * (cycleMs / count))
              const ax1 = r2(wallRightX + 2)
              const ax2 = r2(wallRightX + 20)
              const aHead = chevronPath(ax1, hy, ax2, hy, 5.5, 2.8)

              return (
                <g key={`sw_${k}`}>
                  <circle
                    cx={r2(startX + jitterX)}
                    cy={py0}
                    r={4.2}
                    fill="#1e3a34"
                    stroke={ballColor}
                    strokeWidth={1.7}
                    className="board-swarm-ball"
                    style={{
                      ['--dx' as string]: `${dx}px`,
                      ['--dy' as string]: `${dy}px`,
                      ['--rx' as string]: `${rx}px`,
                      ['--ry' as string]: `${ry}px`,
                      ['--dur' as string]: `${cycleMs}ms`,
                      ['--delay' as string]: `${phaseMs}ms`,
                    } as React.CSSProperties}
                  />
                  <g
                    className="board-swarm-arrow"
                    style={{
                      ['--dur' as string]: `${cycleMs}ms`,
                      ['--delay' as string]: `${phaseMs}ms`,
                      transformOrigin: `${ax1}px ${hy}px`,
                    } as React.CSSProperties}
                  >
                    <path d={`M${ax1},${hy} L${ax2},${hy}`} fill="none" stroke={tinyColor} strokeWidth={1.7} strokeLinecap="round" />
                    {aHead && <path d={aHead} fill="none" stroke={tinyColor} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round" />}
                  </g>
                </g>
              )
            })}

            {/* 彙整導引線與大箭頭 */}
            <g className="board-fade" style={fadeStyle(280, 360)}>
              <path
                d={`M${r2(wallRightX + 24)},${r2(sy0 + 8)} L${sumX1},${midY} M${r2(wallRightX + 24)},${r2(sy1 - 8)} L${sumX1},${midY}`}
                fill="none"
                stroke={tinyColor}
                strokeOpacity={0.55}
                strokeWidth={1.4}
                strokeDasharray="4 4"
              />
            </g>
            <g className="board-sum-pulse">
              <AnimatedStroke d={`M${sumX1},${midY} L${sumX2},${midY}`} color={sumColor} strokeWidth={4.2} delay={360} dur={440} />
              {sumHead && <AnimatedStroke d={sumHead} color={sumColor} strokeWidth={4.2} delay={620} dur={240} />}
            </g>
            {sw.sumLabel && (
              <text
                x={r2((sumX1 + sumX2) / 2 - 4)}
                y={r2(midY - 20)}
                fill={sumColor}
                fontSize={12}
                fontWeight={700}
                textAnchor="middle"
                dominantBaseline="middle"
                stroke={BOARD_BG}
                strokeWidth={5}
                strokeLinejoin="round"
                style={{ ...fadeStyle(680, 260), paintOrder: 'stroke' }}
                className="board-fade"
              >
                {sw.sumLabel}
              </text>
            )}
          </g>
        )
      })()}
      </g>
    </svg>
  )
}

function AnimatedNumberLine({ v, ms }: { v: Extract<Visual, { type: 'numberline' }>; ms: number }) {
  const W = 360, H = 104, L = 24, R = W - 24, Y = 62
  const X = (x: number) => r2(L + ((x - v.min) / (v.max - v.min)) * (R - L))
  const span = v.max - v.min
  const step = span <= 12 ? 1 : span <= 24 ? 2 : span <= 60 ? 5 : 10
  const ticks: number[] = []
  for (let t = Math.ceil(v.min / step) * step; t <= v.max; t += step) ticks.push(t)
  const total = Math.max(2000, ms)
  const mb = { x: -20, y: -20, w: W + 40, h: H + 40 }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[420px] select-none overflow-visible">
      <AnimatedArrow x1={L - 8} y1={Y} x2={R + 10} y2={Y} color={BOARD_COLORS.white} strokeWidth={2} delay={0} dur={total * 0.25} headLen={8} halfW={4} />
      {ticks.map((t, i) => (
        <g key={t} className="board-fade" style={fadeStyle(total * 0.14 + i * Math.min(35, (total * 0.18) / Math.max(1, ticks.length)), 180)}>
          <line x1={X(t)} y1={Y - 4} x2={X(t)} y2={Y + 4} stroke="#cbd5e1" strokeWidth={1.5} />
          <text x={X(t)} y={Y + 17} fill="#cbd5e1" fontSize={10.5} textAnchor="middle" className="font-mono-num">{t}</text>
        </g>
      ))}
      {(v.ranges ?? []).map((rg, i) => {
        const y = Y - 9 - i * 8
        return (
          <g key={`rg${i}`}>
            <AnimatedStroke d={`M${X(rg.from)},${y} L${X(rg.to)},${y}`} color={BOARD_COLORS.sky} strokeWidth={4} delay={total * 0.32 + i * 120} dur={total * 0.22} />
            {rg.label && (
              <text x={(X(rg.from) + X(rg.to)) / 2} y={y - 6} fill={BOARD_COLORS.sky} fontSize={11} fontWeight={700} textAnchor="middle" className="board-fade" style={fadeStyle(total * 0.44 + i * 120, 200)}>
                {rg.label}
              </text>
            )}
          </g>
        )
      })}
      {(v.jumps ?? []).map((j, i) => {
        const a = X(j.from), b = X(j.to), h = 22 + i * 9
        const cy = Y - h * 2
        const dDelay = total * 0.52 + i * 160
        const dDur = total * 0.26
        const tipAngle = Math.atan2(Y - 2 - cy, b - (a + b) / 2)
        const h1x = r2(b - 7 * Math.cos(tipAngle - 0.5)), h1y = r2(Y - 2 - 7 * Math.sin(tipAngle - 0.5))
        const h2x = r2(b - 7 * Math.cos(tipAngle + 0.5)), h2y = r2(Y - 2 - 7 * Math.sin(tipAngle + 0.5))
        return (
          <g key={`jp${i}`}>
            <AnimatedStroke d={`M${a},${Y - 2} Q${r2((a + b) / 2)},${r2(cy)} ${b},${Y - 2}`} color={BOARD_COLORS.yellow} strokeWidth={1.9} dashed dashArray="5 4" delay={dDelay} dur={dDur} maskBounds={mb} />
            <AnimatedStroke d={`M${h1x},${h1y} L${b},${Y - 2} L${h2x},${h2y}`} color={BOARD_COLORS.yellow} strokeWidth={1.9} delay={dDelay + dDur * 0.72} dur={160} />
            {j.label && (
              <text x={(a + b) / 2} y={Y - h - 5} fill={BOARD_COLORS.yellow} fontSize={11} fontWeight={700} textAnchor="middle" className="board-fade" style={fadeStyle(dDelay + dDur * 0.5, 200)}>
                {j.label}
              </text>
            )}
          </g>
        )
      })}
      {(v.points ?? []).map((p, i) => {
        const cx = X(p.x)
        const dDelay = total * 0.36 + i * 90
        return (
          <g key={`pt${i}`}>
            <circle cx={cx} cy={Y} r={4.2} fill={p.open ? BOARD_BG : BOARD_COLORS.yellow} stroke={BOARD_COLORS.yellow} strokeWidth={2.2} className="board-pop" style={{ ...fadeStyle(dDelay, 200), transformOrigin: `${cx}px ${Y}px` }} />
            {p.label && (
              <text x={cx} y={Y + 32} fill={BOARD_COLORS.yellow} fontSize={11.5} fontWeight={700} textAnchor="middle" className="board-fade" style={fadeStyle(dDelay + 60, 200)}>
                {p.label}
              </text>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function AnimatedGeometry({ spec, ms }: { spec: FigureSpec; ms: number }) {
  const pts = spec.points ?? []
  if (!pts.length) return null
  const byName = new Map<string, FigurePoint>()
  for (const p of pts) if (p.name) byName.set(p.name, p)
  const get = (n: string) => byName.get(n)
  const dist = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
  const norm = (v: { x: number; y: number }) => { const l = Math.hypot(v.x, v.y) || 1; return { x: v.x / l, y: v.y / l } }
  const fmt = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 100) / 100))
  const radiusOf = (c: { center: string; r?: number; through?: string }) => {
    if (c.r != null) return c.r
    const ctr = get(c.center), thr = c.through ? get(c.through) : undefined
    return ctr && thr ? dist(ctr, thr) : 0
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity
  const ext = (x: number, y: number) => {
    minX = Math.min(minX, x); minY = Math.min(minY, y)
    maxX = Math.max(maxX, x); maxY = Math.max(maxY, y)
  }
  for (const p of pts) ext(p.x, p.y)
  for (const c of spec.circles ?? []) {
    const ctr = get(c.center); if (!ctr) continue
    const r = radiusOf(c); ext(ctr.x - r, ctr.y - r); ext(ctr.x + r, ctr.y + r)
  }
  if (spec.showAxes) ext(0, 0)
  if (!isFinite(minX)) return null

  const size = 210, pad = 38
  const rangeX = (maxX - minX) || 1
  const rangeY = (maxY - minY) || 1
  const scale = size / Math.max(rangeX, rangeY)
  const W = rangeX * scale + pad * 2
  const H = rangeY * scale + pad * 2
  const sx = (x: number) => r2(pad + (x - minX) * scale)
  const sy = (y: number) => r2(pad + (maxY - y) * scale)
  const S = (p: { x: number; y: number }) => ({ x: sx(p.x), y: sy(p.y) })
  const cs = { x: sx(pts.reduce((s, p) => s + p.x, 0) / pts.length), y: sy(pts.reduce((s, p) => s + p.y, 0) / pts.length) }

  type LB = LabelNode & { text?: string; fs?: number; weight?: number }
  const labels: LB[] = []
  for (const p of pts) {
    const sp = S(p)
    labels.push({ key: `ptobs_${p.name ?? sp.x}`, cx: sp.x, cy: sp.y, w: 12, h: 12, fixed: true })
  }
  const pushLabel = (cx: number, cy: number, text: string, fs: number, weight?: number) => {
    labels.push({ key: `lb_${labels.length}`, cx, cy, text, fs, weight, w: estimateTextW(text, fs) + 8, h: fs * 1.2 })
  }

  for (const ag of spec.angles ?? []) {
    const at = get(ag.at), a = get(ag.from), b = get(ag.to)
    if (!at || !a || !b || !ag.label) continue
    const B = S(at)
    const a1 = Math.atan2(S(a).y - B.y, S(a).x - B.x)
    let diff = Math.atan2(S(b).y - B.y, S(b).x - B.x) - a1
    while (diff <= -Math.PI) diff += 2 * Math.PI
    while (diff > Math.PI) diff -= 2 * Math.PI
    const mid = a1 + diff / 2
    pushLabel(B.x + 28 * Math.cos(mid), B.y + 28 * Math.sin(mid), ag.label, 13)
  }
  for (const sl of spec.segLabels ?? []) {
    const [an, bn] = sl.on.split('-')
    const a = get(an), b = get(bn); if (!a || !b) continue
    const A = S(a), Bp = S(b)
    const mx = (A.x + Bp.x) / 2, my = (A.y + Bp.y) / 2
    const dx = Bp.x - A.x, dy = Bp.y - A.y, l = Math.hypot(dx, dy) || 1
    let nx = -dy / l, ny = dx / l
    if ((mx - cs.x) * nx + (my - cs.y) * ny < 0) { nx = -nx; ny = -ny }
    pushLabel(mx + nx * 16, my + ny * 16, sl.text, 13)
  }
  for (const p of pts) {
    const sp = S(p)
    let dx = sp.x - cs.x, dy = sp.y - cs.y
    const l = Math.hypot(dx, dy)
    if (l < 4) {
      dx = 0.6; dy = -0.8
    } else {
      dx /= l; dy /= l
    }
    const tag = (p.label ?? p.name ?? '') + (p.showCoord ? `(${fmt(p.x)}, ${fmt(p.y)})` : '')
    if (!tag) continue
    const gap = 14 + estimateTextW(tag, 14) / 2
    pushLabel(sp.x + dx * gap, sp.y + dy * gap, tag, 14, 700)
  }

  resolveSvgLabels(labels, undefined, 8)
  const textLabels = labels.filter((L): L is LB & { text: string; fs: number } => Boolean(L.text && L.fs))

  let bx0 = 0, by0 = 0, bx1 = W, by1 = H
  for (const L of textLabels) {
    bx0 = Math.min(bx0, L.cx - L.w / 2 - 4); by0 = Math.min(by0, L.cy - L.h / 2 - 4)
    bx1 = Math.max(bx1, L.cx + L.w / 2 + 4); by1 = Math.max(by1, L.cy + L.h / 2 + 4)
  }
  const mb = { x: bx0 - 20, y: by0 - 20, w: bx1 - bx0 + 40, h: by1 - by0 + 40 }
  const total = Math.max(2200, ms)

  return (
    <svg viewBox={`${bx0} ${by0} ${bx1 - bx0} ${by1 - by0}`} className="h-auto w-full max-w-[340px] select-none overflow-visible">
      {spec.showGrid && (
        <g stroke="#ffffff" strokeWidth={0.7} opacity={0.12} className="board-fade" style={fadeStyle(0, 220)}>
          {Array.from({ length: Math.floor(rangeX) + 1 }, (_, i) => Math.ceil(minX) + i)
            .map(gx => <line key={`vx${gx}`} x1={sx(gx)} y1={pad} x2={sx(gx)} y2={H - pad} />)}
          {Array.from({ length: Math.floor(rangeY) + 1 }, (_, i) => Math.ceil(minY) + i)
            .map(gy => <line key={`hy${gy}`} x1={pad} y1={sy(gy)} x2={W - pad} y2={sy(gy)} />)}
        </g>
      )}
      {spec.showAxes && (
        <g>
          {minY <= 0 && maxY >= 0 && <AnimatedArrow x1={pad - 10} y1={sy(0)} x2={W - pad + 12} y2={sy(0)} color="#94a3b8" strokeWidth={1.3} delay={0} dur={total * 0.16} headLen={6} halfW={3} />}
          {minX <= 0 && maxX >= 0 && <AnimatedArrow x1={sx(0)} y1={H - pad + 10} x2={sx(0)} y2={pad - 12} color="#94a3b8" strokeWidth={1.3} delay={total * 0.05} dur={total * 0.16} headLen={6} halfW={3} />}
        </g>
      )}
      {(spec.polygons ?? []).map((poly, i) => {
        const vs = poly.vertices.map(get).filter(Boolean) as FigurePoint[]
        if (vs.length < 2) return null
        const d = vs.map((v, k) => `${k === 0 ? 'M' : 'L'}${sx(v.x)},${sy(v.y)}`).join(' ') + ' Z'
        return (
          <AnimatedStroke
            key={`poly${i}`}
            d={d}
            color={BOARD_COLORS.white}
            strokeWidth={2}
            dashed={poly.dashed}
            fill={poly.fill ?? BOARD_COLORS.sky}
            fillOpacity={poly.fill ? 0.2 : 0.08}
            delay={total * 0.18 + i * 120}
            dur={total * 0.3}
            maskBounds={mb}
          />
        )
      })}
      {(spec.circles ?? []).map((c, i) => {
        const ctr = get(c.center); if (!ctr) return null
        const r = radiusOf(c) * scale; if (r <= 0) return null
        const cx = sx(ctr.x), cy = sy(ctr.y)
        const d = `M${r2(cx + r)},${cy} A${r2(r)},${r2(r)} 0 1,0 ${r2(cx - r)},${cy} A${r2(r)},${r2(r)} 0 1,0 ${r2(cx + r)},${cy}`
        return <AnimatedStroke key={`cir${i}`} d={d} color={BOARD_COLORS.sky} strokeWidth={1.9} dashed={c.dashed} delay={total * 0.25 + i * 140} dur={total * 0.34} maskBounds={mb} />
      })}
      {(spec.segments ?? []).map((s, i) => {
        const a = get(s.from), b = get(s.to); if (!a || !b) return null
        const d = `M${sx(a.x)},${sy(a.y)} L${sx(b.x)},${sy(b.y)}`
        return (
          <AnimatedStroke
            key={`seg${i}`}
            d={d}
            color={s.dashed ? BOARD_COLORS.yellow : BOARD_COLORS.white}
            strokeWidth={s.dashed ? 1.8 : 2.1}
            dashed={s.dashed}
            dashArray="5 4"
            delay={total * 0.34 + i * Math.min(130, (total * 0.28) / Math.max(1, (spec.segments ?? []).length))}
            dur={total * 0.22}
            maskBounds={mb}
          />
        )
      })}
      {(spec.rightAngles ?? []).map((ra, i) => {
        const at = get(ra.at), a = get(ra.from), b = get(ra.to)
        if (!at || !a || !b) return null
        const B = S(at), uA = norm({ x: S(a).x - B.x, y: S(a).y - B.y }), uC = norm({ x: S(b).x - B.x, y: S(b).y - B.y })
        const m = 11
        const d = `M${r2(B.x + uA.x * m)},${r2(B.y + uA.y * m)} L${r2(B.x + (uA.x + uC.x) * m)},${r2(B.y + (uA.y + uC.y) * m)} L${r2(B.x + uC.x * m)},${r2(B.y + uC.y * m)}`
        return <AnimatedStroke key={`ra${i}`} d={d} color={BOARD_COLORS.emerald} strokeWidth={1.7} delay={total * 0.62 + i * 90} dur={200} />
      })}
      {(spec.angles ?? []).map((ag, i) => {
        const at = get(ag.at), a = get(ag.from), b = get(ag.to)
        if (!at || !a || !b) return null
        const B = S(at)
        const a1 = Math.atan2(S(a).y - B.y, S(a).x - B.x)
        let diff = Math.atan2(S(b).y - B.y, S(b).x - B.x) - a1
        while (diff <= -Math.PI) diff += 2 * Math.PI
        while (diff > Math.PI) diff -= 2 * Math.PI
        const R = 18, steps = 14
        const d = Array.from({ length: steps + 1 }, (_, k) => {
          const t = a1 + (diff * k) / steps
          return `${k === 0 ? 'M' : 'L'}${r2(B.x + R * Math.cos(t))},${r2(B.y + R * Math.sin(t))}`
        }).join(' ')
        return <AnimatedStroke key={`ang${i}`} d={d} color={BOARD_COLORS.yellow} strokeWidth={1.7} delay={total * 0.65 + i * 90} dur={220} />
      })}
      {pts.map((p, i) => {
        const sp = S(p)
        return <circle key={`pt${i}`} cx={sp.x} cy={sp.y} r={3.6} fill={BOARD_COLORS.sky} stroke={BOARD_BG} strokeWidth={1.2} className="board-pop" style={{ ...fadeStyle(total * 0.1 + i * 50, 180), transformOrigin: `${sp.x}px ${sp.y}px` }} />
      })}
      {textLabels.map((L, i) => (
        <text
          key={`lb${i}`}
          x={L.cx}
          y={L.cy}
          fontSize={L.fs}
          fontWeight={L.weight}
          fill={BOARD_COLORS.white}
          stroke={BOARD_BG}
          strokeWidth={4.5}
          strokeLinejoin="round"
          style={{ ...fadeStyle(total * 0.72 + i * 50, 200), paintOrder: 'stroke' }}
          textAnchor="middle"
          dominantBaseline="middle"
          className="board-fade"
        >
          {L.text}
        </text>
      ))}
    </svg>
  )
}

function AnimatedFlow({ v, ms }: { v: Extract<Visual, { type: 'flow' }>; ms: number }) {
  const total = Math.max(600, ms)
  const stepMs = total / Math.max(1, v.steps.length)
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-2.5">
      {v.steps.map((s, i) => (
        <div key={i} className="flex items-center gap-2">
          {i > 0 && (
            <div className="board-fade flex flex-col items-center text-[11px] text-[#fcd34d]" style={fadeStyle(i * stepMs - stepMs * 0.3, 220)}>
              {s.note && <span className="mb-0.5 whitespace-nowrap font-bold">{s.note}</span>}
              <svg width="28" height="12" viewBox="0 0 28 12" aria-hidden>
                <AnimatedArrow x1={2} y1={6} x2={25} y2={6} color="#fcd34d" strokeWidth={1.8} delay={i * stepMs - stepMs * 0.25} dur={220} headLen={6} halfW={3.2} />
              </svg>
            </div>
          )}
          <div
            className="board-fade border border-sky-400/50 bg-[#0d1f1c] px-2.5 py-1 text-base text-[#f1f5f9]"
            style={fadeStyle(i * stepMs, 260)}
          >
            <MathText>{`$${s.expr}$`}</MathText>
          </div>
        </div>
      ))}
    </div>
  )
}

function AnimatedArea({ v, ms }: { v: Extract<Visual, { type: 'area' }>; ms: number }) {
  const total = Math.max(600, ms)
  const cellCount = v.rows.length * v.cols.length
  return (
    <div className="inline-block">
      <table className="border-collapse text-sm">
        <thead>
          <tr className="board-fade" style={fadeStyle(0, 220)}>
            <td />
            {v.cols.map((c, i) => (
              <th key={i} className="px-3 pb-1 text-center font-bold text-[#38bdf8]">
                <MathText>{`$${c}$`}</MathText>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {v.rows.map((r, i) => (
            <tr key={i}>
              <th className="board-fade pr-2.5 text-right font-bold text-[#fcd34d]" style={fadeStyle(80 + i * 90, 220)}>
                <MathText>{`$${r}$`}</MathText>
              </th>
              {v.cells[i].map((c, j) => {
                const idx = i * v.cols.length + j
                return (
                  <td
                    key={j}
                    className="board-fade min-w-[60px] border border-sky-400/50 bg-[#0d1f1c] px-3 py-2 text-center text-[#f1f5f9]"
                    style={fadeStyle(total * 0.2 + (idx * total * 0.55) / Math.max(1, cellCount), 240)}
                  >
                    <MathText>{`$${c}$`}</MathText>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {v.caption && (
        <div className="board-fade mt-2 text-sm font-bold text-[#fcd34d]" style={fadeStyle(total * 0.78, 240)}>
          <MathText>{`$${v.caption}$`}</MathText>
        </div>
      )}
    </div>
  )
}

function AnimatedTable({ v, ms }: { v: Extract<Visual, { type: 'table' }>; ms: number }) {
  const total = Math.max(500, ms)
  const step = (total * 0.7) / Math.max(1, v.rows.length)
  return (
    <table className="border-collapse text-sm">
      <thead>
        <tr className="board-fade" style={fadeStyle(0, 220)}>
          {v.head.map((h, i) => (
            <th key={i} className="border border-sky-400/40 bg-sky-900/40 px-2.5 py-1 text-left font-bold text-[#38bdf8]">
              <MathText>{h}</MathText>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {v.rows.map((r, i) => (
          <tr key={i} className="board-fade" style={fadeStyle(150 + i * step, 240)}>
            {r.map((c, j) => (
              <td key={j} className={`border border-sky-400/30 bg-[#0d1f1c]/90 px-2.5 py-1 text-[#f1f5f9] ${j === 0 ? 'font-bold text-[#fcd34d]' : ''}`}>
                <MathText>{c}</MathText>
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function AnimatedBars({ v, ms }: { v: Extract<Visual, { type: 'bars' }>; ms: number }) {
  const W = 320, H = 148, B = 122, max = Math.max(...v.items.map(i => i.value), 1)
  const bw = (W - 24) / v.items.length
  const total = Math.max(600, ms)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[360px] select-none overflow-visible">
      <AnimatedStroke d={`M14,${B} L${W - 8},${B}`} color="#cbd5e1" strokeWidth={1.8} delay={0} dur={total * 0.2} />
      {v.items.map((it, i) => {
        const h = (it.value / max) * (B - 24)
        const x = r2(16 + i * bw + bw * 0.16)
        const w = r2(bw * 0.68)
        const y = r2(B - h)
        const dDelay = total * 0.2 + i * ((total * 0.55) / v.items.length)
        return (
          <g key={i}>
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              fill={i % 2 ? '#fcd34d' : '#38bdf8'}
              fillOpacity={0.82}
              className="board-bar"
              style={{ ...fadeStyle(dDelay, 320), transformOrigin: `${x + w / 2}px ${B}px` }}
            />
            <text x={x + w / 2} y={y - 6} fill="#f1f5f9" fontSize={10.5} fontWeight={700} textAnchor="middle" className="board-fade font-mono-num" style={fadeStyle(dDelay + 180, 180)}>
              {it.value}{v.unit ?? ''}
            </text>
            <text x={x + w / 2} y={B + 15} fill="#cbd5e1" fontSize={10.5} textAnchor="middle" className="board-fade" style={fadeStyle(dDelay, 200)}>
              {it.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

export default function AnimatedVisual({ visual, ms }: { visual: Visual; ms: number }) {
  if (visual.type === 'numberline') return <AnimatedNumberLine v={visual} ms={ms} />
  if (visual.type === 'figure') return <AnimatedGeometry spec={visual.figure} ms={ms} />
  if (visual.type === 'flow') return <AnimatedFlow v={visual} ms={ms} />
  if (visual.type === 'area') return <AnimatedArea v={visual} ms={ms} />
  if (visual.type === 'table') return <AnimatedTable v={visual} ms={ms} />
  return <AnimatedBars v={visual} ms={ms} />
}
