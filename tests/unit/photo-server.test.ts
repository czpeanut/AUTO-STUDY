import { beforeEach, describe, expect, it, vi } from 'vitest'

const ai = vi.hoisted(() => vi.fn())
vi.mock('server-only', () => ({}))
vi.mock('@/lib/gemini', () => ({ generateWithRetry: ai }))
vi.mock('@/lib/placement-server', () => ({ PlacementError: class extends Error { constructor(m: string, public status: number) { super(m) } } }))
vi.mock('@/lib/workbook-server', () => ({ AI_MODEL: 'x' }))
import { splitPhoto } from '@/lib/photo-server'

const good = '{"shared":[],"questions":[{"no":"1","box_2d":[141,130,195,496],"shared":[],"state":"ok","brief":"若"}]}'
const bad = '{"shared":[],"questions":[{"no":"1","box_2d":[141,130,195,496],"brief":"若"}, dress":"","subject":""}]}'

describe('找題目', () => {
  beforeEach(() => { ai.mockReset(); process.env.GEMINI_API_KEY = 'test' })
  it('AI 回傳壞掉時自己重試', async () => {
    ai.mockResolvedValueOnce(bad).mockResolvedValueOnce(good)
    expect((await splitPhoto({ data: 'x', mimeType: 'image/jpeg' })).questions.map(q => q.no)).toEqual(['1'])
    expect(ai).toHaveBeenCalledTimes(2)
  })
  it('兩次都壞才報錯', async () => {
    ai.mockResolvedValue(bad)
    await expect(splitPhoto({ data: 'x', mimeType: 'image/jpeg' })).rejects.toMatchObject({ status: 502 })
    expect(ai).toHaveBeenCalledTimes(2)
  })
})
