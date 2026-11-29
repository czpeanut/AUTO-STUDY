import { describe, expect, it } from 'vitest'
import { inferScope, searchSchools, type ScopeData } from '@/lib/scope'
import { inferExam, examLabel } from '@/lib/exam-calendar'
import real from '@/lib/data/scopes.json'

const slot = (docs: number, units: [string, number][]) => ({ docs, years: [113], units: units.map(([id, share]) => ({ id, title: id, share })) })
const data: ScopeData = {
  schools: [{ id: '台中|居仁', city: '台中', short: '居仁', name: '臺中市立居仁國民中學', papers: 30, publishers: { 國文: '康軒' } }],
  levels: {
    'school:台中|居仁': { '數學|7|1|1': slot(2, [['1-1', 1], ['1-2', 1], ['1-3', 0.5]]), '國文|7|1|1': slot(2, [['康軒/第一課', 1], ['康軒/第二課', 1]]) },
    'city:台中|*': { '數學|7|1|2': slot(5, [['2-1', 1], ['2-2', 0.4]]) },
    'all:*': {
      '數學|7|1|2': slot(70, [['2-1', 1], ['2-2', 0.9]]),
      '數學|7|1|3': slot(70, [['3-1', 1]]),
      '國文|7|1|2': slot(50, [['翰林/第三課', 1], ['康軒/第三課', 0.9], ['康軒/第四課', 0.6]]),
    },
    'all:翰林': { '國文|7|1|2': slot(30, [['翰林/第三課', 1], ['翰林/第四課', 0.8]]) },
  },
}

describe('inferScope', () => {
  it('有同校歷屆卷時用學校統計', () => {
    const r = inferScope(data, { subject: '數學', grade: 7, semester: 1, seq: 1, schoolId: '台中|居仁' })!
    expect(r.basis).toBe('school')
    expect(r.suggested).toEqual(['1-1', '1-2', '1-3'])
  })
  it('學校沒有這次段考 → 退回縣市', () => {
    const r = inferScope(data, { subject: '數學', grade: 7, semester: 1, seq: 2, schoolId: '台中|居仁' })!
    expect(r.basis).toBe('city')
    expect(r.suggested).toEqual(['2-1'])
  })
  it('縣市也沒有 → 全台', () => {
    const r = inferScope(data, { subject: '數學', grade: 7, semester: 1, seq: 3, city: '高雄' })!
    expect(r.basis).toBe('all')
    expect(r.suggested).toEqual(['3-1'])
  })
  it('非對齊科目只留學校用的版本', () => {
    const r = inferScope(data, { subject: '國文', grade: 7, semester: 1, seq: 2, schoolId: '台中|居仁' })!
    expect(r.publisher).toBe('康軒')
    expect(r.units.map(u => u.id)).toEqual(['康軒/第三課', '康軒/第四課'])
  })
  it('學生指定版本且全台該版本夠多 → 用該版本統計', () => {
    const r = inferScope(data, { subject: '國文', grade: 7, semester: 1, seq: 2, publisher: '翰林' })!
    expect(r.publisher).toBe('翰林')
    expect(r.suggested).toEqual(['翰林/第三課', '翰林/第四課'])
  })
  it('沒有任何資料 → null', () => {
    expect(inferScope(data, { subject: '歷史', grade: 9, semester: 2, seq: 2 })).toBeNull()
  })
})

describe('真實資料', () => {
  const d = real as unknown as ScopeData
  it('108 所學校，可以用簡稱搜尋', () => {
    expect(d.schools.length).toBe(108)
    expect(searchSchools(d, '臺中居仁').length + searchSchools(d, '居仁').length).toBeGreaterThan(0)
  })
  it('七上數學第 1 次段考全台主流範圍是第 1 章', () => {
    const r = inferScope(d, { subject: '數學', grade: 7, semester: 1, seq: 1 })!
    expect(r.suggested.every(id => id.startsWith('1-'))).toBe(true)
  })
  it('每一冊每一次段考，五科至少全台層都推算得出來', () => {
    const missing: string[] = []
    for (const subject of ['數學', '國文', '英語']) for (const grade of [7, 8, 9]) for (const semester of [1, 2]) {
      const seqs = grade === 9 && semester === 2 ? [1, 2] : [1, 2, 3]
      for (const seq of seqs) if (!inferScope(d, { subject, grade, semester, seq })) missing.push(`${subject}${grade}-${semester}-${seq}`)
    }
    expect(missing).toEqual([])
  })
})

describe('inferExam', () => {
  it('11 月底的七年級 → 七上第 2 次段考', () => {
    const r = inferExam(new Date(2026, 10, 29), 7)
    expect([r.semester, r.seq]).toEqual([1, 2])
    expect(r.label).toBe(examLabel(7, 1, 2))
  })
  it('暑假 → 下學年上學期第 1 次', () => {
    const r = inferExam(new Date(2026, 6, 15), 8)
    expect([r.semester, r.seq]).toEqual([1, 1])
  })
})
