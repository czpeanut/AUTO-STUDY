import { describe, expect, it } from 'vitest'
import { findFiducials, readBubble, readPageNo, warpPage, type Gray } from '@/lib/scan'
import { BUBBLE_D, CODE_BITS, CODE_CELL, CODE_STEP, CODE_X0, CODE_Y, FID_CENTERS, FID_HOLE, FID_SIZE, PAGE_H, PAGE_W, encodePage } from '@/lib/workbook'

// 合成一張「已寫好」的頁面：定位方塊、頁碼條碼、第 3 個劃記圈塗黑
function synthPage(pageNo: number, filled: number, px = 4): Gray {
  const w = PAGE_W * px, h = PAGE_H * px
  const d = new Float32Array(w * h).fill(0.95)
  const rect = (x: number, y: number, rw: number, rh: number, v: number) => {
    for (let yy = Math.round(y * px); yy < Math.round((y + rh) * px); yy++) for (let xx = Math.round(x * px); xx < Math.round((x + rw) * px); xx++) d[yy * w + xx] = v
  }
  FID_CENTERS.forEach(([cx, cy], i) => {
    rect(cx - FID_SIZE / 2, cy - FID_SIZE / 2, FID_SIZE, FID_SIZE, 0.05)
    if (i === 0) rect(cx - FID_HOLE / 2, cy - FID_HOLE / 2, FID_HOLE, FID_HOLE, 0.95)
  })
  encodePage(pageNo).forEach((b, i) => { if (b) rect(CODE_X0 + i * CODE_STEP, CODE_Y - CODE_CELL / 2, CODE_CELL, CODE_CELL, 0.05) })
  rect(60 + filled * 10 - BUBBLE_D / 2, 120 - BUBBLE_D / 2, BUBBLE_D, BUBBLE_D, 0.1)
  return { w, h, d }
}
const rotate180 = (g: Gray): Gray => ({ w: g.w, h: g.h, d: g.d.slice().reverse() })
const BUBBLES = [0, 1, 2, 3].map(i => ({ x: 60 + i * 10, y: 120 }))

describe('拍照判讀（合成頁面）', () => {
  it.each([[7, false], [12, true]])('第 %i 頁（倒拿：%s）讀得到頁碼與劃記', (no, flip) => {
    let g = synthPage(no as number, 2)
    if (flip) g = rotate180(g)
    const f = findFiducials(g)
    expect(f).not.toBeNull()
    const page = warpPage(g, f!, 5)
    expect(readPageNo(page, 5)).toBe(no)
    expect(readBubble(page, BUBBLES, BUBBLE_D, 5).chosen).toBe(2)
  })
  it('頁碼位數固定', () => expect(encodePage(3)).toHaveLength(CODE_BITS))
})
