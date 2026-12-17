'use client'

// 黑板專用泛用動態解釋模組：
// 1. AnimatedFlow（因果/機制/循環流程鏈）
// 2. AnimatedWave（橫波質點振動＋波傳播 / 縱波疏密部 / 駐波節腹點）
// 3. AnimatedCircuit（串聯/並聯動態電流流動）
// 4. AnimatedReaction（化學粒子碰撞重組 / 半透膜擴散滲透）
import MathText from '@/components/Tex'
import { BOARD_COLORS } from '@/components/teacher/AnimatedVisual'
import type { BoardOp } from '@/lib/board'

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
          <circle cx={cx} cy={cy} r={R} fill="none" stroke="#38bdf8" strokeOpacity={0.32} strokeWidth={2.2} strokeDasharray="6 5" className="board-flow-dash" />
          {/* 持續沿循環軌道運行的訊號光球 */}
          <g className="board-cycle-orbit" style={{ transformOrigin: `${cx}px ${cy}px` }}>
            <circle cx={cx} cy={cy - R} r={7} fill="#fcd34d" fillOpacity={0.28} />
            <circle cx={cx} cy={cy - R} r={4} fill="#fcd34d" stroke="#142a26" strokeWidth={1.2} />
          </g>
          {pts.map((p, i) => {
            const node = op.nodes[i]
            const c = BOARD_COLORS[node.color ?? 'sky']
            const dDelay = i * stepMs
            return (
              <g key={i} className="board-pop" style={fadeStyle(dDelay, 280)}>
                <rect x={p.x - 46} y={p.y - 17} width={92} height={34} rx={6} fill="#142a26" stroke={c} strokeWidth={1.8} />
                <text x={p.x} y={node.sub ? p.y - 3 : p.y + 4} fill={c} fontSize={11} fontWeight={700} textAnchor="middle">
                  {node.label.replace(/\$/g, '')}
                </text>
                {node.sub && (
                  <text x={p.x} y={p.y + 11} fill="#cbd5e1" fontSize={9.5} textAnchor="middle">
                    {node.sub.replace(/\$/g, '')}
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
      <div className={horiz ? 'flex flex-wrap items-center gap-2' : 'flex flex-col gap-1'}>
        {op.nodes.map((node, i) => {
          const c = BOARD_COLORS[node.color ?? (i === 0 ? 'yellow' : i === n - 1 ? 'red' : 'sky')]
          const delay = i * stepMs
          return (
            <div key={i} className={horiz ? 'flex items-center gap-2' : 'flex flex-col items-start gap-0.5'}>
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
                  width={horiz ? 34 : 28}
                  height={horiz ? 18 : 26}
                  viewBox={horiz ? '0 0 34 18' : '0 0 28 26'}
                  className={horiz ? 'shrink-0' : 'ml-6 shrink-0'}
                >
                  <path
                    d={horiz ? 'M2,9 L30,9' : 'M14,1 L14,22'}
                    stroke="#38bdf8"
                    strokeOpacity={0.6}
                    strokeWidth={2}
                    strokeDasharray="4 4"
                    className="board-flow-dash"
                  />
                  <path
                    d={horiz ? 'M24,5 L31,9 L24,13' : 'M10,17 L14,23 L18,17'}
                    fill="none"
                    stroke="#38bdf8"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  <circle
                    cx={horiz ? 4 : 14}
                    cy={horiz ? 9 : 3}
                    r={3.2}
                    fill="#fcd34d"
                    className={horiz ? 'board-signal-h' : 'board-signal-v'}
                    style={{ ['--delay' as string]: `${Math.round(i * 260)}ms` } as React.CSSProperties}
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
export function AnimatedReaction({ op }: { op: Extract<BoardOp, { op: 'reaction' }>; ms: number }) {
  const W = 380, H = 196
  const isDiff = op.mode === 'diffusion'

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
        {isDiff ? (
          <g>
            <line x1={W / 2} y1={22} x2={W / 2} y2={156} stroke="#94a3b8" strokeWidth={2.4} strokeDasharray="6 6" />
            <text x={W / 2} y={176} fill="#cbd5e1" fontSize={10.5} fontWeight={700} textAnchor="middle">
              半透膜（高濃度 → 低濃度擴散平衡）
            </text>
          </g>
        ) : (
          <g>
            <circle cx={190} cy={92} r={22} fill="none" stroke="#fcd34d" strokeWidth={2} className="board-react-burst" />
            <line x1={164} y1={92} x2={216} y2={92} stroke="#fcd34d" strokeWidth={2.4} />
            <path d="M208,87 L218,92 L208,97" fill="none" stroke="#fcd34d" strokeWidth={2.4} strokeLinecap="round" />
            {op.note && (
              <text x={190} y={56} fill="#fcd34d" fontSize={11} fontWeight={700} textAnchor="middle">
                {op.note.replace(/\$/g, '')}
              </text>
            )}
          </g>
        )}

        {/* 左側反應物飛向中央碰撞 / 高濃度粒子穿過半透膜 */}
        {op.left.map((sp, i) => {
          const c = BOARD_COLORS[sp.color ?? 'sky']
          const cnt = sp.count ?? 2
          const baseY = 58 + i * 54
          return (
            <g key={`l${i}`}>
              {Array.from({ length: cnt }, (_, k) => {
                const startX = 46 + k * 24
                const startY = isDiff ? 46 + ((i * cnt + k) % 4) * 28 : baseY
                const dx = isDiff ? 185 : 184 - startX
                const dy = isDiff ? ((k % 2 === 0 ? 1 : -1) * 10) : 92 - startY
                return (
                  <circle
                    key={k}
                    cx={startX}
                    cy={startY}
                    r={isDiff ? 7.5 : 9}
                    fill="#1e3a34"
                    stroke={c}
                    strokeWidth={2}
                    className={isDiff ? 'board-diff-cross' : 'board-react-collide'}
                    style={{
                      ['--dx' as string]: `${r2(dx)}px`,
                      ['--dy' as string]: `${r2(dy)}px`,
                      ['--delay' as string]: `${isDiff ? -((i * 3 + k * 2) * 320) : 0}ms`,
                    } as React.CSSProperties}
                  />
                )
              })}
              <text x={68} y={baseY + 26} fill={c} fontSize={11} fontWeight={700} textAnchor="middle">
                {sp.label.replace(/\$/g, '')}
              </text>
            </g>
          )
        })}

        {/* 右側生成物由中央重組飛出 / 低濃度平衡 */}
        {op.right.map((sp, i) => {
          const c = BOARD_COLORS[sp.color ?? 'emerald']
          const cnt = sp.count ?? 2
          const baseY = 58 + i * 54
          return (
            <g key={`r${i}`}>
              {Array.from({ length: cnt }, (_, k) => {
                const endX = 272 + k * 28
                const dx = isDiff ? 0 : 196 - endX
                const dy = isDiff ? 0 : 92 - baseY
                return (
                  <g
                    key={k}
                    transform={`translate(${endX}, ${baseY})`}
                    className={isDiff ? undefined : 'board-react-emerge'}
                    style={{
                      ['--sx' as string]: `${r2(dx)}px`,
                      ['--sy' as string]: `${r2(dy)}px`,
                    } as React.CSSProperties}
                  >
                    <circle cx={0} cy={0} r={9.5} fill="#1e3a34" stroke={c} strokeWidth={2} />
                    {!isDiff && <circle cx={6} cy={-6} r={4.5} fill="#1e3a34" stroke="#38bdf8" strokeWidth={1.6} />}
                  </g>
                )
              })}
              <text x={292} y={baseY + 26} fill={c} fontSize={11} fontWeight={700} textAnchor="middle">
                {sp.label.replace(/\$/g, '')}
              </text>
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** 5. 光學透鏡／面鏡三條主光線動態成像 */
export function AnimatedOptics({ op, ms }: { op: Extract<BoardOp, { op: 'optics' }>; ms: number }) {
  const W = 380, H = 220, cx = 190, cy = 116
  const f = Math.max(28, Math.min(72, op.focal ?? 48))
  const u = Math.max(22, Math.min(148, op.objDist ?? 96))
  const objH = 44
  const objX = r2(cx - u), objTopY = r2(cy - objH)
  const isVirtual = u < f
  const v = Math.abs(u - f) < 4 ? 140 : (u * f) / (u - f)
  const clampedV = Math.max(-145, Math.min(155, v))
  const imgX = r2(cx + clampedV)
  const imgH = r2(objH * (clampedV / u))
  const imgTopY = r2(cy + imgH)
  const total = Math.max(1800, ms)

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
        {/* 主軸與透鏡/面鏡 */}
        <line x1={18} y1={cy} x2={W - 18} y2={cy} stroke="#64748b" strokeWidth={1.3} strokeDasharray="5 4" />
        <ellipse cx={cx} cy={cy} rx={7} ry={78} fill="#38bdf8" fillOpacity={0.12} stroke="#38bdf8" strokeWidth={2} />
        {[cx - f, cx - 2 * f, cx + f, cx + 2 * f].map((fx, idx) =>
          fx > 22 && fx < W - 22 ? (
            <g key={idx}>
              <circle cx={r2(fx)} cy={cy} r={3} fill="#94a3b8" />
              <text x={r2(fx)} y={cy + 14} fill="#94a3b8" fontSize={10} textAnchor="middle">
                {idx % 2 === 0 ? 'F' : '2F'}
              </text>
            </g>
          ) : null,
        )}

        {/* 物體箭頭 */}
        <g className="board-fade" style={fadeStyle(80, 260)}>
          <line x1={objX} y1={cy} x2={objX} y2={objTopY} stroke="#fcd34d" strokeWidth={3} />
          <path d={`M${objX - 5},${objTopY + 7} L${objX},${objTopY} L${objX + 5},${objTopY + 7}`} fill="none" stroke="#fcd34d" strokeWidth={2.4} />
          <text x={objX} y={objTopY - 8} fill="#fcd34d" fontSize={11} fontWeight={700} textAnchor="middle">{op.objLabel ?? '物體'}</text>
        </g>

        {/* 光線 1：平行主軸 -> 過焦點 */}
        <path
          d={`M${objX},${objTopY} L${cx},${objTopY} L${isVirtual ? cx + 135 : imgX},${isVirtual ? r2(objTopY + (135 * objH) / f) : imgTopY}`}
          pathLength={1}
          fill="none"
          stroke="#fb7185"
          strokeWidth={2}
          className="board-stroke"
          style={fadeStyle(total * 0.18, 620)}
        />
        {/* 光線 2：過鏡心不偏折 */}
        <path
          d={`M${objX},${objTopY} L${isVirtual ? cx + 135 : imgX},${isVirtual ? r2(cy + (135 * objH) / u) : imgTopY}`}
          pathLength={1}
          fill="none"
          stroke="#34d399"
          strokeWidth={2}
          className="board-stroke"
          style={fadeStyle(total * 0.36, 620)}
        />
        {isVirtual && (
          <path
            d={`M${cx},${objTopY} L${imgX},${imgTopY} M${cx},${cy} L${imgX},${imgTopY}`}
            fill="none"
            stroke="#fb7185"
            strokeOpacity={0.55}
            strokeWidth={1.5}
            strokeDasharray="4 4"
            className="board-fade"
            style={fadeStyle(total * 0.55, 280)}
          />
        )}

        {/* 成像箭頭 */}
        <g className="board-fade" style={fadeStyle(total * 0.62, 320)}>
          <line x1={imgX} y1={cy} x2={imgX} y2={imgTopY} stroke="#38bdf8" strokeWidth={3} strokeDasharray={isVirtual ? '4 3' : undefined} />
          <text x={imgX} y={imgTopY + (imgTopY > cy ? 14 : -10)} fill="#38bdf8" fontSize={11} fontWeight={700} textAnchor="middle">
            {op.imgLabel ?? (isVirtual ? '正立放大虛像' : '倒立實像')}
          </text>
        </g>
      </svg>
    </div>
  )
}

/** 6. 動態天平／槓桿力矩平衡 */
export function AnimatedBalance({ op, ms }: { op: Extract<BoardOp, { op: 'balance' }>; ms: number }) {
  const W = 380, H = 195, cx = 190, fy = 136
  const total = Math.max(1500, ms)
  const targetDeg = op.tilt === 'left' ? -8 : op.tilt === 'right' ? 8 : 0

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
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
          {/* 左盤與向下施力箭頭 */}
          <rect x={52} y={fy - 62} width={92} height={34} rx={5} fill="#1e3a34" stroke="#38bdf8" strokeWidth={2} />
          <text x={98} y={fy - 41} fill="#38bdf8" fontSize={12} fontWeight={700} textAnchor="middle">{op.leftLabel.replace(/\$/g, '')}</text>
          <line x1={98} y1={fy - 22} x2={98} y2={fy + 4} stroke="#38bdf8" strokeWidth={2} />
          <path d={`M94,${fy - 2} L98,${fy + 5} L102,${fy - 2}`} fill="none" stroke="#38bdf8" strokeWidth={2} strokeLinecap="round" />

          {/* 右盤與向下施力箭頭 */}
          <rect x={236} y={fy - 62} width={92} height={34} rx={5} fill="#1e3a34" stroke="#fcd34d" strokeWidth={2} />
          <text x={282} y={fy - 41} fill="#fcd34d" fontSize={12} fontWeight={700} textAnchor="middle">{op.rightLabel.replace(/\$/g, '')}</text>
          <line x1={282} y1={fy - 22} x2={282} y2={fy + 4} stroke="#fcd34d" strokeWidth={2} />
          <path d={`M278,${fy - 2} L282,${fy + 5} L286,${fy - 2}`} fill="none" stroke="#fcd34d" strokeWidth={2} strokeLinecap="round" />

          {/* 力臂標尺 */}
          {op.leftArm && (
            <g>
              <line x1={98} y1={fy - 10} x2={cx - 4} y2={fy - 10} stroke="#94a3b8" strokeWidth={1.3} strokeDasharray="3 3" />
              <text x={142} y={fy + 4} fill="#cbd5e1" fontSize={10.5} fontWeight={700} textAnchor="middle">{op.leftArm}</text>
            </g>
          )}
          {op.rightArm && (
            <g>
              <line x1={cx + 4} y1={fy - 10} x2={282} y2={fy - 10} stroke="#94a3b8" strokeWidth={1.3} strokeDasharray="3 3" />
              <text x={238} y={fy + 4} fill="#cbd5e1" fontSize={10.5} fontWeight={700} textAnchor="middle">{op.rightArm}</text>
            </g>
          )}
        </g>
        <text x={cx} y={176} fill="#34d399" fontSize={11} fontWeight={700} textAnchor="middle">
          {op.tilt === 'level' ? '左力矩 = 右力矩（水平平衡）' : '力矩較大側下傾'}
        </text>
      </svg>
    </div>
  )
}

/** 7. 動態能量消長與守恆柱狀圖（往復轉換＋總能天花板鎖定） */
export function AnimatedEnergy({ op }: { op: Extract<BoardOp, { op: 'energy' }>; ms: number }) {
  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-3">
      {/* 高度與速度同步示意軌道 */}
      <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2 text-[11px] font-bold text-slate-300">
        <span>高處（位能最大）</span>
        <div className="relative mx-2 h-5 flex-1 overflow-hidden bg-white/[0.04]">
          <div className="board-energy-orb absolute top-1 h-3 w-3 rounded-full bg-amber-300 shadow-[0_0_8px_#fcd34d]" />
        </div>
        <span>低處（動能最大）</span>
      </div>

      <div className="relative space-y-2.5">
        {op.items.map((it, i) => {
          const c = BOARD_COLORS[it.color ?? (i === 0 ? 'sky' : i === 1 ? 'yellow' : 'emerald')]
          return (
            <div key={i} className="space-y-1">
              <div className="flex items-center justify-between text-xs font-bold" style={{ color: c }}>
                <span>{it.label}</span>
                <span className="font-mono-num">{it.from}% ↔ {it.to}%</span>
              </div>
              <div className="relative h-3.5 w-full overflow-hidden bg-white/10">
                <div
                  className="board-energy-osc h-full"
                  style={{
                    backgroundColor: c,
                    ['--from' as string]: `${it.from}%`,
                    ['--to' as string]: `${it.to}%`,
                  } as React.CSSProperties}
                />
                <div className="pointer-events-none absolute inset-y-0 right-0 border-r-2 border-dashed border-emerald-400/70" />
              </div>
            </div>
          )
        })}
        {op.totalLabel && (
          <div className="border-t border-white/10 pt-1.5 text-center text-xs font-bold text-emerald-300">
            {op.totalLabel}（此消彼長、總和鎖定 100%）
          </div>
        )}
      </div>
    </div>
  )
}

/** 8. 相變化加熱曲線（追蹤光點攀升＋潛熱平台微觀提示） */
export function AnimatedThermo({ op, ms }: { op: Extract<BoardOp, { op: 'thermo' }>; ms: number }) {
  const W = 380, H = 200
  const total = Math.max(1800, ms)
  const curveD = 'M48,162 L96,122 L176,122 L236,68 L314,68 L350,34'
  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
        <line x1={48} y1={168} x2={358} y2={168} stroke="#94a3b8" strokeWidth={1.6} />
        <line x1={48} y1={168} x2={48} y2={24} stroke="#94a3b8" strokeWidth={1.6} />
        <text x={358} y={184} fill="#94a3b8" fontSize={10.5} textAnchor="end">加熱時間（持續吸熱）</text>
        <text x={54} y={24} fill="#94a3b8" fontSize={10.5}>溫度 T</text>
        {op.substance && <text x={200} y={24} fill="#38bdf8" fontSize={11.5} fontWeight={700} textAnchor="middle">{op.substance}的三態變化</text>}

        <path d={curveD} pathLength={1} fill="none" stroke="#38bdf8" strokeWidth={2.8} className="board-stroke" style={fadeStyle(120, total * 0.55)} />

        {/* 潛熱平台高亮 */}
        <g className="board-fade" style={fadeStyle(total * 0.3, 300)}>
          <line x1={96} y1={122} x2={176} y2={122} stroke="#fcd34d" strokeWidth={4.2} />
          <text x={136} y={109} fill="#fcd34d" fontSize={10.5} fontWeight={700} textAnchor="middle">{op.meltLabel ?? '熔化（固+液）'}</text>
          <text x={136} y={136} fill="#94a3b8" fontSize={9.5} textAnchor="middle">吸熱不升溫</text>
        </g>
        <g className="board-fade" style={fadeStyle(total * 0.5, 300)}>
          <line x1={236} y1={68} x2={314} y2={68} stroke="#fb7185" strokeWidth={4.2} />
          <text x={275} y={55} fill="#fb7185" fontSize={10.5} fontWeight={700} textAnchor="middle">{op.boilLabel ?? '沸騰（液+氣）'}</text>
          <text x={275} y={82} fill="#94a3b8" fontSize={9.5} textAnchor="middle">吸熱不升溫</text>
        </g>

        {/* 沿加熱曲線攀升的追蹤光點 */}
        <circle cx={0} cy={0} r={5} fill="#fcd34d" stroke="#142a26" strokeWidth={1.5} className="board-thermo-dot" />
      </svg>
    </div>
  )
}

