import { describe, expect, it } from 'vitest'
import MODEL from '@/public/teacher/live/model.json'
import { ARMS, armPoint, armTurn, armWeights, bodyPoint, curveY, eyeLids, hairSway, headDepth, headPoint, mouthShape, REST, spring, type Arm, type ArmName, type Eye } from '@/lib/puppet'

const near = (p: number[], q: number[], d = 6) => p.forEach((v, i) => expect(v).toBeCloseTo(q[i], d))

const mid = (p: number[], q: number[], t: number) => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]
/** 有畫到手臂的地方（離骨架 60px 內） */
const nearArm = (x: number, y: number, a: Arm) => [[a.S, a.E], [a.E, a.W], [a.W, a.T]].some(([p, q]) => [0, 0.2, 0.4, 0.6, 0.8, 1].some(t => { const m = mid(p, q, t); return Math.hypot(x - m[0], y - m[1]) < 60 }))

describe('動態立繪', () => {
  it('參數全 0 時每個點都在原位', () => {
    for (const [x, y] of [[728, 104], [650, 300], [800, 250], [728, 384]]) {
      for (const part of ['face', 'feature', 'hair', 'back', 'ear'] as const) near(headPoint(x, y, headDepth(part, x, y), REST), [x, y])
      near(bodyPoint(x, y + 500, REST), [x, y + 500])
      expect(Math.hypot(...hairSway(x, y, REST.hair))).toBe(0)
    }
  })

  it('轉頭：鼻子移動比臉的邊緣多，後腦反方向', () => {
    const p = { ...REST, yaw: 0.2 }, dx = (part: 'face' | 'back', x: number, y: number) => headPoint(x, y, headDepth(part, x, y), p)[0] - x
    expect(dx('face', 728, 304)).toBeGreaterThan(dx('face', 655, 304) + 8)
    expect(dx('back', 728, 200)).toBeLessThan(0)
  })

  it('手臂：肩膀不受肘腕影響，手指跟著前臂，相鄰點不會撕開', () => {
    for (const [name, a] of Object.entries(ARMS)) {
      expect(MODEL.layers).toHaveProperty(name)
      expect(armWeights(a.S[0], a.S[1], a)[0], name).toBeLessThan(0.01)
      expect(armWeights(a.T[0], a.T[1], a)[1], name).toBeGreaterThan(0.99)
      const q = { s: 0.05, e: 0.3, w: 0.2 }, r = MODEL.layers[name as ArmName].rect
      for (let y = r[1]; y < r[1] + r[3]; y += 6) for (let x = r[0]; x < r[0] + r[2]; x += 6) {
        const A = armPoint(x, y, a, q, armWeights(x, y, a)), B = armPoint(x + 6, y, a, q, armWeights(x + 6, y, a))
        if (nearArm(x, y, a) && !(a.T[1] < 720 && y < 650))   // 舉手時，手跟上臂之間是空白
           expect(Math.hypot(A[0] - B[0], A[1] - B[1]), `${name} ${x},${y}`).toBeLessThan(45)
      }
    }
    expect(Math.abs(armTurn('armR_belly', 'armR_palm'))).toBeLessThanOrEqual(Math.PI)
  })

  it('眼睛：睜開＝原畫，閉上沒有眼白，上眼皮不會低於下眼皮', () => {
    for (const e of Object.values(MODEL.eyes) as unknown as Eye[]) {
      const x0 = e.top[0][0], x1 = e.top[e.top.length - 1][0]
      for (let x = x0; x <= x1; x += 1) for (const joy of [0, 1]) for (const o of [0, 0.3, 0.7, 1]) {
        const l = eyeLids(e, x, o, joy)
        expect(l.low).toBeGreaterThanOrEqual(l.edge)
        expect(l.edge).toBeGreaterThanOrEqual(l.top)
        if (o === 1) expect(l.edge).toBeCloseTo(Math.max(curveY(e.top, x), curveY(e.edge, x)))
        if (o === 0) expect(l.low - l.edge).toBeLessThan(1.3)
      }
    }
  })

  it('嘴：閉上是一條線，張開越大開口越高，圓唇比扁唇窄', () => {
    const h = (open: number) => { const m = mouthShape({ open, wide: 0, smile: 0 }, 0); return m.low - m.top }
    expect(h(0)).toBe(0)
    expect(h(0.8)).toBeGreaterThan(h(0.4))
    const w = (wide: number) => mouthShape({ open: 0.7, wide, smile: 0 }, 1).x
    expect(w(-1)).toBeLessThan(w(1) - 8)
  })

  it('彈簧：掉格很久也會收斂，不會爆掉', () => {
    const s = { x: 0, v: 0 }
    for (let i = 0; i < 40; i++) spring(s, 10, 180, 14, 0.25)
    expect(s.x).toBeCloseTo(10, 2)
  })
})
