import { describe, expect, it } from 'vitest'
import { ARMS, armReach, armPoint } from '@/lib/puppet'
import { moveOffset, NEUTRAL, nextBeat, ROLES } from '@/lib/puppet-acting'
import { EMOTIONS } from '@/lib/board'

describe('沂彥的演技', () => {
  it('每種情緒都有 3 個以上小動作，欄位與手勢都存在', () => {
    for (const e of EMOTIONS) {
      const r = ROLES[e]
      expect(r?.beats.length, e).toBeGreaterThanOrEqual(3)
      for (const b of r.beats) {
        expect(b.t[1]).toBeGreaterThanOrEqual(b.t[0])
        expect(b.L! in ARMS && b.R! in ARMS, e).toBe(true)
        for (const k of Object.keys(b.a)) expect(NEUTRAL).toHaveProperty(k)
      }
    }
  })
  it('第一次演第 0 個，之後不連續重複', () => {
    const b = ROLES.think.beats
    expect(nextBeat(b, -1, 0.5)).toBe(0)
    for (let p = 0; p < b.length; p++) for (const r of [0, 0.3, 0.7, 0.9999]) { const n = nextBeat(b, p, r); expect(n).not.toBe(p); expect(b[n]).toBeDefined() }
  })
  it('思考時手貼近下巴', () => {
    const a = ARMS.armL_chin, o = ROLES.think.beats[0].a, g = armReach(a, o.lx!, o.ly!)
    // 食指尖（從圖層量到 712,457）移到下巴（728,383）附近
    const [x, y] = armPoint(712, 457, a, { s: 0, ...g }, [1, 1])
    expect(Math.hypot(x - 728, y - 383)).toBeLessThan(45)
  })
  it('手移到指定位置：手腕準確到達', () => {
    for (const a of Object.values(ARMS)) { const [x, y] = armPoint(a.W[0], a.W[1], a, { s: 0, ...armReach(a, 20, -30) }, [1, 1]); expect(x).toBeCloseTo(a.W[0] + 20, 4); expect(y).toBeCloseTo(a.W[1] - 30, 4) }
  })
  it('點頭做完會回到原位', () => { expect(moveOffset('nod', 0.45).pitch).toBeGreaterThan(0.1); expect(moveOffset('nod', 2).pitch).toBe(0) })
})
