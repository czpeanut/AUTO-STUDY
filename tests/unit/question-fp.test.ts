import { expect, it } from 'vitest'
import { freshCache, questionFp } from '@/lib/question-fp'

it('題目、選項或答案改過，快取就不能用', () => {
  const q = { stem: '下圖', options: ['甲', '乙'], answer: 0 }, c = { fp: questionFp(q), x: 1 }
  expect(freshCache(c, { ...q })).toBe(c)
  expect(freshCache(c, { ...q, answer: 1 })).toBeNull()
  expect(freshCache(c, { ...q, stem: '右圖' })).toBeNull()
  expect(freshCache(c, { ...q, options: ['甲', '丙'] })).toBeNull()
  expect(freshCache({ x: 1 } as { fp?: string }, q)).toBeNull()
  expect(freshCache(null, q)).toBeNull()
})
