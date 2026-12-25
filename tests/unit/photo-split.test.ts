import { describe, expect, it } from 'vitest'
import { cleanSplit, cropBoxes, dragCorner, drawBox, padBox, stackCrops, viewOf } from '@/lib/photo-split'

describe('一張照片很多題', () => {
  it('整理 AI 的框：座標轉比例、重複的合併、壞的丟掉、題組索引重排', () => {
    const r = cleanSplit({
      shared: [{ box_2d: 'x' }, { box_2d: [100, 100, 300, 900] }],
      questions: [
        { no: '(3).', box_2d: [300, 100, 500, 900], shared: [1, 1, 0, 9], state: 'ok', brief: '下列何者' },
        { no: '3', box_2d: [302, 101, 499, 900] },
        { no: 4, box_2d: [700, 900, 520, 100], state: 'cut' },
        { no: '5', box_2d: [1, 2, 3] }, null,
      ],
    })
    expect(r.shared).toHaveLength(1)
    expect(r.questions.map(q => [q.no, q.state, q.shared])).toEqual([['3', 'ok', [0]], ['4', 'cut', []]])
    expect(r.questions[1].box.y).toBeCloseTo(0.52)
    expect(r.questions[1].box.h).toBeCloseTo(0.18)
    expect(cleanSplit(null)).toEqual({ questions: [], shared: [] })
  })

  it('裁切：題組文章在前；已經包在題目框裡的不重複；留白不超出照片', () => {
    const q = { box: { x: 0, y: 0.5, w: 1, h: 0.3 }, shared: [0, 1] }
    const boxes = cropBoxes(q, [{ x: 0, y: 0.1, w: 1, h: 0.2 }, { x: 0.1, y: 0.55, w: 0.3, h: 0.1 }])
    expect(boxes).toHaveLength(2)
    expect(boxes[0].y).toBeLessThan(boxes[1].y)
    const p = padBox({ x: 0, y: 0.99, w: 1, h: 0.01 })
    expect(p.x).toBe(0); expect(p.x + p.w).toBeLessThanOrEqual(1); expect(p.y + p.h).toBeLessThanOrEqual(1)
  })

  it('疊成一張：不重疊、從原圖取像素、太大才縮小', () => {
    const s = stackCrops([{ x: 0, y: 0, w: 0.5, h: 0.1 }, { x: 0, y: 0.5, w: 0.4, h: 0.2 }], 3000, 4000)
    expect(s.parts[0]).toMatchObject({ sx: 0, sw: 1500, sh: 400, dw: 1500, dh: 400 })
    expect(s.parts[1].dy).toBe(416)
    expect([s.w, s.h]).toEqual([1500, 1216])
    const big = stackCrops([{ x: 0, y: 0, w: 1, h: 1 }], 3000, 4000)
    expect(Math.max(big.w, big.h)).toBeLessThanOrEqual(1800)
  })

  it('拖角落不會翻面或超出；點一下不算框', () => {
    const b = { x: 0.2, y: 0.2, w: 0.4, h: 0.2 }
    const a = dragCorner(b, 'bl', { x: 0.9, y: 0.1 })
    expect(a.w).toBeCloseTo(0.02); expect(a.x + a.w).toBeCloseTo(0.6); expect(a.y).toBe(0.2)
    const c = dragCorner(b, 'tr', { x: 2, y: 0.9 })
    expect(c.x + c.w).toBeCloseTo(1); expect(c.h).toBeCloseTo(0.02); expect(c.y + c.h).toBeCloseTo(0.4)
    expect(drawBox({ x: 0.5, y: 0.5 }, { x: 0.501, y: 0.501 })).toBeNull()
    expect(drawBox({ x: 0.8, y: 0.6 }, { x: 0.2, y: 0.4 })).toMatchObject({ x: 0.2, y: 0.4 })
  })

  it('畫面只顯示有題目的範圍', () => {
    expect(viewOf([])).toEqual({ x: 0, y: 0, w: 1, h: 1 })
    const v = viewOf([{ x: 0.2, y: 0.1, w: 0.3, h: 0.2 }, { x: 0.55, y: 0.2, w: 0.3, h: 0.2 }])
    expect(v.x).toBeCloseTo(0.155); expect(v.x + v.w).toBeCloseTo(0.895); expect(v.y + v.h).toBeCloseTo(0.445)
  })
})
