'use client'

// 黑板專用國文／英文動態解釋模組：
// 1. AnimatedGrammar（英文 S+V+O 句構拆解、修飾箭頭、被動／疑問／文言倒裝移位還原）
// 2. AnimatedTimeline（英文時態時間軸 Past→Now→Future / 國文朝代與起承轉合脈絡）
// 3. AnimatedCompare（國文古今異義與修辭對照 / 英文易混淆字詞與字根拼合）
import MathText from '@/components/Tex'
import { BOARD_COLORS } from '@/components/teacher/AnimatedVisual'
import type { BoardOp } from '@/lib/board'

const r2 = (n: number) => Math.round(n * 100) / 100
const fadeStyle = (delay: number, dur = 280): React.CSSProperties =>
  ({ ['--dur' as string]: `${Math.round(dur)}ms`, ['--delay' as string]: `${Math.max(0, Math.round(delay))}ms` }) as React.CSSProperties

/** 1. 動態語法句構與詞序移位（英文句型＋修飾箭頭 / 國文文言倒裝） */
export function AnimatedGrammar({ op, ms }: { op: Extract<BoardOp, { op: 'grammar' }>; ms: number }) {
  const total = Math.max(1600, ms)
  const n = op.tokens.length
  const stepMs = Math.min(240, (total * 0.45) / Math.max(1, n))
  const W = 380, H = 165
  const pad = 20
  const slotW = (W - pad * 2) / Math.max(1, n)

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
        {op.tokens.map((t, i) => {
          const cx = r2(pad + slotW * (i + 0.5))
          const cy = 74
          const bw = r2(Math.min(slotW - 6, Math.max(48, t.text.length * 13 + 16)))
          const c = BOARD_COLORS[t.color ?? 'white']
          const hasMove = t.moveTo != null && t.moveTo !== i
          return (
            <g key={i} className="board-fade" style={fadeStyle(i * stepMs, 260)}>
              <rect
                x={r2(cx - bw / 2)}
                y={cy - 18}
                width={bw}
                height={34}
                rx={5}
                fill={`${c}18`}
                stroke={c}
                strokeWidth={hasMove ? 2.2 : 1.6}
                strokeDasharray={hasMove ? '5 3' : undefined}
              />
              <text x={cx} y={cy + 3} fill={c} fontSize={13} fontWeight={700} textAnchor="middle">
                {t.text}
              </text>
              {t.role && (
                <text x={cx} y={cy + 32} fill={c} fillOpacity={0.9} fontSize={10.5} fontWeight={700} textAnchor="middle">
                  {t.role}
                </text>
              )}
              {/* 移位／倒裝弧線 */}
              {hasMove && (() => {
                const tx = r2(pad + slotW * (t.moveTo! + 0.5))
                const mx = r2((cx + tx) / 2)
                const arcY = 18
                const dir = tx > cx ? 1 : -1
                return (
                  <g>
                    <path
                      d={`M${cx},${cy - 20} Q${mx},${arcY} ${tx},${cy - 20}`}
                      pathLength={1}
                      fill="none"
                      stroke={c}
                      strokeWidth={2}
                      className="board-stroke"
                      style={fadeStyle(total * 0.42, 560)}
                    />
                    <path
                      d={`M${tx - dir * 5},${cy - 26} L${tx},${cy - 20} L${tx + dir * 5},${cy - 25}`}
                      fill="none"
                      stroke={c}
                      strokeWidth={2}
                      strokeLinecap="round"
                      className="board-fade"
                      style={fadeStyle(total * 0.65, 220)}
                    />
                  </g>
                )
              })()}
              {/* 修飾關係弧線（例如關係子句指向先行詞） */}
              {t.modTarget != null && t.modTarget !== i && (() => {
                const tx = r2(pad + slotW * (t.modTarget + 0.5))
                const mx = r2((cx + tx) / 2)
                return (
                  <g>
                    <path
                      d={`M${cx},${cy - 20} Q${mx},20 ${tx},${cy - 20}`}
                      pathLength={1}
                      fill="none"
                      stroke="#34d399"
                      strokeWidth={1.8}
                      strokeDasharray="4 4"
                      className="board-stroke"
                      style={fadeStyle(total * 0.48, 520)}
                    />
                    <circle cx={tx} cy={cy - 20} r={3.5} fill="#34d399" className="board-pop" style={fadeStyle(total * 0.66, 220)} />
                  </g>
                )
              })()}
            </g>
          )
        })}

        {op.note && (
          <text x={W / 2} y={20} fill="#fcd34d" fontSize={11} fontWeight={700} textAnchor="middle" className="board-fade" style={fadeStyle(total * 0.38, 240)}>
            {op.note}
          </text>
        )}

        {op.result && (
          <g className="board-fade" style={fadeStyle(total * 0.7, 320)}>
            <rect x={28} y={124} width={W - 56} height={30} rx={5} fill="#34d3991a" stroke="#34d399" strokeWidth={1.6} />
            <text x={W / 2} y={143} fill="#34d399" fontSize={13} fontWeight={700} textAnchor="middle">
              ⇒ {op.result}
            </text>
          </g>
        )}
      </svg>
    </div>
  )
}

/** 2. 動態時間軸（英文時態區間 / 國文朝代與起承轉合脈絡） */
export function AnimatedTimeline({ op, ms }: { op: Extract<BoardOp, { op: 'timeline' }>; ms: number }) {
  const W = 380, H = 170, L = 26, R = W - 26, Y = 96
  const X = (p: number) => r2(L + ((p - 5) / 90) * (R - L))
  const total = Math.max(1600, ms)

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-2.5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full max-w-[440px] select-none overflow-visible">
        {/* 主時間軸 */}
        <path d={`M${L},${Y} L${R},${Y}`} pathLength={1} fill="none" stroke="#94a3b8" strokeWidth={2.2} className="board-stroke" style={fadeStyle(0, 420)} />
        <path d={`M${R - 7},${Y - 4} L${R + 2},${Y} L${R - 7},${Y + 4}`} fill="none" stroke="#94a3b8" strokeWidth={2} strokeLinecap="round" className="board-fade" style={fadeStyle(320, 200)} />

        {/* 持續區間色帶（例如 have + p.p. 從過去延伸至今） */}
        {op.span && (() => {
          const x1 = X(op.span.from), x2 = X(op.span.to)
          const c = BOARD_COLORS[op.span.color ?? 'emerald']
          return (
            <g className="board-wipe" style={fadeStyle(total * 0.25, 580)}>
              <rect x={x1} y={Y - 7} width={Math.max(8, x2 - x1)} height={14} rx={7} fill={c} fillOpacity={0.28} stroke={c} strokeWidth={1.8} />
              {op.span.label && (
                <text x={r2((x1 + x2) / 2)} y={Y - 18} fill={c} fontSize={11.5} fontWeight={700} textAnchor="middle">
                  {op.span.label}
                </text>
              )}
            </g>
          )
        })()}

        {/* NOW 基準線 */}
        {op.nowPos != null && (() => {
          const nx = X(op.nowPos)
          return (
            <g className="board-fade" style={fadeStyle(total * 0.15, 260)}>
              <line x1={nx} y1={34} x2={nx} y2={Y + 26} stroke="#fcd34d" strokeWidth={1.6} strokeDasharray="4 4" />
              <text x={nx} y={26} fill="#fcd34d" fontSize={10.5} fontWeight={700} textAnchor="middle">NOW</text>
            </g>
          )
        })()}

        {/* 時間節點 */}
        {op.events.map((ev, i) => {
          const ex = X(ev.pos)
          const c = BOARD_COLORS[ev.color ?? 'sky']
          return (
            <g key={i} className="board-fade" style={fadeStyle(total * 0.22 + i * 160, 260)}>
              <circle cx={ex} cy={Y} r={5.5} fill={c} stroke="#142a26" strokeWidth={1.8} />
              <text x={ex} y={Y + 22} fill={c} fontSize={11.5} fontWeight={700} textAnchor="middle">{ev.label}</text>
              {ev.sub && (
                <text x={ex} y={Y + 37} fill="#cbd5e1" fontSize={10} textAnchor="middle">{ev.sub}</text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

/** 3. 動態對照／古今異義／修辭／字根辨析 */
export function AnimatedCompare({ op, ms }: { op: Extract<BoardOp, { op: 'compare' }>; ms: number }) {
  const total = Math.max(1500, ms)
  const stepMs = Math.min(260, (total * 0.65) / Math.max(1, op.pairs.length))

  return (
    <div className="w-full border border-sky-400/20 bg-[#0d1f1c]/70 p-3">
      <div className="mb-2 grid grid-cols-[1fr_24px_1fr] items-center gap-1 border-b border-white/15 pb-1.5 text-center font-hud text-xs font-bold tracking-wider text-sky-200">
        <span><MathText>{op.leftTitle}</MathText></span>
        <span className="text-slate-400">↔</span>
        <span><MathText>{op.rightTitle}</MathText></span>
      </div>
      <div className="space-y-2">
        {op.pairs.map((p, i) => {
          const c = BOARD_COLORS[p.color ?? (i % 2 === 0 ? 'sky' : 'yellow')]
          return (
            <div key={i} className="board-fade space-y-0.5" style={fadeStyle(i * stepMs, 280)}>
              <div className="grid grid-cols-[1fr_24px_1fr] items-center gap-1">
                <div className="border px-2 py-1 text-center text-xs font-bold" style={{ borderColor: `${c}66`, backgroundColor: `${c}16`, color: c }}>
                  <MathText>{p.left}</MathText>
                </div>
                <span className="text-center text-xs font-bold text-slate-300">→</span>
                <div className="border border-white/20 bg-white/[0.04] px-2 py-1 text-center text-xs font-bold text-slate-100">
                  <MathText>{p.right}</MathText>
                </div>
              </div>
              {p.note && (
                <div className="text-center text-[11px] text-emerald-300/90">
                  ↳ <MathText>{p.note}</MathText>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
