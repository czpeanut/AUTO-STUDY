import { describe, expect, it } from 'vitest'
import { cleanScript } from '@/lib/board'

describe('十字交乘', () => {
  it('左右各兩個因式才收；佔黑板 4 行', () => {
    const s = cleanScript({
      beats: [
        { say: '畫十字', board: [{ op: 'cross', left: ['3x', 'x'], right: ['+5', '-2'], check: '3x\\cdot(-2)+x\\cdot 5=-x', result: '(3x+5)(x-2)' }] },
        { say: '壞的', board: [{ op: 'cross', left: ['x'], right: ['1', '2'] }] },
      ],
    }, 'standard')!
    expect(s.beats[0].board[0]).toMatchObject({ op: 'cross', left: ['3x', 'x'], right: ['+5', '-2'], result: '(3x+5)(x-2)' })
    expect(s.beats[1].board).toEqual([])
  })
  it('十字圖算 4 行：3 個就把 14 行用掉 12 行', () => {
    const beats = Array.from({ length: 4 }, () => ({ say: 'x', board: [{ op: 'cross', left: ['a', 'b'], right: ['c', 'd'] }] }))
    const s = cleanScript({ beats }, 'standard')!
    expect(s.beats.reduce((n, b) => n + b.board.length, 0)).toBe(3)
  })
})
