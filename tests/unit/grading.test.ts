import { describe, expect, it } from 'vitest'
import { buildResult, nextMastery, prereqFromStep, recommend, workbookStatus, type ItemResult } from '@/lib/grading'
import type { Section } from '@/lib/workbook'

const guide = [{ label: '寫出公式', prereq: null }, { label: '通分計算', prereq: '7-1_2-3:T01', prereqLabel: '七上 分數的四則運算' }, { label: '寫答案', prereq: null }]
const sec = (no: number, extra: Partial<Section> = {}): Section => ({
  no, kind: 'core', skill: `8-1_1-${no}:T01`, book: '8-1', unit: `1-${no}`, unitTitle: 'u', name: `題型${no}`, desc: '',
  key: { no, qid: `q${no}`, stem: '', options: ['a', 'b', 'c', 'd'], cite: '', difficulty: 2, answer: 1, guide },
  ...extra,
})

describe('buildResult', () => {
  it('劃記優先；錯在綁了前置的步驟且是觀念錯 → 前置缺口', () => {
    const r = buildResult(sec(1), 2, { chosen: 'B', steps: [{ text: 'x', ok: true }, { text: 'y', ok: false }], firstWrongStep: 2, errorType: 'concept', note: '通分錯' }, 0)
    expect([r.chosen, r.status, r.prereq]).toEqual([2, 'wrong', '7-1_2-3:T01'])
  })
  it('粗心不算前置缺口', () => {
    const r = buildResult(sec(1), 0, { firstWrongStep: 2, errorType: 'careless' }, 0)
    expect(r.prereq).toBeNull()
  })
  it('劃記讀不到 → 用 AI 讀的字母；都沒有 → 空白', () => {
    expect(buildResult(sec(1), null, { chosen: '(B)' }, 0).status).toBe('correct')
    expect(buildResult(sec(1), null, undefined, 0).status).toBe('blank')
  })
  it('答錯但 AI 沒給步驟號 → 取第一個標錯的步驟', () => {
    const r = buildResult(sec(1), 3, { steps: [{ ok: true }, { ok: false }], errorType: 'concept' }, 0)
    expect([r.firstWrongStep, r.prereq]).toEqual([2, '7-1_2-3:T01'])
  })
  it('步驟號超出範圍不採用', () => {
    expect(prereqFromStep(guide, 9, 'concept')).toBeNull()
  })
})

describe('recommend', () => {
  const res = (status: ItemResult['status'], prereq: string | null, errorType: ItemResult['errorType'] = 'concept', firstWrongStep: number | null = 2): ItemResult =>
    ({ status, chosen: 0, steps: [], firstWrongStep, errorType, note: '', prereq, source: 'scan', at: 0 })
  it('前置 → 觀念講解 → 下一節，依優先順序', () => {
    const r = recommend([
      { ...sec(1), result: res('wrong', '7-1_2-3:T01') },
      { ...sec(2), result: res('wrong', null) },
      { ...sec(3), result: res('correct', null, null, null) },
      sec(4), sec(5), sec(6),
    ], 'wb')
    expect(r.map(x => x.kind)).toEqual(['prereq_review', 'online_lesson', 'workbook_section', 'workbook_section'])
    expect(r[0].reason).toContain('七上 分數的四則運算')
    expect(r[2].target.section).toBe(4)
  })
  it('全部寫完 → 重測；同一前置只推一次（第二題改推講解）', () => {
    const r = recommend([{ ...sec(1), result: res('wrong', 'P') }, { ...sec(2), result: res('wrong', 'P') }], 'wb')
    expect(r.map(x => x.kind)).toEqual(['prereq_review', 'online_lesson', 'retake'])
  })
})

describe('其他', () => {
  it('熟練度往答對／答錯方向移動', () => {
    expect(nextMastery(0.5, true)).toBeGreaterThan(0.5)
    expect(nextMastery(0.5, false)).toBeLessThan(0.5)
  })
  it('教材狀態', () => {
    expect(workbookStatus([{}, {}], 'ready')).toBe('ready')
    expect(workbookStatus([{ result: {} as ItemResult }, {}], 'ready')).toBe('grading')
    expect(workbookStatus([{ result: {} as ItemResult }], 'ready')).toBe('graded')
  })
})

describe('推薦優先度', () => {
  it('都是整數（資料庫欄位是 int）', () => {
    const r = recommend(Array.from({ length: 30 }, (_, i) => sec(i + 1)), 'wb')
    expect(r.every(x => Number.isInteger(x.priority))).toBe(true)
  })
})

describe('評語', () => {
  it('評語裡的數學式不會被截斷成落單的 $', () => {
    const r = buildResult(sec(1), 2, { note: '根號值必為非負數，$\\sqrt{(-7)^2}=7$ 不是 -7', firstWrongStep: 1, errorType: 'concept' }, 0)
    expect((r.note.match(/\$/g) ?? []).length % 2).toBe(0)
  })
})

describe('BKT 熟練度與考前推薦', () => {
  it('答對上升、答錯下降，且答錯一題不會歸零', () => {
    expect(nextMastery(0.8, false)).toBeGreaterThan(0.2)
    expect(nextMastery(0.2, true)).toBeGreaterThan(0.5)
    expect(nextMastery(undefined, true)).toBeLessThan(1)
  })
})
