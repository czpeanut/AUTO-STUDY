// 沂彥動態立繪的核心（純函式）：做法參考 Live2D 的概念——分層網格、參數、變形、擺盪物理——程式與格式都是自己的。
// 座標一律是立繪原圖像素（1440×1928），y 往下。所有參數是 0 時，每個點都留在原位。

export type Pt = [number, number]
export type Params = {
  yaw: number; pitch: number; roll: number        // 頭：左右轉、抬低頭、歪頭（弧度；yaw 正＝朝畫面右，pitch 正＝低頭）
  bodyYaw: number; bodyRoll: number; breath: number; hop: number
  lean: number; shift: number; shrug: number      // 往前靠、換重心、聳肩（−1–1）
  hair: [number, number, number]                  // 左側、瀏海、右側的擺盪（px）
  tie: number; hem: number                        // 領帶、外套下襬（px）
  jaw: number                                     // 0–1
}
export const REST: Params = { yaw: 0, pitch: 0, roll: 0, bodyYaw: 0, bodyRoll: 0, breath: 0, hop: 0, lean: 0, shift: 0, shrug: 0, hair: [0, 0, 0], tie: 0, hem: 0, jaw: 0 }

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const gauss = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) => Math.exp(-0.5 * (((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2))

// ── 頭：把平面畫稿貼到一顆橢球上再轉，前面的五官動得多、邊緣動得少，所以看起來有厚度 ──
const HEAD = { cx: 728, cy: 262, nx: 728, ny: 385, D: 1500 }
const dome = (x: number, y: number, rx: number, ry: number, depth: number) => depth * Math.sqrt(Math.max(0, 1 - ((x - HEAD.cx) / rx) ** 2 - ((y - HEAD.cy) / ry) ** 2))
export type HeadPart = 'face' | 'feature' | 'hair' | 'back' | 'ear'
export function headDepth(part: HeadPart, x: number, y: number): number {
  if (part === 'back') return -8
  if (part === 'ear') return -6
  if (part === 'hair') return dome(x, y, 118, 200, 68) + 8
  return dome(x, y, 82, 165, 78) + 20 * gauss(x, y, 727, 304, 11, 22) + (part === 'feature' ? 1.5 : 0)
}

/** w：跟著頭動的比例（脖子由上到下 1→0） */
export function headPoint(x: number, y: number, z: number, p: Params, w = 1): Pt {
  if (!w) return [x, y]
  const X = x - HEAD.cx, Y = y - HEAD.cy
  const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), cp = Math.cos(p.pitch), sp = Math.sin(p.pitch)
  const x1 = X * cy + z * sy, z1 = z * cy - X * sy
  const y1 = Y * cp + z1 * sp, z2 = z1 * cp - Y * sp
  const s = (HEAD.D - z) / (HEAD.D - z2)
  let px = HEAD.cx + x1 * s - HEAD.nx, py = HEAD.cy + y1 * s - HEAD.ny
  const cr = Math.cos(p.roll), sr = Math.sin(p.roll)
  ;[px, py] = [px * cr - py * sr, px * sr + py * cr]
  return [lerp(x, HEAD.nx + px, w), lerp(y, HEAD.ny + py, w)]
}

/** 頭髮：髮根不動、髮尾擺最多；翹出來的髮尖再多一點 */
export function hairSway(x: number, y: number, hair: Params['hair']): Pt {
  const u = (x - HEAD.cx) / 122
  const tip = smooth(130, 262, y) * (0.55 + 0.45 * smooth(0.45, 0.95, Math.abs(u)))
  const flick = 0.5 * smooth(1.0, 1.25, Math.hypot(u, (y - 185) / 122))
  const w = clamp(tip + flick, 0, 1.2)
  const a = u < 0 ? lerp(hair[1], hair[0], smooth(0.1, 0.8, -u)) : lerp(hair[1], hair[2], smooth(0.1, 0.8, u))
  return [a * w, -Math.abs(a) * w * 0.14]
}

/** 張嘴時下巴往下 */
export const jawDrop = (y: number, jaw: number) => jaw * 7.5 * smooth(326, 372, y)

// ── 身體：呼吸（胸口撐開、肩膀微抬）、以腰為軸的傾斜、轉身的視差 ──
const HIP: Pt = [728, 1180]
export function bodyPoint(x: number, y: number, p: Params): Pt {
  const up = smooth(1180, 420, y)
  let X = x + (x - 728) * 0.011 * p.breath * gauss(x, y, 728, 640, 190, 170)
  let Y = y - p.breath * 6.5 * smooth(1080, 470, y)
  // 聳肩：肩膀動、脖子以上少動，看起來才是肩膀在抬
  Y -= p.shrug * 15 * smooth(900, 480, y) * smooth(60, 165, Math.abs(x - 728)) * smooth(400, 440, y)
  X += p.shift * 16 * smooth(1300, 700, y)
  X += p.bodyYaw * (18 * up + 14 * gauss(x, y, 715, 640, 150, 260))
  const a = p.bodyRoll * up, c = Math.cos(a), s = Math.sin(a), dx = X - HIP[0], dy = Y - HIP[1]
  X = HIP[0] + dx * c - dy * s
  Y = HIP[1] + dx * s + dy * c
  const k = 1 + p.lean * 0.028 * up      // 往前靠＝離鏡頭近一點
  return [HIP[0] + (X - HIP[0]) * k, HIP[1] + (Y - HIP[1]) * k - p.hop + p.lean * 9 * up]
}
export const tieSway = (y: number, tie: number) => tie * smooth(465, 640, y)
/** 下襬：越靠外、越下面擺越多 */
export const hemSway = (x: number, y: number, hem: number) => hem * smooth(860, 1100, y) * (0.35 + 0.65 * smooth(60, 200, Math.abs(x - 728)))

// ── 手臂：肩、肘、腕三個關節，網格依距離平滑分配，彎的地方不會斷 ──
export type Arm = { S: Pt; E: Pt; W: Pt; T: Pt }
export const ARMS = {
  armL_down: { S: [540, 492], E: [507, 765], W: [500, 1022], T: [505, 1150] },
  armL_thumb: { S: [540, 492], E: [462, 768], W: [560, 690], T: [600, 590] },
  armL_out: { S: [540, 492], E: [528, 815], W: [462, 830], T: [405, 750] },
  armL_chin: { S: [540, 492], E: [462, 755], W: [590, 605], T: [690, 500] },
  armR_down: { S: [935, 492], E: [980, 775], W: [968, 1015], T: [955, 1150] },
  armR_palm: { S: [935, 492], E: [992, 770], W: [1082, 590], T: [1160, 465] },
  armR_belly: { S: [935, 492], E: [1020, 770], W: [838, 912], T: [700, 945] },
  armR_front: { S: [935, 492], E: [1018, 765], W: [888, 828], T: [745, 822] },
  armR_tie: { S: [935, 492], E: [985, 772], W: [805, 630], T: [695, 530] },
} satisfies Record<string, Arm>
export type ArmName = keyof typeof ARMS
export type ArmPose = { s: number; e: number; w: number; stretch?: Pt }

const segDist = (x: number, y: number, a: Pt, b: Pt) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], t = clamp(((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy), 0, 1)
  return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t)
}
// 袖籠線（左、右）：過了這條線、在身體前面的，一定是前臂或手，不能算上臂（比讚時拇指就在肩膀旁邊）
const HOLE_L: Pt[] = [[534, 440], [541, 520], [550, 590], [545, 632], [528, 652], [520, 700]], HOLE_R: Pt[] = [[946, 440], [916, 515], [905, 580], [900, 650], [908, 700]]
const across = (x: number, y: number, a: Arm) => {
  if (y > 700) return 0
  const h = a.S[0] < 728 ? HOLE_L : HOLE_R, i = h.findIndex((p, k) => k > 0 && y <= p[1]), p = h[Math.max(0, i - 1)], q = h[Math.max(1, i)]
  const edge = lerp(p[0], q[0], clamp((y - p[1]) / (q[1] - p[1]), 0, 1))
  return smooth(8, 16, a.S[0] < 728 ? x - edge : edge - x)
}
/** 這個點屬於前臂、手掌的比例（0–1） */
export function armWeights(x: number, y: number, a: Arm): [number, number] {
  const u = segDist(x, y, a.S, a.E), f = Math.min(segDist(x, y, a.E, a.W), segDist(x, y, a.W, a.T))
  // 用距離差而不是比值：上臂那側完全不動，跨過肘的角平分線才平滑接到前臂
  const raised = a.W[1] < 720 || a.T[1] < 720
  const fore = Math.max(smooth(-26, 26, u - f), raised ? across(x, y, a) : 0)
  const hx = a.W[0] - a.E[0], hy = a.W[1] - a.E[1], len = Math.hypot(hx, hy)
  const along = ((x - a.W[0]) * hx + (y - a.W[1]) * hy) / len
  return [fore, smooth(-14, 26, along) * fore]
}
const rot = (x: number, y: number, o: Pt, a: number): Pt => {
  const c = Math.cos(a), s = Math.sin(a), dx = x - o[0], dy = y - o[1]
  return [o[0] + dx * c - dy * s, o[1] + dx * s + dy * c]
}
export function armPoint(x: number, y: number, a: Arm, q: ArmPose, w: [number, number]): Pt {
  let [X, Y] = [x, y]
  if (w[1]) [X, Y] = rot(X, Y, a.W, q.w * w[1])
  if (q.stretch && w[0]) {                // 前臂越靠手移動越多：袖子稍微拉長，手才搆得到
    const fx = a.W[0] - a.E[0], fy = a.W[1] - a.E[1], k = w[0] * clamp(((x - a.E[0]) * fx + (y - a.E[1]) * fy) / (fx * fx + fy * fy), 0, 1)
    X += q.stretch[0] * k; Y += q.stretch[1] * k
  }
  if (w[0]) [X, Y] = rot(X, Y, a.E, q.e * w[0])
  return rot(X, Y, a.S, q.s)
}
/** 手要移動 (dx,dy)：前臂轉過去，長度不夠的部分用 stretch 補；手掌方向大致不變 */
export function armReach(a: Arm, dx: number, dy: number): Required<Pick<ArmPose, 'e' | 'w' | 'stretch'>> {
  const v: Pt = [a.W[0] - a.E[0], a.W[1] - a.E[1]], u: Pt = [v[0] + dx, v[1] + dy], l = Math.hypot(...v), k = Math.hypot(...u) / l - 1
  const e = wrap(Math.atan2(u[1], u[0]) - Math.atan2(v[1], v[0]))
  return { e, w: -e * 0.8, stretch: [v[0] * k, v[1] * k] }
}
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
const foreDir = (a: Arm) => Math.atan2(a.W[1] - a.E[1], a.W[0] - a.E[0])
/** 換手勢時前臂要轉多少（取短的那一邊） */
export const armTurn = (from: ArmName, to: ArmName) => wrap(foreDir(ARMS[to]) - foreDir(ARMS[from]))

// ── 彈簧：所有動作都經過它，才有慣性與餘韻 ──
export type Spring = { x: number; v: number }
export function spring(s: Spring, target: number, k: number, c: number, dt: number) {
  // 切成小步，掉格時也不會爆掉
  for (let left = dt; left > 1e-6;) { const h = Math.min(left, 1 / 120); s.v += (-k * (s.x - target) - c * s.v) * h; s.x += s.v * h; left -= h }
}

// ── 眼睛 ──
export type Eye = { top: Pt[]; edge: Pt[]; low: Pt[]; iris: Pt }
export function curveY(c: Pt[], x: number): number {
  if (x <= c[0][0]) return c[0][1]
  for (let i = 1; i < c.length; i++) if (x <= c[i][0]) {
    // Catmull-Rom，折線點之間才圓滑
    const p1 = c[i - 1], p2 = c[i], p0 = c[i - 2] ?? p1, p3 = c[i + 1] ?? p2, t = (x - p1[0]) / (p2[0] - p1[0])
    const m1 = ((p2[1] - p0[1]) / (p2[0] - p0[0])) * (p2[0] - p1[0]), m2 = ((p3[1] - p1[1]) / (p3[0] - p1[0])) * (p2[0] - p1[0])
    const t2 = t * t, t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2
  }
  return c[c.length - 1][1]
}
/** 眼皮：open 1＝原畫、0＝閉上；joy 1＝笑彎的眼（下眼皮往上推成 ^） */
export function eyeLids(eye: Eye, x: number, open: number, joy: number): { top: number; edge: number; low: number } {
  const x0 = eye.top[0][0], x1 = eye.top[eye.top.length - 1][0], t = clamp((x - x0) / (x1 - x0), 0, 1), arch = 4 * t * (1 - t)
  const top = curveY(eye.top, x), edge = Math.max(top, curveY(eye.edge, x)), low = Math.max(edge, curveY(eye.low, x))
  const corner = lerp(eye.top[0][1], eye.top[eye.top.length - 1][1], t)
  const shut = lerp(corner + 0.6 + 4 * arch, corner + 1.5 - 6.5 * arch, joy)
  const e = lerp(shut, edge, open), thick = (edge - top) * lerp(0.8, 1, clamp(open, 0, 1))
  return { top: e - thick, edge: e, low: Math.max(e, lerp(low, shut, 1 - clamp(open, 0, 1))) }
}

// ── 嘴：open 張開、wide −1（ㄨ）…1（ㄧ）、smile 嘴角 ──
export type Mouth = { open: number; wide: number; smile: number; side?: number; purse?: number }
export const MOUTH = { x: 728, y: 334.6 }
/** t＝−1（左嘴角）…1（右嘴角） */
export function mouthShape(m: Mouth, t: number): { x: number; top: number; low: number } {
  const o = clamp(m.open, 0, 1), k = smooth(0, 0.3, o)
  const side = m.side ?? 0, half = lerp((33.5 + 1.8 * m.smile) * (1 - 0.34 * (m.purse ?? 0)), 33.5 * (0.6 + 0.2 * m.wide + 0.05 * m.smile), k)
  const lift = (1.6 + 3.4 * m.smile) * (0.35 + 0.65 * (1 - k * 0.5)), a = Math.abs(t)
  const bow = 1.6 * Math.exp(-((t / 0.16) ** 2)) * (1 - 0.6 * k)              // 上唇中間的唇珠
  const top = MOUTH.y + 0.4 - lift * a ** 2.2 + bow - o * 3.2 * (1 - t * t) - side * t * 2.4
  return { x: MOUTH.x + half * t + side * 6, top, low: top + o * 21 * Math.max(0, 1 - a ** 2.4) ** 0.62 }
}
