'use client'

// 黑板專用泛用動態解釋模組：
// 1. AnimatedFlow（因果/機制/循環流程鏈）
// 2. AnimatedWave（橫波質點振動＋波傳播 / 縱波疏密部 / 駐波節腹點）
// 3. AnimatedCircuit（串聯/並聯動態電流流動）
// 4. AnimatedReaction（化學粒子碰撞重組 / 半透膜擴散滲透）
import { useId } from 'react'
import MathText from '@/components/Tex'
import { BOARD_COLORS } from '@/components/teacher/AnimatedVisual'
import type { BoardOp } from '@/lib/board'
import { texToPlain } from '@/lib/mathify'

const r2 = (n: number) => Math.round(n * 100) / 100
const fadeStyle = (delay: number, dur = 280): React.CSSProperties =>
  ({ ['--dur' as string]: `${Math.round(dur)}ms`, ['--delay' as string]: `${Math.max(0, Math.round(delay))}ms` }) as React.CSSProperties

/** 1. 動態因果／機制／循環流程鏈 */
export function AnimatedFlow({ op, ms }: { op: Extract<BoardOp, { op: 'flow' }>; ms: number }) {
  const total = Math.max(1600, ms)
  const n = op.nodes.length
  const stepMs = Math.min(480, (total * 0.68) / Math.max(1, n))

  if (op.layout === 'cycle' && n >= 3) {
    const W = 340, H = 220, cx = W / 2, cy = H / 2, R = 74
    const pts = op.nodes.map((_, i) => {
      const ang = -Math.PI / 2 + (i * 2 * Math.PI) / n
      return { x: r2(cx + R * Math.cos(ang)), y: r2(cy + R * Math.sin(ang)) }
    })
    return (
      <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[380px] select-none overflow-visible">
          <circle cx={cx} cy={cy} r={R} fill="none" stroke="#38bdf8" strokeOpacity={0.28} strokeWidth={2} strokeDasharray="6 5" className="board-flow-dash" />
          {pts.map((p, i) => {
            const node = op.nodes[i]
            const c = BOARD_COLORS[node.color ?? 'sky']
            const dDelay = i * stepMs
            return (
              <g key={i} className="board-pop" style={fadeStyle(dDelay, 280)}>
                <rect x={p.x - 46} y={p.y - 17} width={92} height={34} rx={6} fill="#142a26" stroke={c} strokeWidth={1.8} />
                <text x={p.x} y={node.sub ? p.y - 3 : p.y + 4} fill={c} fontSize={11} fontWeight={700} textAnchor="middle">
                  {texToPlain(node.label)}
                </text>
                {node.sub && (
                  <text x={p.x} y={p.y + 11} fill="#cbd5e1" fontSize={9.5} textAnchor="middle">
                    {texToPlain(node.sub)}
                  </text>
                )}
              </g>
            )
          })}
        </svg>
      </div>
    )
  }

  const horiz = op.layout === 'horizontal'
  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-3">
      <div className={horiz ? 'flex flex-wrap items-center gap-2' : 'flex flex-col gap-1.5'}>
        {op.nodes.map((node, i) => {
          const c = BOARD_COLORS[node.color ?? (i === 0 ? 'yellow' : i === n - 1 ? 'red' : 'sky')]
          const delay = i * stepMs
          return (
            <div key={i} className={horiz ? 'flex items-center gap-2' : 'flex flex-col items-start gap-1'}>
              <div
                className="board-fade flex items-center gap-2 border px-2.5 py-1.5"
                style={{
                  ...fadeStyle(delay, 320),
                  borderColor: `${c}88`,
                  backgroundColor: `${c}14`,
                }}
              >
                {node.badge && (
                  <span
                    className="px-1.5 py-0.5 font-hud text-[10px] font-bold"
                    style={{ backgroundColor: `${c}28`, color: c }}
                  >
                    {node.badge}
                  </span>
                )}
                <div className="text-sm font-bold leading-snug" style={{ color: c }}>
                  <MathText>{node.label}</MathText>
                  {node.sub && (
                    <div className="text-xs font-normal text-slate-200/90">
                      <MathText>{node.sub}</MathText>
                    </div>
                  )}
                </div>
              </div>
              {i < n - 1 && (
                <svg
                  width={horiz ? 28 : 24}
                  height={horiz ? 16 : 22}
                  viewBox={horiz ? '0 0 28 16' : '0 0 24 22'}
                  className={horiz ? 'shrink-0' : 'ml-6 shrink-0'}
                >
                  <path
                    d={horiz ? 'M2,8 L24,8' : 'M12,1 L12,19'}
                    stroke="#38bdf8"
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    className="board-flow-dash"
                  />
                  <path
                    d={horiz ? 'M19,4 L25,8 L19,12' : 'M8,14 L12,20 L16,14'}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </div>
          )
        })}
        {op.effects && op.effects.length > 0 && (
          <div
            className="board-fade mt-1 flex flex-wrap gap-1.5 border-t border-white/10 pt-2"
            style={fadeStyle(n * stepMs, 300)}
          >
            {op.effects.map((ef, j) => {
              const ec = BOARD_COLORS[ef.color ?? 'emerald']
              return (
                <span
                  key={j}
                  className="border px-2 py-0.5 text-xs font-bold"
                  style={{ borderColor: `${ec}70`, backgroundColor: `${ec}1a`, color: ec }}
                >
                  <MathText>{ef.label}</MathText>
                </span>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}

/** 2. 動態波動模組（橫波、縱波、駐波） */
export function AnimatedWave({ op, ms }: { op: Extract<BoardOp, { op: 'wave' }>; ms: number }) {
  const W = 380, H = 200, midY = 104, amp = 36, wl = 120
  const color = BOARD_COLORS[op.color ?? 'sky']
  const total = Math.max(1600, ms)

  if (op.mode === 'longitudinal') {
    const cols = 18
    return (
      <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
          <line x1={20} y1={midY} x2={W - 20} y2={midY} stroke="#64748b" strokeWidth={1.2} strokeDasharray="4 4" />
          {Array.from({ length: cols }, (_, i) => {
            const x = r2(34 + i * ((W - 68) / (cols - 1)))
            const phase = -Math.round((i % 6) * 240)
            return (
              <g key={i}>
                <line
                  x1={x}
                  y1={midY - 30}
                  x2={x}
                  y2={midY + 30}
                  stroke={color}
                  strokeWidth={2.2}
                  className="board-wave-long"
                  style={{ ['--delay' as string]: `${phase}ms` } as React.CSSProperties}
                />
                <circle
                  cx={x}
                  cy={midY}
                  r={3.5}
                  fill="#fcd34d"
                  className="board-wave-long"
                  style={{ ['--delay' as string]: `${phase}ms` } as React.CSSProperties}
                />
              </g>
            )
          })}
          <text x={W / 2} y={32} fill="#cbd5e1" fontSize={11.5} fontWeight={700} textAnchor="middle">
            縱波（介質左右振動，形成疏部與密部向前傳遞）
          </text>
          {op.speedLabel && (
            <g className="board-fade" style={fadeStyle(total * 0.25, 300)}>
              <line x1={120} y1={164} x2={260} y2={164} stroke="#fcd34d" strokeWidth={2} />
              <path d="M253,160 L261,164 L253,168" fill="none" stroke="#fcd34d" strokeWidth={2} strokeLinecap="round" />
              <text x={190} y={182} fill="#fcd34d" fontSize={11.5} fontWeight={700} textAnchor="middle">{op.speedLabel}</text>
            </g>
          )}
        </svg>
      </div>
    )
  }

  // 橫波（兩倍波長寬度平移形成連續前進波）或駐波
  const pts: string[] = []
  const maxW = op.mode === 'standing' ? W - 40 : wl * 4
  for (let x = 0; x <= maxW; x += 6) {
    const y = r2(midY - amp * Math.sin((2 * Math.PI * x) / wl))
    pts.push(`${x === 0 ? 'M' : 'L'}${r2(x + 20)},${y}`)
  }
  const waveD = pts.join(' ')

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-hidden">
        <defs>
          <clipPath id="wave-clip">
            <rect x={20} y={20} width={W - 40} height={H - 40} />
          </clipPath>
        </defs>
        <line x1={20} y1={midY} x2={W - 20} y2={midY} stroke="#64748b" strokeWidth={1.2} strokeDasharray="4 4" />
        <g clipPath="url(#wave-clip)">
          <path
            d={waveD}
            fill="none"
            stroke={color}
            strokeWidth={2.8}
            className={op.mode === 'standing' ? 'board-wave-stand' : 'board-wave-shift'}
          />
        </g>

        {/* 質點原地上下振動指示 */}
        <g>
          <line x1={140} y1={midY - amp - 6} x2={140} y2={midY + amp + 6} stroke="#fb7185" strokeWidth={1.4} strokeDasharray="3 3" />
          <circle cx={140} cy={midY} r={5.5} fill="#fb7185" stroke="#142a26" strokeWidth={1.6} className="board-wave-bob" />
          <text x={150} y={midY - amp - 8} fill="#fb7185" fontSize={10.5} fontWeight={700}>質點上下振動</text>
        </g>

        {op.wavelength && (
          <g className="board-fade" style={fadeStyle(total * 0.15, 280)}>
            <line x1={50} y1={42} x2={50 + wl} y2={42} stroke="#fcd34d" strokeWidth={1.6} />
            <line x1={50} y1={37} x2={50} y2={47} stroke="#fcd34d" strokeWidth={1.6} />
            <line x1={50 + wl} y1={37} x2={50 + wl} y2={47} stroke="#fcd34d" strokeWidth={1.6} />
            <text x={50 + wl / 2} y={32} fill="#fcd34d" fontSize={11} fontWeight={700} textAnchor="middle">{op.wavelength}</text>
          </g>
        )}

        {op.amplitude && (
          <g className="board-fade" style={fadeStyle(total * 0.2, 280)}>
            <line x1={20} y1={midY - amp} x2={344} y2={midY - amp} stroke="#34d399" strokeOpacity={0.35} strokeWidth={1.2} strokeDasharray="4 4" />
            <line x1={336} y1={midY} x2={336} y2={midY - amp} stroke="#34d399" strokeWidth={1.8} />
            <line x1={331} y1={midY} x2={341} y2={midY} stroke="#34d399" strokeWidth={1.5} />
            <line x1={331} y1={midY - amp} x2={341} y2={midY - amp} stroke="#34d399" strokeWidth={1.5} />
            <text x={328} y={midY - amp / 2 + 4} fill="#34d399" fontSize={11} fontWeight={700} textAnchor="end">{op.amplitude}</text>
          </g>
        )}

        {op.speedLabel && op.mode !== 'standing' && (
          <g className="board-fade" style={fadeStyle(total * 0.25, 280)}>
            <line x1={210} y1={170} x2={330} y2={170} stroke="#38bdf8" strokeWidth={2} />
            <path d="M323,166 L331,170 L323,174" fill="none" stroke="#38bdf8" strokeWidth={2} strokeLinecap="round" />
            <text x={270} y={187} fill="#38bdf8" fontSize={11} fontWeight={700} textAnchor="middle">{op.speedLabel}</text>
          </g>
        )}
      </svg>
    </div>
  )
}

/** 3. 動態電路與電流流動 */
export function AnimatedCircuit({ op }: { op: Extract<BoardOp, { op: 'circuit' }>; ms: number }) {
  const W = 380, H = 200
  const isParallel = op.kind === 'parallel'
  const parts = op.parts.slice(0, 3)

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
        {/* 主導線 */}
        <rect x={60} y={40} width={260} height={120} rx={8} fill="none" stroke="#94a3b8" strokeWidth={2.2} />
        <rect x={60} y={40} width={260} height={120} rx={8} fill="none" stroke="#38bdf8" strokeWidth={2.4} strokeDasharray="6 14" className="board-current-dash" />

        {isParallel && (
          <>
            <line x1={60} y1={100} x2={320} y2={100} stroke="#94a3b8" strokeWidth={2.2} />
            <line x1={60} y1={100} x2={320} y2={100} stroke="#38bdf8" strokeWidth={2.4} strokeDasharray="6 14" className="board-current-dash" />
          </>
        )}

        {/* 電池（左側） */}
        <g transform="translate(60, 100)">
          <rect x={-12} y={-20} width={24} height={40} fill="#142a26" />
          <line x1={-12} y1={-8} x2={12} y2={-8} stroke="#fcd34d" strokeWidth={3} />
          <line x1={-6} y1={8} x2={6} y2={8} stroke="#fcd34d" strokeWidth={2} />
          <text x={-18} y={4} fill="#fcd34d" fontSize={11.5} fontWeight={700} textAnchor="end">{op.voltage ?? 'V'}</text>
        </g>

        {/* 電流標籤 */}
        {op.current && (
          <text x={190} y={24} fill="#38bdf8" fontSize={11.5} fontWeight={700} textAnchor="middle">
            電流 I = {op.current}
          </text>
        )}

        {/* 電阻 / 燈泡 */}
        {parts.map((p, i) => {
          const c = BOARD_COLORS[p.color ?? (i === 0 ? 'sky' : 'yellow')]
          const rx = isParallel ? 190 : 120 + i * (140 / Math.max(1, parts.length - 1 || 1))
          const ry = isParallel ? (i === 0 ? 40 : i === 1 ? 100 : 160) : 40
          return (
            <g key={i} transform={`translate(${r2(rx)}, ${r2(ry)})`}>
              <rect x={-26} y={-12} width={52} height={24} rx={4} fill="#1e3a34" stroke={c} strokeWidth={2} />
              <text x={0} y={4} fill={c} fontSize={11} fontWeight={700} textAnchor="middle">
                {p.label}{p.value ? ` ${p.value}` : ''}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** 4. 微觀粒子重組／半透膜擴散滲透 */
export function AnimatedReaction({ op, ms }: { op: Extract<BoardOp, { op: 'reaction' }>; ms: number }) {
  const W = 380, H = 190
  const total = Math.max(1600, ms)
  const isDiff = op.mode === 'diffusion'

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
        {/* 中央分隔（反應箭頭或半透膜） */}
        {isDiff ? (
          <g>
            <line x1={W / 2} y1={24} x2={W / 2} y2={156} stroke="#94a3b8" strokeWidth={2.4} strokeDasharray="6 6" />
            <text x={W / 2} y={176} fill="#cbd5e1" fontSize={10.5} fontWeight={700} textAnchor="middle">半透膜（擴散平衡）</text>
          </g>
        ) : (
          <g className="board-fade" style={fadeStyle(total * 0.35, 300)}>
            <line x1={164} y1={92} x2={216} y2={92} stroke="#fcd34d" strokeWidth={2.6} />
            <path d="M208,87 L218,92 L208,97" fill="none" stroke="#fcd34d" strokeWidth={2.6} strokeLinecap="round" />
            {op.note && (
              <text x={190} y={76} fill="#fcd34d" fontSize={11} fontWeight={700} textAnchor="middle">
                {op.note.replace(/\$/g, '')}
              </text>
            )}
          </g>
        )}

        {/* 左側反應物 / 高濃度粒子 */}
        {op.left.map((sp, i) => {
          const c = BOARD_COLORS[sp.color ?? 'sky']
          const cnt = sp.count ?? 2
          const baseY = 58 + i * 54
          return (
            <g key={`l${i}`}>
              {Array.from({ length: cnt }, (_, k) => (
                <circle
                  key={k}
                  cx={48 + k * 24}
                  cy={baseY}
                  r={9}
                  fill="#1e3a34"
                  stroke={c}
                  strokeWidth={2}
                  className={isDiff ? 'board-react-drift' : 'board-pop'}
                  style={fadeStyle(i * 180 + k * 90, isDiff ? 2200 : 280)}
                />
              ))}
              <text x={68} y={baseY + 24} fill={c} fontSize={11} fontWeight={700} textAnchor="middle">
                {sp.label.replace(/\$/g, '')}
              </text>
            </g>
          )
        })}

        {/* 右側生成物 / 低濃度粒子 */}
        {op.right.map((sp, i) => {
          const c = BOARD_COLORS[sp.color ?? 'emerald']
          const cnt = sp.count ?? 2
          const baseY = 58 + i * 54
          const delay = isDiff ? 200 : total * 0.45 + i * 180
          return (
            <g key={`r${i}`} className="board-pop" style={fadeStyle(delay, 320)}>
              {Array.from({ length: cnt }, (_, k) => (
                <g key={k} transform={`translate(${264 + k * 28}, ${baseY})`}>
                  <circle cx={0} cy={0} r={10} fill="#1e3a34" stroke={c} strokeWidth={2} />
                  <circle cx={6} cy={-6} r={4.5} fill="#1e3a34" stroke="#38bdf8" strokeWidth={1.6} />
                </g>
              ))}
              <text x={286} y={baseY + 24} fill={c} fontSize={11} fontWeight={700} textAnchor="middle">
                {sp.label.replace(/\$/g, '')}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** 5. 透鏡成像：兩條主光線加上成像位置都照薄透鏡公式算，超出框的自動縮小 */
export function AnimatedOptics({ op, ms }: { op: Extract<BoardOp, { op: 'optics' }>; ms: number }) {
  const clipId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const W = 380, H = 220, cx = 190, cy = 112
  const concave = op.kind === 'concave'
  const f0 = op.focal ?? 48, u0 = op.objDist ?? 96
  const atFocus = !concave && Math.abs(u0 - f0) < f0 * 0.04
  const fs = concave ? -f0 : f0
  const v0 = atFocus ? Infinity : (u0 * fs) / (u0 - fs)      // 正＝鏡後實像，負＝同側虛像
  const mag = atFocus ? 1 : Math.abs(v0 / u0)
  const k = Math.min(1.4, 162 / Math.max(u0, f0, atFocus ? 0 : Math.abs(v0)))
  const f = f0 * k, u = u0 * k, v = atFocus ? Infinity : v0 * k
  const objH = Math.min(46, 82 / Math.max(1, mag))
  const objX = r2(cx - u), objTop = r2(cy - objH)
  const virtual = v < 0
  const imgX = r2(cx + v), imgTop = r2(cy + (virtual ? -1 : 1) * objH * mag)
  const total = Math.max(1800, ms)
  // 出射光線畫到右邊框為止（實像要穿過像點）
  const far = W - 14
  const ray1 = r2(objTop + ((far - cx) * objH) / (concave ? -f : f))
  const ray2 = r2(cy + ((far - cx) * objH) / u)
  const lens = concave
    ? `M${cx - 13},${cy - 78} L${cx + 13},${cy - 78} Q${cx + 1},${cy} ${cx + 13},${cy + 78} L${cx - 13},${cy + 78} Q${cx - 1},${cy} ${cx - 13},${cy - 78} Z`
    : `M${cx},${cy - 78} Q${cx + 16},${cy} ${cx},${cy + 78} Q${cx - 16},${cy} ${cx},${cy - 78} Z`
  const auto = virtual ? `正立${mag > 1.02 ? '放大' : '縮小'}虛像` : `倒立${Math.abs(mag - 1) < 0.03 ? '等大' : mag > 1 ? '放大' : '縮小'}實像`

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none">
        <defs><clipPath id={clipId}><rect x={6} y={4} width={W - 12} height={H - 8} /></clipPath></defs>
        <line x1={10} y1={cy} x2={W - 10} y2={cy} stroke="#64748b" strokeWidth={1.3} strokeDasharray="5 4" />
        <path d={lens} fill="#38bdf8" fillOpacity={0.14} stroke="#38bdf8" strokeWidth={2} />
        {[-2, -1, 1, 2].map(n => {
          const fx = cx + n * f
          return fx > 14 && fx < W - 14 ? (
            <g key={n}>
              <circle cx={r2(fx)} cy={cy} r={3} fill="#94a3b8" />
              <text x={r2(fx)} y={cy + 14} fill="#94a3b8" fontSize={10} textAnchor="middle">{Math.abs(n) === 1 ? 'F' : '2F'}</text>
            </g>
          ) : null
        })}
        <g className="board-fade" style={fadeStyle(80, 260)}>
          <path d={`M${objX},${cy} L${objX},${objTop} M${objX - 5},${objTop + 7} L${objX},${objTop} L${objX + 5},${objTop + 7}`} fill="none" stroke="#fcd34d" strokeWidth={2.8} />
          <text x={objX} y={cy + 28} fill="#fcd34d" fontSize={11} fontWeight={700} textAnchor="middle">{op.objLabel ?? '物體'}</text>
        </g>
        <g clipPath={`url(#${clipId})`}>
          {/* 平行主軸：凸透鏡折向後焦點；凹透鏡往外散開，反向延長過前焦點 */}
          <path d={`M${objX},${objTop} L${cx},${objTop} L${far},${ray1}`} pathLength={1} fill="none" stroke="#fb7185" strokeWidth={2} className="board-stroke" style={fadeStyle(total * 0.18, 620)} />
          <path d={`M${objX},${objTop} L${far},${ray2}`} pathLength={1} fill="none" stroke="#34d399" strokeWidth={2} className="board-stroke" style={fadeStyle(total * 0.36, 620)} />
          {virtual && (
            <path
              d={`M${cx},${objTop} L${concave ? r2(cx - f) : imgX},${concave ? cy : imgTop}${concave ? '' : ` M${objX},${objTop} L${imgX},${imgTop}`}`}
              fill="none" stroke="#f1f5f9" strokeOpacity={0.6} strokeWidth={1.5} strokeDasharray="4 4" className="board-fade" style={fadeStyle(total * 0.55, 280)}
            />
          )}
        </g>
        {atFocus ? (
          <text x={W - 12} y={18} fill="#38bdf8" fontSize={11} fontWeight={700} textAnchor="end" className="board-fade" style={fadeStyle(total * 0.62, 320)}>物體在焦點上：折射後平行，不成像</text>
        ) : (
          <g className="board-fade" style={fadeStyle(total * 0.62, 320)}>
            <path
              d={`M${imgX},${cy} L${imgX},${imgTop} M${imgX - 5},${imgTop + (virtual ? 7 : -7)} L${imgX},${imgTop} L${imgX + 5},${imgTop + (virtual ? 7 : -7)}`}
              fill="none" stroke="#38bdf8" strokeWidth={2.8} strokeDasharray={virtual ? '4 3' : undefined}
            />
            <text x={Math.max(48, Math.min(W - 48, imgX))} y={virtual ? Math.max(12, imgTop - 7) : Math.min(H - 4, imgTop + 15)} fill="#38bdf8" fontSize={11} fontWeight={700} textAnchor="middle">{auto}</text>
          </g>
        )}
      </svg>
    </div>
  )
}

/** 6. 動態天平／槓桿力矩平衡 */
export function AnimatedBalance({ op, ms }: { op: Extract<BoardOp, { op: 'balance' }>; ms: number }) {
  const W = 380, H = 185, cx = 190, fy = 136
  const total = Math.max(1500, ms)
  const targetDeg = op.tilt === 'left' ? -8 : op.tilt === 'right' ? 8 : 0

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
        {/* 支點 */}
        <polygon points={`${cx},${fy - 22} ${cx - 16},${fy + 8} ${cx + 16},${fy + 8}`} fill="#1e3a34" stroke="#94a3b8" strokeWidth={2} />
        <g
          className="board-balance-beam"
          style={{
            ['--tilt' as string]: `${targetDeg}deg`,
            ['--dur' as string]: `${Math.min(1200, total * 0.55)}ms`,
            transformOrigin: `${cx}px ${fy - 22}px`,
          } as React.CSSProperties}
        >
          <line x1={64} y1={fy - 22} x2={316} y2={fy - 22} stroke="#cbd5e1" strokeWidth={3.5} strokeLinecap="round" />
          {/* 左盤 */}
          <rect x={56} y={fy - 62} width={88} height={34} rx={5} fill="#1e3a34" stroke="#38bdf8" strokeWidth={2} />
          <text x={100} y={fy - 41} fill="#38bdf8" fontSize={12} fontWeight={700} textAnchor="middle">{texToPlain(op.leftLabel)}</text>
          {/* 右盤 */}
          <rect x={236} y={fy - 62} width={88} height={34} rx={5} fill="#1e3a34" stroke="#fcd34d" strokeWidth={2} />
          <text x={280} y={fy - 41} fill="#fcd34d" fontSize={12} fontWeight={700} textAnchor="middle">{texToPlain(op.rightLabel)}</text>
          {op.leftArm && <text x={142} y={fy - 8} fill="#94a3b8" fontSize={10.5} textAnchor="middle">{op.leftArm}</text>}
          {op.rightArm && <text x={238} y={fy - 8} fill="#94a3b8" fontSize={10.5} textAnchor="middle">{op.rightArm}</text>}
        </g>
      </svg>
    </div>
  )
}

/** 7. 動態能量消長與守恆柱狀圖 */
export function AnimatedEnergy({ op, ms }: { op: Extract<BoardOp, { op: 'energy' }>; ms: number }) {
  const total = Math.max(1500, ms)
  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-3">
      <div className="space-y-2.5">
        {op.items.map((it, i) => {
          const c = BOARD_COLORS[it.color ?? (i === 0 ? 'sky' : i === 1 ? 'yellow' : 'emerald')]
          return (
            <div key={i} className="space-y-1">
              <div className="flex items-center justify-between text-xs font-bold" style={{ color: c }}>
                <span>{it.label}</span>
                <span className="font-mono-num">{it.from}% → {it.to}%</span>
              </div>
              <div className="h-3.5 w-full overflow-hidden bg-white/10">
                <div
                  className="board-energy-bar h-full"
                  style={{
                    backgroundColor: c,
                    ['--from' as string]: `${it.from}%`,
                    ['--to' as string]: `${it.to}%`,
                    ['--dur' as string]: `${Math.min(1600, total * 0.65)}ms`,
                  } as React.CSSProperties}
                />
              </div>
            </div>
          )
        })}
        {op.totalLabel && (
          <div className="border-t border-white/10 pt-1.5 text-center text-xs font-bold text-emerald-300">
            {op.totalLabel}
          </div>
        )}
      </div>
    </div>
  )
}

/** 8. 相變化加熱曲線（潛熱平台動態攀升） */
export function AnimatedThermo({ op, ms }: { op: Extract<BoardOp, { op: 'thermo' }>; ms: number }) {
  const W = 380, H = 200
  const total = Math.max(1800, ms)
  const cool = op.mode === 'cooling'
  const curveD = cool ? 'M48,34 L84,68 L162,68 L222,122 L302,122 L350,162' : 'M48,162 L96,122 L176,122 L236,68 L314,68 L350,34'
  const melt = cool ? { x: 222, d: total * 0.58 } : { x: 96, d: total * 0.35 }
  const boil = cool ? { x: 84, d: total * 0.35 } : { x: 236, d: total * 0.58 }
  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
        <line x1={48} y1={168} x2={358} y2={168} stroke="#94a3b8" strokeWidth={1.6} />
        <line x1={48} y1={168} x2={48} y2={24} stroke="#94a3b8" strokeWidth={1.6} />
        <text x={358} y={184} fill="#94a3b8" fontSize={10.5} textAnchor="end">{cool ? '冷卻時間（放熱）' : '加熱時間（吸熱）'}</text>
        <text x={54} y={24} fill="#94a3b8" fontSize={10.5}>溫度 T</text>
        {op.substance && <text x={200} y={24} fill="#38bdf8" fontSize={11.5} fontWeight={700} textAnchor="middle">{op.substance}的三態變化</text>}

        <path d={curveD} pathLength={1} fill="none" stroke="#38bdf8" strokeWidth={2.8} className="board-stroke" style={fadeStyle(120, total * 0.65)} />

        {/* 潛熱平台高亮 */}
        <g className="board-fade" style={fadeStyle(melt.d, 300)}>
          <line x1={melt.x} y1={122} x2={melt.x + 80} y2={122} stroke="#fcd34d" strokeWidth={4} />
          <text x={melt.x + 40} y={110} fill="#fcd34d" fontSize={10.5} fontWeight={700} textAnchor="middle">{op.meltLabel ?? (cool ? '凝固（液+固）' : '熔化（固+液）')}</text>
        </g>
        <g className="board-fade" style={fadeStyle(boil.d, 300)}>
          <line x1={boil.x} y1={68} x2={boil.x + 78} y2={68} stroke="#fb7185" strokeWidth={4} />
          <text x={boil.x + 39} y={56} fill="#fb7185" fontSize={10.5} fontWeight={700} textAnchor="middle">{op.boilLabel ?? (cool ? '凝結（氣+液）' : '沸騰（液+氣）')}</text>
        </g>
      </svg>
    </div>
  )
}

