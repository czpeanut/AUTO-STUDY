import { describe, expect, it } from 'vitest'
import fs from 'node:fs'
import {
  answer, mathPrereqSkills, nextStep, pickQuestion, planTargets, rng, summarize,
  type CatalogUnit, type PlacementState, type PoolQuestion,
} from '@/lib/placement'
import { prereqUnits } from '@/lib/prereq'
import catalog from '@/lib/data/catalog.json'

const unit = (id: string, skills: [string, number][]): CatalogUnit => ({
  id, title: `單元${id}`, chapter: '', skills: skills.map(([t, n]) => ({ key: `7-1_${id}:${t}`, type: t, name: `${id}${t}`, desc: '', n })),
})
const UNITS = [unit('1-1', [['T01', 10], ['T02', 30], ['OTHER', 50]]), unit('1-2', [['T01', 5]]), unit('1-3', [['T01', 0]])]
const q = (id: string, skill: string, ans = 0, extra: Partial<PoolQuestion> = {}): PoolQuestion => ({
  id, skill, unit: '', kind: 'choice', difficulty: 2, stem: '題目', options: ['a', 'b', 'c', 'd'], answer: ans, answerStatus: 'verified', cite: '[台中 居仁 113]', ...extra,
})

describe('planTargets', () => {
  it('依出題率輪流挑各單元最常考的題型，不挑「其他題型」與沒題目的', () => {
    const t = planTargets('7-1', UNITS, [{ id: '1-2', share: 0.9 }, { id: '1-1', share: 1 }, { id: '1-3', share: 1 }], 5)
    expect(t.map(x => x.skill)).toEqual(['7-1_1-1:T02', '7-1_1-2:T01', '7-1_1-1:T01'])
  })
  it('有上限', () => {
    expect(planTargets('7-1', UNITS, [{ id: '1-1', share: 1 }, { id: '1-2', share: 1 }], 1)).toHaveLength(1)
  })
})

describe('pickQuestion', () => {
  const pool = [q('a', 'S'), q('b', 'S', 0, { difficulty: 5 }), q('c', 'S', 0, { groupId: 'g' }), q('d', 'S', 0, { kind: 'fill', answer: ['3'] })]
  it('只出單選、非題組、偏好難度 2、跳過已出過的', () => {
    expect(pickQuestion(pool, 'S', new Set(), rng(1), true)?.id).toBe('a')
    expect(pickQuestion(pool, 'S', new Set(['a']), rng(1), true)?.id).toBe('b')
    expect(pickQuestion(pool, 'S', new Set(['a', 'b']), rng(1), true)).toBeNull()
  })
  it('答案待查的題目不出', () => {
    expect(pickQuestion([q('x', 'S', 0, { hold: true })], 'S', new Set(), rng(1), true)).toBeNull()
  })
})

describe('自適應流程', () => {
  const base: PlacementState = {
    subject: '數學', book: '7-1', maxItems: 5, prereqBudget: 1, seed: 1, items: [],
    targets: [
      { skill: 'A', book: '7-1', unit: '1-1', unitTitle: 'u1', name: 'A', weight: 0.6 },
      { skill: 'B', book: '7-1', unit: '1-2', unitTitle: 'u2', name: 'B', weight: 0.4 },
    ],
  }
  const prereqs = (s: string) => (s === 'A' ? ['P', 'P2'] : [])
  const all = () => true
  const push = (st: PlacementState, skill: string, role: 'target' | 'prereq', parent?: string): PlacementState =>
    ({ ...st, items: [...st.items, { qid: `q-${skill}`, skill, role, parent, answer: 0 }] })

  it('目標答錯 → 追前置；前置也錯 → 前置缺口；追溯有上限', () => {
    let st = base
    expect(nextStep(st, prereqs, all)).toEqual({ skill: 'A', role: 'target' })
    st = answer(push(st, 'A', 'target'), 'q-A', 2)
    expect(nextStep(st, prereqs, all)).toEqual({ skill: 'P', role: 'prereq', parent: 'A' })
    st = answer(push(st, 'P', 'prereq', 'A'), 'q-P', 1)
    expect(nextStep(st, prereqs, all)).toEqual({ skill: 'B', role: 'target' })
    st = answer(push(st, 'B', 'target'), 'q-B', 0)
    expect(nextStep(st, prereqs, all)).toBeNull()
    const r = summarize(st, s => ({ unitTitle: 'x', name: s }))
    expect(r.skills.map(s => [s.skill, s.status])).toEqual([['A', 'weak'], ['B', 'ok']])
    expect(r.gaps.map(g => [g.skill, g.foundIn])).toEqual([['P', 'A']])
    expect(r.readiness).toBe(40)
  })
  it('還有題目沒答時不出下一題；不能答不存在的題', () => {
    const st = push(base, 'A', 'target')
    expect(nextStep(st, prereqs, all)).toBeNull()
    expect(() => answer(st, 'nope', 0)).toThrow()
  })
  it('沒測到的能力算一半', () => {
    expect(summarize(base, s => ({ unitTitle: '', name: s })).readiness).toBe(50)
  })
})

describe('數學前置能力（真實目錄）', () => {
  const cat = (catalog as unknown as { subjects: Record<string, Record<string, CatalogUnit[]>> }).subjects['數學']
  it('八上 1-3 的前置會追到八上 1-1／1-2 或七上 2-4 的題型', () => {
    const skill = cat['8-1'].find(u => u.id === '1-3')!.skills[0].key
    const ps = mathPrereqSkills(skill, prereqUnits, b => cat[b])
    expect(ps.length).toBeGreaterThan(0)
    expect(ps.every(p => /^(8-1_1-[12]|7-1_2-4|7-1_3-1|7-1_1-4|7-1_2-3)/.test(p))).toBe(true)
  })
})

const POOL = 'data/pool/數學-7-1.json'
describe.skipIf(!fs.existsSync(POOL))('真實題目池', () => {
  it('七上第 1 次段考：12 個目標能力都出得到題', () => {
    const p = JSON.parse(fs.readFileSync(POOL, 'utf8')) as { units: CatalogUnit[]; questions: PoolQuestion[] }
    const t = planTargets('7-1', p.units, [{ id: '1-1', share: 1 }, { id: '1-2', share: 0.96 }, { id: '1-3', share: 0.99 }, { id: '1-4', share: 0.97 }], 12)
    expect(t).toHaveLength(12)
    for (const x of t) expect(pickQuestion(p.questions, x.skill, new Set(), rng(7), true)).not.toBeNull()
  })
})
