// 立體圖形（純函式）：建立頂點與面、展開圖、投影、看不見的線。畫面在 components/teacher/AnimatedSolid.tsx。
// 坐標：x 向右、y 向後、z 向上；正投影，尺寸照題目，所以圖上的長度與比例都是真的。

export type V3 = [number, number, number]
type P2 = [number, number]
export type SolidKind = 'cuboid' | 'prism' | 'pyramid' | 'cylinder' | 'cone' | 'cubes'
export type SolidSeg = { id?: string; from: string; to: string; label?: string; color?: 'white' | 'yellow' | 'sky' | 'emerald' | 'red' }
export type SolidFace = { id?: string; of: string[]; color?: SolidSeg['color'] }
export type Solid = {
  kind: SolidKind
  /** 底面頂點（逆時針、從左前方開始）；圓柱、圓錐不用 */
  base?: P2[]
  r?: number
  h?: number
  /** 積木：每格疊幾個，由後排到前排、每排由左到右 */
  rows?: number[][]
  /** 上下貫穿的洞（置中） */
  hole?: { r: number } | { side: number }
  labels?: string[]
  points?: { id: string; on: [string, string]; at: number }[]
  segs?: SolidSeg[]
  faces?: SolidFace[]
  /** 面上的字：側面從正面開始逆時針，再來頂面、底面（角錐只有底面） */
  names?: string[]
  /** 表面最短路徑：around＝繞側面一圈、corner＝長方體左前下到右後上 */
  path?: 'around' | 'corner'
  /** 路徑起點、終點的名字（題目的 A、B 或 P、P'） */
  ends?: string[]
  unfold?: boolean
  view?: ViewName
}
export type ViewName = 'iso' | 'front' | 'right' | 'top'
export type Cam = { yaw: number; pitch: number }
export const VIEWS: Record<ViewName, Cam> = { iso: { yaw: -30, pitch: 22 }, front: { yaw: 0, pitch: 0 }, right: { yaw: -90, pitch: 0 }, top: { yaw: 0, pitch: 90 } }

const N = 48
const TAU = Math.PI * 2
const rad = (d: number) => (d * Math.PI) / 180
const mix = (a: number, b: number, t: number) => a + (b - a) * t
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const lerp3 = (a: V3, b: V3, t: number): V3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
export const dist3 = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
const centroid = (p: P2[]): P2 => {
  let a = 0, x = 0, y = 0
  p.forEach((u, i) => { const v = p[(i + 1) % p.length], c = u[0] * v[1] - v[0] * u[1]; a += c; x += (u[0] + v[0]) * c; y += (u[1] + v[1]) * c })
  return [x / (3 * a), y / (3 * a)]
}
const area = (p: P2[]) => p.reduce((s, u, i) => { const v = p[(i + 1) % p.length]; return s + u[0] * v[1] - v[0] * u[1] }, 0) / 2
/** 正多邊形，第一條邊在正前方 */
const regular = (n: number, side: number): P2[] => {
  const R = side / 2 / Math.sin(Math.PI / n)
  return Array.from({ length: n }, (_, i) => { const a = -Math.PI / 2 - Math.PI / n + (TAU * i) / n; return [R * Math.cos(a), R * Math.sin(a)] })
}

// ── 清理 AI 給的資料 ──
type O = Record<string, unknown>
const num = (v: unknown, max = 1000) => (typeof v === 'number' && Number.isFinite(v) && v > 0 && v <= max ? v : undefined)
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const COLOR = ['white', 'yellow', 'sky', 'emerald', 'red'] as const
const ID = /^[A-Za-z][\w-]{0,23}$/

export function cleanSolid(o: O): Solid | null {
  const kind = o.kind as SolidKind
  const s: Solid = { kind }
  if (kind === 'cubes') {
    const rows = list(o.rows).slice(0, 6).map(r => list(r).slice(0, 6).map(v => (typeof v === 'number' && v > 0 ? Math.min(6, Math.floor(v)) : 0)))
    const w = Math.max(0, ...rows.map(r => r.length))
    if (!rows.flat().some(Boolean)) return null
    s.rows = rows.map(r => [...r, ...Array(w - r.length).fill(0)])
  } else if (kind === 'cylinder' || kind === 'cone') {
    const r = num(o.r), l = num(o.slant)
    const h = num(o.h) ?? (kind === 'cone' && r && l && l > r ? Math.sqrt(l * l - r * r) : undefined)
    if (!r || !h) return null
    s.r = r; s.h = h
    // 錐高常是根號，AI 會給四捨五入的小數（8√2 → 11.31）：母線幾乎是整數就還原
    const L = Math.hypot(r, h), whole = Math.round(L)
    if (kind === 'cone' && Math.abs(L - whole) < 0.006 && whole > r) s.h = Math.sqrt(whole * whole - r * r)
  } else if (kind === 'cuboid') {
    const [w, d, h] = list(o.size).map(v => num(v))
    if (!w || !d || !h) return null
    s.base = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]]; s.h = h
  } else if (kind === 'prism' || kind === 'pyramid') {
    const n = num(o.n, 12), side = num(o.side)
    let base = list(o.base).slice(0, 12).filter((p): p is P2 => Array.isArray(p) && p.length === 2 && p.every(v => typeof v === 'number' && Math.abs(v) <= 1000))
    const poly = base.length >= 3
    if (!poly) { if (!n || n < 3 || !side) return null; base = regular(Math.round(n), side) }
    if (Math.abs(area(base)) < 1e-6) return null
    if (area(base) < 0) base = [base[0], ...base.slice(1).reverse()]
    const c = centroid(base)
    base = base.map(p => [p[0] - c[0], p[1] - c[1]])
    let h = num(o.h)
    if (!h && kind === 'pyramid' && !poly) {
      // 正角錐可以給斜高或側稜長，錐高用畢氏定理算
      const slant = num(o.slant), edge = num(o.edge), R = Math.hypot(...base[0]), apo = R * Math.cos(Math.PI / base.length)
      const sq = slant ? slant * slant - apo * apo : edge ? edge * edge - R * R : 0
      if (sq > 1e-9) h = Math.sqrt(sq)
    }
    if (!h) return null
    s.base = base; s.h = h
  } else return null

  if (kind === 'cuboid' || kind === 'prism' || kind === 'cylinder') {
    const hole = (o.hole ?? {}) as O, hr = num(hole.r), hs = num(hole.side)
    const room = s.base ? Math.min(...s.base.map((p, i) => { const q = s.base![(i + 1) % s.base!.length]; return (p[0] * q[1] - q[0] * p[1]) / Math.hypot(q[0] - p[0], q[1] - p[1]) })) : s.r!
    if (hr && hr < room) s.hole = { r: hr }
    else if (hs && (s.base ? hs / 2 : hs / Math.SQRT2) < room) s.hole = { side: hs }
  }
  const labels = list(o.labels).map(v => text(v, 4))
  if (labels.some(Boolean)) s.labels = labels.slice(0, 24)
  const names = list(o.names).map(v => text(v, 4))
  if (names.some(Boolean)) s.names = names.slice(0, 14)
  if (kind !== 'cubes') {
    const known = new Set(Object.keys(namedPoints(s)))
    const pts = list(o.points).slice(0, 4).flatMap(v => {
      const p = (v ?? {}) as O, on = list(p.on).map(x => text(x, 4)), id = text(p.id, 4)
      if (!id || known.has(id) || on.length !== 2 || !on.every(x => known.has(x))) return []
      const at = typeof p.at === 'number' && p.at >= 0 && p.at <= 1 ? p.at : 0.5
      return [{ id, on: on as [string, string], at }]
    })
    if (pts.length) { s.points = pts; pts.forEach(p => known.add(p.id)) }
    const color = (v: unknown) => COLOR.find(c => c === v)
    const segs = list(o.segs).slice(0, 10).flatMap((v): SolidSeg[] => {
      const g = (v ?? {}) as O, from = text(g.from, 4), to = text(g.to, 4), id = text(g.id, 24), label = text(g.label, 16), c = color(g.color)
      if (!known.has(from) || !known.has(to) || from === to) return []
      return [{ ...(ID.test(id) ? { id } : {}), from, to, ...(label ? { label } : {}), ...(c ? { color: c } : {}) }]
    })
    if (segs.length) s.segs = segs
    const faces = list(o.faces).slice(0, 4).flatMap((v): SolidFace[] => {
      const f = (v ?? {}) as O, of = list(f.of).map(x => text(x, 4)), id = text(f.id, 24), c = color(f.color)
      return of.length >= 3 && of.length <= 12 && of.every(x => known.has(x)) ? [{ ...(ID.test(id) ? { id } : {}), of, ...(c ? { color: c } : {}) }] : []
    })
    if (faces.length) s.faces = faces
  }
  if (canUnfold(s)) {
    if (o.path === 'corner' && kind === 'cuboid') s.path = 'corner'
    if (o.path === 'around' && (kind !== 'pyramid') && !(kind === 'cone' && s.r! / Math.hypot(s.r!, s.h!) >= 0.5)) s.path = 'around'
    const ends = list(o.ends).slice(0, 2).map(v => text(v, 4))
    if (s.path && ends.some(Boolean)) s.ends = ends
    if (o.unfold === true) s.unfold = true
  }
  if (typeof o.view === 'string' && Object.hasOwn(VIEWS, o.view)) s.view = o.view as ViewName
  return s
}

export const canUnfold = (s: Solid) => s.kind !== 'cubes' && !s.hole
const ringOf = (s: Solid): P2[] => s.base ?? regular(N, 2 * s.r! * Math.sin(Math.PI / N))

/** 有名字的點。角柱：底面一圈再頂面一圈；角錐：底面一圈再頂點，O 是底面中心（labels 多給一個可以改名）；圓柱：O、T 上下圓心，A、B 是右側上下圓周上的點；圓錐：O、V 頂點、A */
export function namedPoints(s: Solid): Record<string, V3> {
  const out: Record<string, V3> = {}
  if (s.kind === 'cubes') return out
  const h = s.h!, put = (def: string, i: number, p: V3) => { out[s.labels?.[i] || def] = p }
  if (s.base) {
    const n = s.base.length, L = 'ABCDEFGHIJKLMNPQRSUVWXYZ'
    s.base.forEach((p, i) => put(L[i], i, [p[0], p[1], 0]))
    if (s.kind === 'pyramid') { put(L[n], n, [0, 0, h]); if (s.labels?.[n + 1]) put('O', n + 1, [0, 0, 0]); out.O ??= [0, 0, 0] }
    else s.base.forEach((p, i) => put(L[n + i] ?? `T${i}`, n + i, [p[0], p[1], h]))
  } else if (s.kind === 'cylinder') {
    put('O', 0, [0, 0, 0]); put('T', 1, [0, 0, h]); put('A', 2, [s.r!, 0, 0]); put('B', 3, [s.r!, 0, h])
  } else { put('O', 0, [0, 0, 0]); put('V', 1, [0, 0, h]); put('A', 2, [s.r!, 0, 0]) }
  for (const p of s.points ?? []) out[p.id] = lerp3(out[p.on[0]], out[p.on[1]], p.at)
  return out
}

// ── 建立面（t：0＝立體、1＝完全攤平） ──
export type Face = { pts: V3[]; hole?: V3[]; curved?: boolean; name?: string; cube?: number }
export type Mesh = { faces: Face[]; path?: V3[]; pathLen?: number }

export function buildSolid(s: Solid, t = 0): Mesh {
  if (s.kind === 'cubes') return { faces: cubeFaces(s.rows!) }
  if (s.kind === 'cone') return cone(s, t)
  if (s.kind === 'pyramid') return pyramid(s, t)
  return prism(s, t)
}

function prism(s: Solid, t: number): Mesh {
  const base = ringOf(s), n = base.length, h = s.h!, curved = !s.base
  const len = base.map((p, i) => Math.hypot(base[(i + 1) % n][0] - p[0], base[(i + 1) % n][1] - p[1]))
  const dir = base.map((p, i) => Math.atan2(base[(i + 1) % n][1] - p[1], base[(i + 1) % n][0] - p[0]))
  const turn = dir.map((a, i) => { const d = a - dir[(i + n - 1) % n]; return Math.atan2(Math.sin(d), Math.cos(d)) })
  // 正面（第 0 面）不動，其他側面往左右攤開；繞一圈的路徑則全部往右攤，起點在左前方的稜
  const fwd = s.path === 'around' ? n - 1 : Math.floor(n / 2)
  const start: P2[] = [], ang: number[] = []
  const go = (p: P2, a: number, l: number): P2 => [p[0] + l * Math.cos(a), p[1] + l * Math.sin(a)]
  start[0] = base[0]; ang[0] = dir[0]
  for (let i = 1; i <= fwd; i++) { start[i] = go(start[i - 1], ang[i - 1], len[i - 1]); ang[i] = ang[i - 1] + turn[i] * (1 - t) }
  for (let i = n - 1; i > fwd; i--) { const nx = (i + 1) % n; ang[i] = ang[nx] - turn[nx] * (1 - t); start[i] = go(start[nx], ang[i], -len[i]) }
  const at = (i: number, u: number, z: number): V3 => { const p = go(start[i], ang[i], u); return [p[0], p[1], z] }
  const faces: Face[] = base.map((_, i) => ({ pts: [at(i, 0, 0), at(i, len[i], 0), at(i, len[i], h), at(i, 0, h)], curved, name: curved ? undefined : s.names?.[i] }))

  // 上下底面接在第 k 面的邊上翻開
  const corner = s.path === 'corner' ? cornerPath(len[0], len[1], h) : null
  const k = corner?.over === 'left' ? 3 : 0
  const cap = (q: P2, up: 1 | -1): V3 => {
    const dx = q[0] - base[k][0], dy = q[1] - base[k][1], c = Math.cos(dir[k]), sn = Math.sin(dir[k])
    const u = dx * c + dy * sn, m = dy * c - dx * sn, b = (t * Math.PI) / 2, e = at(k, u, up > 0 ? h : 0)
    return [e[0] - m * Math.cos(b) * Math.sin(ang[k]), e[1] + m * Math.cos(b) * Math.cos(ang[k]), e[2] + up * m * Math.sin(b)]
  }
  const hole = s.hole && ('r' in s.hole ? regular(N, 2 * s.hole.r * Math.sin(Math.PI / N)) : regular(4, s.hole.side))
  for (const up of [1, -1] as const) faces.push({ pts: base.map(q => cap(q, up)), name: s.names?.[curved ? (up > 0 ? 0 : 1) : n + (up > 0 ? 0 : 1)], ...(hole ? { hole: hole.map(q => cap(q, up)) } : {}) })
  hole?.forEach((p, i) => { const q = hole[(i + 1) % hole.length]; faces.push({ pts: [[q[0], q[1], 0], [p[0], p[1], 0], [p[0], p[1], h], [q[0], q[1], h]], curved: hole.length === N }) })

  if (s.path === 'around') {
    const total = len.reduce((a, b) => a + b, 0)
    let u = 0
    const path: V3[] = [at(0, 0, 0)]
    len.forEach((l, i) => { u += l; path.push(at(i, l, (h * u) / total)) })
    // 圓柱用 48 邊形近似，長度用真正的圓周算
    return { faces, path, pathLen: Math.hypot(curved ? TAU * s.r! : total, h) }
  }
  if (corner) {
    const w = len[0], d = len[1], far = cap(base[2], 1), a = at(0, 0, 0)
    const path = corner.over === 'right' ? [a, at(0, w, (h * w) / (w + d)), at(1, d, h)]
      : corner.over === 'top' ? [a, at(0, (w * h) / (h + d), h), far]
        : [a, at(3, d - (d * h) / (h + w), h), far]
    return { faces, path, pathLen: corner.len }
  }
  return { faces }
}

/** 長方體左前下 → 右後上，三種攤法取最短 */
export function cornerPath(w: number, d: number, h: number): { over: 'right' | 'top' | 'left'; len: number } {
  const all = [{ over: 'right' as const, len: Math.hypot(w + d, h) }, { over: 'top' as const, len: Math.hypot(w, h + d) }, { over: 'left' as const, len: Math.hypot(d, h + w) }]
  return all.reduce((a, b) => (b.len < a.len - 1e-9 ? b : a))
}

function pyramid(s: Solid, t: number): Mesh {
  const base = s.base!, n = base.length, h = s.h!
  const faces: Face[] = base.map((p, i) => {
    const q = base[(i + 1) % n], l = Math.hypot(q[0] - p[0], q[1] - p[1]), c = (q[0] - p[0]) / l, sn = (q[1] - p[1]) / l
    const u = -p[0] * c - p[1] * sn, m = -p[1] * c + p[0] * sn   // 錐頂投影在這條邊的位置與距離
    const g0 = Math.atan2(h, m), g = g0 + (Math.PI - g0) * t, R = Math.hypot(h, m)
    const apex: V3 = [p[0] + u * c - R * Math.cos(g) * sn, p[1] + u * sn + R * Math.cos(g) * c, R * Math.sin(g)]
    return { pts: [[p[0], p[1], 0], [q[0], q[1], 0], apex], name: s.names?.[i] }
  })
  faces.push({ pts: base.map(p => [p[0], p[1], 0]), name: s.names?.[n] })
  return { faces }
}

function cone(s: Solid, t: number): Mesh {
  const r = s.r!, L = Math.hypot(r, s.h!), phi = (TAU * r) / L
  const a0 = Math.asin(r / L), al = a0 + (Math.PI / 2 - a0) * t, sin = Math.sin(al), cos = Math.cos(al)
  // 側面是可攤平的：母線長不變，圓錐角越張越大，最後變成扇形。繞一圈的路徑起點放在正前方
  const mid = s.path === 'around' ? Math.PI / 2 : -Math.PI / 2
  const apex: V3 = [0, 0, L * cos]
  const on = (u: number, rho: number): V3 => { const a = mid + u / sin; return add(apex, [rho * sin * Math.cos(a), rho * sin * Math.sin(a), -rho * cos]) }
  const us = Array.from({ length: N + 1 }, (_, j) => (j / N - 0.5) * phi)
  const faces: Face[] = us.slice(0, N).map((u, j) => ({ pts: [on(u, L), on(us[j + 1], L), apex], curved: true }))
  const rim = on(0, L), g = Math.PI * (1 + t), out: V3 = [Math.cos(mid), Math.sin(mid), 0]
  faces.push({ name: s.names?.[0], pts: Array.from({ length: N }, (_, i) => {
    const a = (TAU * i) / N, m = r - r * Math.cos(a), k = r * Math.sin(a)
    return [rim[0] + m * Math.cos(g) * out[0] - k * out[1], rim[1] + m * Math.cos(g) * out[1] + k * out[0], rim[2] + m * Math.sin(g)] as V3
  }) })
  if (s.path !== 'around') return { faces }
  return { faces, path: us.map(u => on(u, (L * Math.cos(phi / 2)) / Math.cos(u))), pathLen: 2 * L * Math.sin(phi / 2) }
}

function cubeFaces(rows: number[][]): Face[] {
  const R = rows.length, C = rows[0].length, faces: Face[] = []
  const has = (r: number, c: number, z: number) => z >= 0 && (rows[r]?.[c] ?? 0) > z
  let cube = 0
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) for (let z = 0; z < rows[r][c]; z++) {
    const x = c - C / 2, y = R / 2 - r - 1, X = x + 1, Y = y + 1, Z = z + 1
    const f = (open: boolean, ...pts: V3[]) => { if (open) faces.push({ pts, cube }) }
    f(!has(r + 1, c, z), [x, y, z], [X, y, z], [X, y, Z], [x, y, Z])
    f(!has(r, c + 1, z), [X, y, z], [X, Y, z], [X, Y, Z], [X, y, Z])
    f(!has(r - 1, c, z), [X, Y, z], [x, Y, z], [x, Y, Z], [X, Y, Z])
    f(!has(r, c - 1, z), [x, Y, z], [x, y, z], [x, y, Z], [x, Y, Z])
    f(!has(r, c, z + 1), [x, y, Z], [X, y, Z], [X, Y, Z], [x, Y, Z])
    f(z === 0, [x, Y, z], [X, Y, z], [X, y, z], [x, y, z])
    cube++
  }
  return faces
}

// ── 投影：回傳 [右, 上, 靠近觀看者] ──
export function project(p: V3, cam: Cam): V3 {
  const a = rad(cam.yaw), e = rad(cam.pitch)
  const x = p[0] * Math.cos(a) - p[1] * Math.sin(a), y = p[0] * Math.sin(a) + p[1] * Math.cos(a)
  return [x, p[2] * Math.cos(e) + y * Math.sin(e), p[2] * Math.sin(e) - y * Math.cos(e)]
}
const normal = (p: V3[]): V3 => {
  // Newell：多邊形不管幾個點都算得準
  const n: V3 = [0, 0, 0]
  p.forEach((a, i) => { const b = p[(i + 1) % p.length]; n[0] += (a[1] - b[1]) * (a[2] + b[2]); n[1] += (a[2] - b[2]) * (a[0] + b[0]); n[2] += (a[0] - b[0]) * (a[1] + b[1]) })
  const l = Math.hypot(...n) || 1
  return [n[0] / l, n[1] / l, n[2] / l]
}
const inside = (x: number, y: number, p: V3[]) => {
  let hit = false
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) hit = !hit
  return hit
}

export type ViewFace = { pts: V3[]; hole?: V3[]; n: V3; depth: number; src: Face }
export type Line = { pts: V3[]; hidden: boolean }
export type Scene = { faces: ViewFace[]; lines: Line[]; hiddenAt: (p: V3) => boolean }

/** 投影並分出看得見和被擋住的線；size 是圖形大小，用來定誤差 */
export function viewSolid(mesh: Mesh, cam: Cam, size: number): Scene {
  const eps = size * 2e-3
  const faces: ViewFace[] = mesh.faces.map(src => {
    const pts = src.pts.map(p => project(p, cam))
    return { pts, n: normal(pts), depth: pts.reduce((a, p) => a + p[2], 0) / pts.length, src, ...(src.hole ? { hole: src.hole.map(p => project(p, cam)) } : {}) }
  })
  const solid = faces.filter(f => Math.abs(f.n[2]) > 1e-3)
  const hiddenAt = (p: V3) => solid.some(f => {
    const q = f.pts[0]
    const z = q[2] - (f.n[0] * (p[0] - q[0]) + f.n[1] * (p[1] - q[1])) / f.n[2]
    return z > p[2] + eps && inside(p[0], p[1], f.pts) && !(f.hole && inside(p[0], p[1], f.hole))
  })
  if (faces[0]?.src.cube != null) return { faces, lines: [], hiddenAt }

  // 同一條稜只畫一次；曲面內部的線只有在輪廓上才畫
  const edges = new Map<string, { a: V3; b: V3; f: ViewFace[] }>()
  const key = (p: V3) => p.map(v => Math.round((v / size) * 1e4)).join()
  for (const f of faces) for (const ring of [f.pts, f.hole ?? []]) ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length], ka = key(a), kb = key(b), k = ka < kb ? ka + '|' + kb : kb + '|' + ka
    const e = edges.get(k)
    if (e) e.f.push(f); else edges.set(k, { a, b, f: [f] })
  })
  const lines: Line[] = []
  for (const { a, b, f } of edges.values()) {
    if (f.length > 1 && f.every(x => x.src.curved) && f[0].n[2] * f[1].n[2] > -1e-9) continue
    lines.push(...splitLine(a, b, dist3(a, b) < size * 0.12 ? 1 : 16, hiddenAt))
  }
  return { faces, lines, hiddenAt }
}

/** 一條線切成看得見和看不見的幾段 */
export function splitLine(a: V3, b: V3, n: number, hiddenAt: (p: V3) => boolean): Line[] {
  const out: Line[] = []
  for (let i = 0; i < n; i++) {
    const hidden = hiddenAt(lerp3(a, b, (i + 0.5) / n)), q = lerp3(a, b, (i + 1) / n), last = out[out.length - 1]
    if (last?.hidden === hidden) last.pts[1] = q
    else out.push({ pts: [lerp3(a, b, i / n), q], hidden })
  }
  return out
}

/** 轉軸中心與大小：攤開時跟著變 */
export function frame(mesh: Mesh): { c: V3; r: number } {
  const all = mesh.faces.flatMap(f => f.pts)
  const lo = [0, 1, 2].map(i => Math.min(...all.map(p => p[i]))), hi = [0, 1, 2].map(i => Math.max(...all.map(p => p[i])))
  const c = lo.map((v, i) => (v + hi[i]) / 2) as V3
  return { c, r: Math.max(...all.map(p => dist3(p, c))) }
}

/** 攤平後正對展開圖的角度 */
export function netView(s: Solid): Cam {
  if (s.kind === 'cubes') return VIEWS.iso
  if (s.kind === 'pyramid' || s.kind === 'cone') return { yaw: 0, pitch: 90 }
  const b = ringOf(s)
  return { yaw: (-Math.atan2(b[1][1] - b[0][1], b[1][0] - b[0][0]) * 180) / Math.PI, pitch: 0 }
}

/** 長度寫成整數、根號或小數 */
export function niceLen(v: number): string {
  const r = (n: number) => Math.abs(n - Math.round(n)) < 1e-6
  if (r(v)) return String(Math.round(v))
  const sq = Math.round(v * v)
  if (!r(v * v) || sq > 100000) return `約 ${v.toFixed(1)}`
  let k = 1, m = sq
  for (let i = Math.floor(Math.sqrt(sq)); i > 1; i--) if (m % (i * i) === 0) { k = i; m /= i * i; break }
  return `${k > 1 ? k : ''}√${m}`
}
