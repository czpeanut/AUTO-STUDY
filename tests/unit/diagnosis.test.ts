import { describe, expect, it } from 'vitest'
import { createModel, infoGain, likelihood, nextNode, priorOf, record, stateOf, summarizeDiag, type DEdge, type DNode } from '@/lib/diagnosis'
import { routeByCalendar } from '@/lib/exam-routing'
import { buildDiagGraph, type MathGraph } from '@/lib/diag-graph'
import { simulate } from '@/lib/diag-sim'
import catalog from '@/lib/data/catalog.json'
import math from '@/lib/data/diag-math.json'
import type { CatalogUnit } from '@/lib/placement'

const node = (id: string, unit: string, tier: 1 | 2 | 3, weight: number, depth = 0): DNode =>
  ({ id, book: '8-1', unit, unitTitle: unit, tier, name: id, items: [`8-1_${unit}:T01`], weight, depth })
const ans = (n: string, correct: boolean | null, confidence: 'sure' | 'unsure' | 'skip' = 'sure', ms = 30000) =>
  ({ node: n, qid: `q-${n}-${Math.random()}`, skill: 's', correct, confidence, ms, expectedMs: 40000 })

describe('四象限信心度的似然', () => {
  it('確定答對最強、猶豫答對打折、確定答錯（迷思）最負面、秒猜不推論', () => {
    const [a1, b1] = likelihood({ correct: true, confidence: 'sure', ms: 30000 })!
    const [a2, b2] = likelihood({ correct: true, confidence: 'unsure', ms: 30000 })!
    expect(a1 / b1).toBeGreaterThan(a2 / b2)
    const [c1, d1] = likelihood({ correct: false, confidence: 'sure', ms: 30000 })!
    const [c2, d2] = likelihood({ correct: false, confidence: 'unsure', ms: 30000 })!
    expect(c1 / d1).toBeLessThan(c2 / d2)
    expect(likelihood({ correct: false, confidence: 'unsure', ms: 1500 })).toBeNull()
  })
})

describe('KST 先備推論', () => {
  const nodes = [node('A1', '1-1', 1, 0.3), node('A2', '1-1', 2, 0.4), node('A3', '1-1', 3, 0.3)]
  const edges: DEdge[] = [{ from: 'A1', to: 'A2', w: 0.7 }, { from: 'A2', to: 'A3', w: 0.7 }]
  it('答對進階 → 基礎與標準跟著上升；答錯基礎 → 標準與進階跟著下降', () => {
    let m = createModel(nodes, edges, { maxItems: 10, minItems: 3, backtrack: 1 })
    const before = { ...m.p }
    m = record(m, ans('A3', true))
    expect(m.p.A3).toBeGreaterThan(before.A3)
    expect(m.p.A2).toBeGreaterThan(before.A2)
    expect(m.p.A1).toBeGreaterThan(before.A1)
    let k = createModel(nodes, edges, { maxItems: 10, minItems: 3, backtrack: 1 })
    k = record(k, ans('A1', false))
    expect(k.p.A2).toBeLessThan(before.A2)
    expect(k.p.A3).toBeLessThan(before.A3)
  })
})

describe('挑題', () => {
  const nodes = [node('A2', '1-1', 2, 0.4), node('A1', '1-1', 1, 0.3), node('B2', '1-2', 2, 0.6), node('B1', '1-2', 1, 0.3), node('P2', '7-2', 2, 0, 1)]
  const edges: DEdge[] = [{ from: 'A1', to: 'A2', w: 0.7 }, { from: 'B1', to: 'B2', w: 0.7 }, { from: 'P2', to: 'B1', w: 0.6 }]
  it('第 1 階段：每個單元一題「標準」，重要的單元先', () => {
    let m = createModel(nodes, edges, { maxItems: 10, minItems: 4, backtrack: 1, anchorCount: 2 })
    expect(nextNode(m, () => true)).toMatchObject({ node: 'B2', stage: 1 })
    m = record(m, ans('B2', false))
    expect(nextNode(m, () => true)).toMatchObject({ node: 'A2', stage: 1 })
  })
  it('第 2 階段：範圍內節點看起來不會時才考它的先備；回溯深度 0 不考先備', () => {
    let m = createModel(nodes, edges, { maxItems: 10, minItems: 4, backtrack: 1, anchorCount: 2 })
    m = record(m, ans('B2', false)); m = record(m, ans('A2', true))
    m = record(m, ans('B1', false))
    const picks: string[] = []
    for (let i = 0; i < 4; i++) { const p = nextNode(m, () => true); if (!p) break; picks.push(p.node); m = record(m, ans(p.node, false)) }
    expect(picks).toContain('P2')
    let z = createModel(nodes, edges, { maxItems: 10, minItems: 4, backtrack: 0, anchorCount: 2 })
    for (let i = 0; i < 8; i++) { const p = nextNode(z, () => true); if (!p) break; expect(p.node).not.toBe('P2'); z = record(z, ans(p.node, false)) }
  })
  it('題數上限與「都很確定就停」', () => {
    let m = createModel(nodes, edges, { maxItems: 3, minItems: 2, backtrack: 1 })
    for (let i = 0; i < 5; i++) { const p = nextNode(m, () => true); if (!p) break; m = record(m, ans(p.node, true)) }
    expect(m.answers.length).toBeLessThanOrEqual(3)
  })
  it('資訊量在 50% 時最大', () => {
    expect(infoGain(0.5)).toBeGreaterThan(infoGain(0.9))
    expect(infoGain(0.5)).toBeGreaterThan(infoGain(0.1))
  })
})

describe('結果', () => {
  it('迷思、猜對、空白分得出來；先備不會但這次不追 → 考後清單', () => {
    const nodes = [node('A2', '1-1', 2, 0.5), node('B2', '1-2', 2, 0.5), node('P2', '7-2', 2, 0, 1)]
    const edges: DEdge[] = [{ from: 'P2', to: 'B2', w: 0.6 }]
    let m = createModel(nodes, edges, { maxItems: 10, minItems: 2, backtrack: 0 })
    m = record(m, ans('A2', false, 'sure')); m = record(m, ans('B2', null, 'skip')); m = record(m, ans('B2', false, 'unsure'))
    const r = summarizeDiag(m)
    expect(r.nodes.find(n => n.id === 'A2')?.state).toBe('misconception')
    expect(r.nodes.find(n => n.id === 'B2')?.state).toBe('gap')
    expect(r.priorities[0]).toBe('A2')
    expect(r.deferred).toContain('P2')
    expect(stateOf(0.6, [ans('x', true, 'unsure')])).toBe('fragile')
  })
  it('起始機率依成績區間與層級', () => {
    expect(priorOf(1, 'A')).toBeGreaterThan(priorOf(3, 'C'))
  })
})

describe('時間軸路由', () => {
  it('考前 14 天不回溯；考後健檢追 3 層；暑假大健檢；國三雙軌', () => {
    expect(routeByCalendar({ today: new Date(2026, 10, 25), grade: 8, semester: 1, seq: 2 })).toMatchObject({ phase: 'PRE_EXAM', backtrackDepth: 0 })
    expect(routeByCalendar({ today: new Date(2026, 9, 28), grade: 8, semester: 1, seq: 2 })).toMatchObject({ phase: 'POST_EXAM', backtrackDepth: 3 })
    expect(routeByCalendar({ today: new Date(2026, 10, 5), grade: 8, semester: 1, seq: 2 })).toMatchObject({ phase: 'MID_SEMESTER', backtrackDepth: 1 })
    expect(routeByCalendar({ today: new Date(2026, 6, 20), grade: 8, semester: 1, seq: 1 })).toMatchObject({ phase: 'VACATION' })
    expect(routeByCalendar({ today: new Date(2026, 10, 5), grade: 9, semester: 1, seq: 2 })).toMatchObject({ phase: 'CAP_G9', backtrackDepth: 2 })
  })
})

describe('真實診斷圖與模擬驗證', () => {
  const cat = (catalog as unknown as { subjects: Record<string, Record<string, CatalogUnit[]>> }).subjects['數學']
  const g = buildDiagGraph({ subject: '數學', book: '8-1', scope: [{ id: '3-1', share: 0.9 }, { id: '3-2', share: 0.8 }, { id: '2-3', share: 0.6 }], catalogOf: b => cat[b], math: math as unknown as MathGraph, backtrackDepth: 1 })
  it('八上因式分解：每單元 3 層節點、單元內與跨單元的先備邊都在、題型都有題目', () => {
    expect(g.nodes.filter(n => n.depth === 0).length).toBe(9)
    expect(g.nodes.some(n => n.depth === 1)).toBe(true)
    expect(g.edges.length).toBeGreaterThan(6)
    expect(g.nodes.every(n => n.items.every(k => cat[k.split('_')[0]].some(u => u.skills.some(s => s.key === k && s.n > 0))))).toBe(true)
  })
  it('新模型在相近題數下比舊做法準', () => {
    const r = simulate(g.nodes, g.edges, 150, 3, { maxItems: 20, minItems: 10, backtrack: 1 })
    expect(r.newer.scopeAccuracy).toBeGreaterThan(r.older.scopeAccuracy)
    expect(r.newer.weakRecall).toBeGreaterThan(r.older.weakRecall)
    expect(r.newer.items).toBeLessThanOrEqual(20)
  })
})

describe('檢測流程（v2）的轉換', () => {
  it('作答秒數不能比伺服器量到的還久；答錯又確定才追問', async () => {
    const { clampMs, needsFollowup } = await import('@/lib/diag-placement')
    expect(clampMs(999999, 1000, 11000)).toBe(12000)
    expect(clampMs(5000, 1000, 11000)).toBe(5000)
    expect(needsFollowup({ correct: false, confidence: 'sure', ms: 20000 })).toBe(true)
    expect(needsFollowup({ correct: false, confidence: 'sure', ms: 1000 })).toBe(false)
    expect(needsFollowup({ correct: false, confidence: 'unsure', ms: 20000 })).toBe(false)
  })
  it('診斷結果轉成教材用的能力與前置缺口', async () => {
    const { toLegacy } = await import('@/lib/diag-placement')
    const nodes = [node('A2', '1-1', 2, 0.5), node('B2', '1-2', 2, 0.5), node('P2', '7-2', 2, 0, 1)]
    const edges: DEdge[] = [{ from: 'P2', to: 'B2', w: 0.6 }]
    let m = createModel(nodes, edges, { maxItems: 10, minItems: 2, backtrack: 0 })
    m = record(m, ans('A2', true)); m = record(m, ans('B2', false)); m = record(m, ans('B2', false))
    const routing = routeByCalendar({ today: new Date(2026, 10, 25), grade: 8, semester: 1, seq: 2 })
    const r = toLegacy(summarizeDiag(m), routing, m, () => 1)
    expect(r.skills.map(s => s.status).sort()).toEqual(['ok', 'weak'])
    expect(r.gaps).toHaveLength(1)
    expect(r.gaps[0]).toMatchObject({ confirmed: false })
    expect(r.routing?.phase).toBe('PRE_EXAM')
  })
})
