'use client'

// 立體圖形：用手指或滑鼠拖著自由轉、切換三視圖、拉桿攤成展開圖。幾何計算在 lib/solid.ts。
import { useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { BoardLit, Slider, useSweep } from '@/components/teacher/AnimatedDynamics'
import { BOARD_COLORS } from '@/components/teacher/AnimatedVisual'
import type { BoardOp } from '@/lib/board'
import { buildSolid, canUnfold, dist3, frame, namedPoints, netView, niceLen, project, splitLine, VIEWS, viewSolid, type Cam, type V3, type ViewName } from '@/lib/solid'

const W = 360, H = 300, R = 118
const r1 = (n: number) => Math.round(n * 10) / 10
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const ease = (t: number) => 1 - (1 - t) ** 3
const TITLE = { cuboid: '長方體', prism: '角柱', pyramid: '角錐', cylinder: '圓柱', cone: '圓錐', cubes: '積木' }
const VIEW_LABEL: [ViewName, string][] = [['iso', '立體'], ['front', '前視圖'], ['right', '右視圖'], ['top', '上視圖']]
const plain = (s: string) => s.replace(/\$/g, '').replace(/\\sqrt\s*\{([^}]*)\}/g, '√$1').replace(/\\pi/g, 'π').replace(/\\circ|\^\\circ/g, '°').replace(/[\\{}]/g, '')

function titleOf(op: Extract<BoardOp, { op: 'solid' }>): string {
  const n = op.base?.length ?? 0, cn = '零一二三四五六七八九十'[n] ?? n
  if (op.kind === 'cuboid') { const [a, , c] = op.base!; return Math.abs(c[0] - a[0] - (c[1] - a[1])) < 1e-9 && Math.abs(c[0] - a[0] - op.h!) < 1e-9 ? '正方體' : '長方體' }
  return op.kind === 'prism' || op.kind === 'pyramid' ? `${cn}${TITLE[op.kind]}` : TITLE[op.kind]
}

export function AnimatedSolid({ op, ms }: { op: Extract<BoardOp, { op: 'solid' }>; ms: number }) {
  const lit = useContext(BoardLit)
  const home = VIEWS[op.view ?? 'iso']
  const [lead] = useSweep(200, Math.min(3200, Math.max(1200, ms * 0.4)))
  const [auto] = useSweep(Math.min(3600, 400 + ms * 0.4), Math.min(5000, Math.max(2200, ms * 0.45)))
  const [pulled, setPulled] = useState<number | null>(null)
  const t = pulled ?? (op.unfold ? auto : 0)
  // cam＝學生轉到的角度；follow＝攤開時鏡頭自動轉正
  const [cam, setCam] = useState<Cam | null>(null)
  const [follow, setFollow] = useState(true)
  const drag = useRef<{ x: number; y: number; from: Cam } | null>(null)
  const raf = useRef(0)
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const from = cam ?? { yaw: home.yaw - 80 * (1 - ease(lead)), pitch: home.pitch }
  const net = netView(op)
  const k = follow ? ease(t) : 0
  const now: Cam = { yaw: mix(from.yaw, net.yaw, k), pitch: mix(from.pitch, net.pitch, k) }

  const turn = (to: Cam) => { cancelAnimationFrame(raf.current); setFollow(false); setCam(to) }
  const snap = (to: Cam) => {
    const a = now, d = ((((to.yaw - a.yaw) % 360) + 540) % 360) - 180, t0 = performance.now()
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return turn(to)
    turn(a)
    const step = (ts: number) => {
      const p = Math.min(1, Math.max(0, (ts - t0) / 500)), e = ease(p)
      setCam({ yaw: a.yaw + d * e, pitch: mix(a.pitch, to.pitch, e) })
      if (p < 1) raf.current = requestAnimationFrame(step)
    }
    raf.current = requestAnimationFrame(step)
  }
  const nudge = (yaw: number, pitch: number) => turn({ yaw: now.yaw + yaw, pitch: Math.max(-90, Math.min(90, now.pitch + pitch)) })

  const mesh = useMemo(() => buildSolid(op, t), [op, t])
  const box = useMemo(() => frame(mesh), [mesh])
  const scene = viewSolid(mesh, now, box.r)
  const c = project(box.c, now), sc = R / box.r
  const xy = (p: V3): [number, number] => [r1(W / 2 + (p[0] - c[0]) * sc), r1(H / 2 - (p[1] - c[1]) * sc)]
  const poly = (ps: V3[]) => 'M' + ps.map(p => xy(p).join()).join('L') + 'Z'
  const line = (ps: V3[]) => 'M' + ps.map(p => xy(p).join()).join('L')
  const cubes = op.kind === 'cubes', folded = t < 0.02
  const names = useMemo(() => namedPoints(op), [op])
  const at = (n: string) => project(names[n], now)
  const on = (id?: string) => Boolean(id && lit.includes(id))
  const col = (v: keyof typeof BOARD_COLORS | undefined) => BOARD_COLORS[v ?? 'yellow']

  const mid = [0, 1].map(i => {
    const ps = [[W / 2, H / 2], ...(op.segs ?? []).flatMap(g => [xy(at(g.from)), xy(at(g.to))])]
    return ps.reduce((v, p) => v + p[i], 0) / ps.length
  })

  // 只寫有用到的點：題目有給頂點名稱就全寫
  const used = new Set([...(op.segs ?? []).flatMap(s => [s.from, s.to]), ...(op.faces ?? []).flatMap(f => f.of), ...(op.points ?? []).map(p => p.id), ...(op.labels ?? [])])
  const faces = [...scene.faces].sort((a, b) => a.depth - b.depth)
  const order = cubes ? cubeOrder(faces) : faces

  const facePath = (f: (typeof faces)[number], i: number) => <path key={i} d={poly(f.pts) + (f.hole ? poly(f.hole) : '')} fillRule="evenodd" fill="#38bdf8" fillOpacity={f.src.curved ? 0.07 : 0.1} />
  const front = cubes ? xy(project([0, -op.rows!.length / 2 - 0.45, 0], now)) : [0, 0]

  // 文字跟著它標的東西分前後，被擋住的退到後面、變淡，不浮在最上層
  const labels: { back: boolean; el: ReactNode }[] = []
  const dots: { key: string; x: number; y: number; r: number; color: string; back: boolean }[] = []
  const point = (key: string, name: string, p: V3, color: string, attr: object) => {
    const [x, y] = xy(p), dx = x - W / 2, dy = y - H / 2, l = Math.hypot(dx, dy), back = scene.hiddenAt(p)
    const ux = l > 6 ? dx / l : 0, uy = l > 6 ? dy / l : 1
    dots.push({ key, x, y, r: color === '#fcd34d' ? 2.8 : 3.6, color, back })
    labels.push({ back, el: <Label key={key} x={x + ux * 14} y={y + uy * 14 + 5} dim={back ? 0.5 : 1} {...attr}>{name}</Label> })
  }
  if (!cubes) {
    if (folded) for (const [i, s] of (op.segs ?? []).entries()) {
      const a = at(s.from), b = at(s.to), [x1, y1] = xy(a), [x2, y2] = xy(b), l = Math.hypot(x2 - x1, y2 - y1) || 1
      if (!s.label || l <= 14) continue
      // 數字放在線的外側，離其他線遠的那邊
      const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, nx = -(y2 - y1) / l, ny = (x2 - x1) / l, side = nx * (mx - mid[0]) + ny * (my - mid[1]) < 0 ? -1 : 1
      // 字越寬、線越直，離線越遠，才不會被線壓到
      const off = 14 + Math.abs(nx) * Math.max(0, plain(s.label).length * 4 - 5)
      const back = !on(s.id) && scene.hiddenAt([0, 1, 2].map(j => (a[j] + b[j]) / 2) as V3)
      labels.push({ back, el: (
        <Label key={`s${i}`} x={mx + nx * side * off} y={my + ny * side * off + 4} color={col(s.color)} dim={back ? 0.75 : 1}>
          {plain(s.label).split(/(?<![A-Za-z])([A-Z]{2})(?![A-Za-z])/).map((w, j) => (j % 2 ? <tspan key={j} textDecoration="overline">{w}</tspan> : w))}
        </Label>
      ) })
    }
    if (folded) for (const n of Object.keys(names)) if (used.has(n) && !op.ends?.includes(n)) point(n, n, at(n), '#fcd34d', { 'data-vertex': n })
    if (mesh.path) op.ends?.forEach((name, i) => {
      const ps = mesh.path!, p = project(ps[i ? ps.length - 1 : 0], now), [x, y] = xy(p), [x0, y0] = xy(project(ps[0], now))
      if (name && !(i && Math.hypot(x - x0, y - y0) < 16)) point(`end${i}`, name, p, '#fb7185', { 'data-end': name })
    })
    faces.forEach((f, i) => {
      if (!f.src.name || !(t > 0.5 ? Math.abs(f.n[2]) > 0.2 : f.n[2] > 0.15)) return
      const c = [0, 1, 2].map(j => f.pts.reduce((a, p) => a + p[j], 0) / f.pts.length) as V3, [x, y] = xy(c), back = scene.hiddenAt(c)
      labels.push({ back, el: <Label key={`f${i}`} x={x} y={y + 5} size={15} dim={back ? 0.5 : 1}>{f.src.name}</Label> })
    })
  }

  return (
    <div onClick={e => e.stopPropagation()}>
      <div className="mb-1 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm font-bold text-[#7dd3fc]">{titleOf(op)}</span>
        {VIEW_LABEL.map(([v, name]) => (
          <button key={v} type="button" onClick={() => snap(VIEWS[v])} className="border border-white/25 px-2 py-0.5 text-xs font-bold text-slate-200 hover:border-white/60">{name}</button>
        ))}
      </div>
      <svg
        viewBox={`0 0 ${W} ${H}`} tabIndex={0} role="img" aria-label={`${titleOf(op)}，可以拖著轉，也可以用方向鍵`} data-yaw={Math.round(now.yaw)} data-pitch={Math.round(now.pitch)}
        className="board-fade mx-auto h-auto w-full max-w-[460px] cursor-grab touch-none select-none outline-none focus-visible:ring-1 focus-visible:ring-sky-400 active:cursor-grabbing"
        onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { x: e.clientX, y: e.clientY, from: now } }}
        onPointerMove={e => { const d = drag.current; if (d) turn({ yaw: d.from.yaw + (e.clientX - d.x) * 0.6, pitch: Math.max(-90, Math.min(90, d.from.pitch + (e.clientY - d.y) * 0.6)) }) }}
        onPointerUp={() => { drag.current = null }} onPointerCancel={() => { drag.current = null }}
        onKeyDown={e => { const m = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key]; if (m) { e.preventDefault(); nudge(m[0], m[1]) } }}
      >
        {cubes ? <>
          {/* 「前」寫在地上，轉到後面會被積木擋住 */}
          {now.pitch > 5 && <Label x={front[0]} y={front[1] + 5} size={13}>前</Label>}
          {order.map((f, i) => <path key={i} d={poly(f.pts)} fill={shade(f.src.pts)} stroke="#0e201d" strokeWidth={1.6} strokeLinejoin="round" />)}
        </> : <>
          {/* 由遠到近：背面 → 被擋住的字和線 → 正面 → 看得見的字 → 看得見的線 */}
          {order.filter(f => f.n[2] <= 0).map(facePath)}
          {labels.filter(l => l.back).map(l => l.el)}
          {scene.lines.filter(l => l.hidden).map((l, i) => <path key={i} d={line(l.pts)} fill="none" stroke="#f1f5f9" strokeOpacity={0.5} strokeWidth={1.2} strokeDasharray="4 4" strokeLinecap="round" />)}
          {order.filter(f => f.n[2] > 0).map(facePath)}
          {folded && op.faces?.map((f, i) => <path key={i} d={poly(f.of.map(at))} fill={col(f.color)} fillOpacity={on(f.id) ? 0.5 : 0.24} />)}
          {labels.filter(l => !l.back).map(l => l.el)}
          {scene.lines.filter(l => !l.hidden).map((l, i) => <path key={i} d={line(l.pts)} fill="none" stroke="#f1f5f9" strokeWidth={2} strokeLinecap="round" />)}
        </>}
        {mesh.path && mesh.path.slice(1).map((p, i) => {
          const a = project(mesh.path![i], now), b = project(p, now)
          return splitLine(a, b, mesh.path!.length > 8 ? 1 : 12, scene.hiddenAt).map((l, j) => <path key={`${i}-${j}`} d={line(l.pts)} fill="none" stroke="#fb7185" strokeOpacity={l.hidden ? 0.45 : 1} strokeWidth={3} strokeDasharray={l.hidden ? '3 4' : undefined} strokeLinecap="round" />)
        })}
        {folded && op.segs?.map((s, i) => (
          <g key={i} data-seg={s.from + s.to}>
            {splitLine(at(s.from), at(s.to), 16, scene.hiddenAt).map((p, j) => <path key={j} d={line(p.pts)} fill="none" stroke={col(s.color)} strokeWidth={on(s.id) ? 5 : 2.8} strokeOpacity={p.hidden ? 0.85 : 1} strokeDasharray={p.hidden ? '6 4' : undefined} strokeLinecap="round" />)}
          </g>
        ))}
        {dots.map(d => <circle key={d.key} cx={d.x} cy={d.y} r={d.r} fill={d.color} fillOpacity={d.back ? 0.45 : 1} />)}
        {mesh.pathLen != null && t > 0.9 && <text x={W / 2} y={H - 6} textAnchor="middle" fill="#fb7185" fontSize={14} fontWeight={700}>最短 {niceLen(mesh.pathLen)}</text>}
      </svg>
      <p className="text-center text-xs text-slate-400">拖著圖形可以轉</p>
      {canUnfold(op) && <Slider t={t} onDrag={v => { setPulled(v); setFollow(true) }} label="展開" value={`${Math.round(t * 100)}%`} />}
    </div>
  )
}

function Label({ x, y, color = '#fcd34d', size = 14, dim = 1, children, ...attr }: { x: number; y: number; color?: string; size?: number; dim?: number; children: ReactNode }) {
  return <text x={r1(x)} y={r1(y)} textAnchor="middle" fill={color} fillOpacity={dim} fontSize={size} fontWeight={700} {...attr}>{children}</text>
}

/** 積木由遠到近畫：先比整塊積木的前後，背對的面不畫 */
function cubeOrder(faces: ReturnType<typeof viewSolid>['faces']) {
  const d = new Map<number, { s: number; n: number }>()
  for (const f of faces) { const k = f.src.cube!, v = d.get(k) ?? { s: 0, n: 0 }; v.s += f.depth - f.n[2] * faceHalf(f.src.pts); v.n++; d.set(k, v) }
  const z = (k: number) => { const v = d.get(k)!; return v.s / v.n }
  return faces.filter(f => f.n[2] > 1e-6).sort((a, b) => z(a.src.cube!) - z(b.src.cube!))
}
const faceHalf = (p: V3[]) => dist3(p[0], p[1]) / 2
/** 頂面最亮、正面次之、側面最暗，轉動時顏色不變才分得出哪一面 */
function shade(p: V3[]): string {
  const flat = (i: number) => p.every(q => Math.abs(q[i] - p[0][i]) < 1e-9)
  return flat(2) ? '#a7f3d0' : flat(1) ? '#38bdf8' : '#2563eb'
}
