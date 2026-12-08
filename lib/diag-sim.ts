// 診斷模型的模擬驗證（純函式）：產生「已知會哪些觀念」的虛擬學生，跑新舊檢測，量診斷準確率與題數。
// 虛擬學生遵守先備結構（先備不會，後面的就不會），作答依 DINA（失誤率、猜對率）＋信心度＋偶爾秒猜。
// 舊檢測：每個單元挑最常考的題型各一題，答錯追一題前置（lib/placement.ts 的做法）。

import { createModel, nextNode, record, summarizeDiag, RAPID_GUESS_MS, type Answer, type Confidence, type DEdge, type DNode } from './diagnosis'
import { rng } from './placement'

export type SimStudent = { truth: Record<string, boolean>; ability: number }
export type SimMetrics = { accuracy: number; scopeAccuracy: number; weakRecall: number; items: number }

/** 依能力與先備結構產生一位虛擬學生 */
export function makeStudent(nodes: DNode[], edges: DEdge[], rand: () => number): SimStudent {
  const ability = rand()                                   // 0–1
  const truth: Record<string, boolean> = {}
  const order = [...nodes].sort((a, b) => b.depth - a.depth || a.book.localeCompare(b.book) || a.unit.localeCompare(b.unit, 'en', { numeric: true }) || a.tier - b.tier)
  for (const n of order) {
    const base = ability * 1.25 - (n.tier - 2) * 0.15 + (n.depth > 0 ? 0.1 : 0)
    let ok = rand() < Math.min(0.97, Math.max(0.03, base))
    for (const e of edges) if (e.to === n.id && e.w >= 0.6 && truth[e.from] === false && rand() < 0.85) ok = false
    truth[n.id] = ok
  }
  return { truth, ability }
}

/** 虛擬學生作答一題 */
export function simAnswer(st: SimStudent, node: DNode, rand: () => number, slip = 0.1, guess = 0.25): Omit<Answer, 'qid' | 'skill'> {
  const knows = st.truth[node.id]
  const expectedMs = 40000
  if (!knows && rand() < 0.12) return { node: node.id, correct: null, confidence: 'skip', ms: 8000, expectedMs }
  if (rand() < 0.04) return { node: node.id, correct: rand() < guess, confidence: 'unsure', ms: 1500, expectedMs }   // 秒猜
  const correct = knows ? rand() > slip : rand() < guess
  let confidence: Confidence
  if (knows) confidence = rand() < 0.85 ? 'sure' : 'unsure'
  else if (correct) confidence = rand() < 0.75 ? 'unsure' : 'sure'
  else confidence = rand() < 0.3 ? 'sure' : 'unsure'
  const ms = Math.max(RAPID_GUESS_MS + 500, expectedMs * (knows ? 0.6 + rand() * 0.8 : 0.8 + rand() * 1.5))
  return { node: node.id, correct, confidence, ms, expectedMs }
}

function score(nodes: DNode[], truth: Record<string, boolean>, pred: (n: DNode) => number): Omit<SimMetrics, 'items'> {
  const judge = (ns: DNode[]) => ns.length ? ns.filter(n => (pred(n) >= 0.5) === truth[n.id]).length / ns.length : 1
  const scope = nodes.filter(n => n.depth === 0)
  const weak = scope.filter(n => !truth[n.id])
  return {
    accuracy: judge(nodes),
    scopeAccuracy: judge(scope),
    weakRecall: weak.length ? weak.filter(n => pred(n) < 0.5).length / weak.length : 1,
  }
}

/** 新模型跑一位學生 */
export function runNew(nodes: DNode[], edges: DEdge[], st: SimStudent, rand: () => number, opts: { maxItems: number; minItems: number; backtrack: number; noKst?: boolean; noConfidence?: boolean } = { maxItems: 20, minItems: 10, backtrack: 1 }): SimMetrics {
  let m = createModel(nodes, opts.noKst ? [] : edges, { maxItems: opts.maxItems, minItems: opts.minItems, backtrack: opts.backtrack, params: { slip: 0.1, guess: 0.25, useConfidence: !opts.noConfidence } })
  for (let i = 0; i < opts.maxItems; i++) {
    const pick = nextNode(m, () => true)
    if (!pick) break
    const node = nodes.find(n => n.id === pick.node)!
    m = record(m, { ...simAnswer(st, node, rand), qid: `q${i}`, skill: node.items[0] })
  }
  const r = summarizeDiag(m)
  const p = new Map(r.nodes.map(n => [n.id, n.p]))
  return { ...score(nodes, st.truth, n => p.get(n.id) ?? 0.5), items: m.answers.length }
}

/**
 * 舊做法（lib/placement.ts 的 planTargets）：依出題率輪流挑各單元最常考的題型，最多 12 個目標，每個一題；
 * 答錯追一題前置（最多 3 題）。推論：考過的節點照對錯；同單元沒考到的層跟著該單元考過的多數；
 * 完全沒考到的當作 50%（猜）。
 */
export function runOld(nodes: DNode[], edges: DEdge[], st: SimStudent, rand: () => number): SimMetrics {
  const units = new Map<string, DNode[]>()
  for (const n of nodes) if (n.depth === 0) units.set(`${n.book}:${n.unit}`, [...(units.get(`${n.book}:${n.unit}`) ?? []), n])
  const queues = [...units.values()].map(ns => [...ns].sort((a, b) => b.items.length - a.items.length || a.tier - b.tier))
  const targets: DNode[] = []
  for (let r = 0; targets.length < 12; r++) {
    let added = false
    for (const q of queues) if (q[r] && targets.length < 12) { targets.push(q[r]); added = true }
    if (!added) break
  }
  const res = new Map<string, boolean>()
  let items = 0, pre = 0
  for (const t of targets) {
    const a = simAnswer(st, t, rand); items++
    res.set(t.id, a.correct === true)
    if (a.correct !== true && pre < 3) {
      const e = edges.find(x => x.to === nodes.filter(n => n.book === t.book && n.unit === t.unit).sort((p, q) => p.tier - q.tier)[0]?.id && nodes.find(n => n.id === x.from)?.depth === 1)
      const pn = e && nodes.find(n => n.id === e.from)
      if (pn) { const b = simAnswer(st, pn, rand); items++; pre++; res.set(pn.id, b.correct === true) }
    }
  }
  const pred = (n: DNode) => {
    if (res.has(n.id)) return res.get(n.id) ? 1 : 0
    const same = nodes.filter(x => x.book === n.book && x.unit === n.unit && res.has(x.id))
    if (same.length) return same.filter(x => res.get(x.id)).length / same.length >= 0.5 ? 1 : 0
    return 0.5 + (rand() - 0.5) * 0.01
  }
  return { ...score(nodes, st.truth, pred), items }
}

export function simulate(nodes: DNode[], edges: DEdge[], students: number, seed = 1, opts: { maxItems: number; minItems: number; backtrack: number; noKst?: boolean; noConfidence?: boolean } = { maxItems: 20, minItems: 10, backtrack: 1 }) {
  const rand = rng(seed)
  const acc = { newer: [] as SimMetrics[], older: [] as SimMetrics[] }
  for (let i = 0; i < students; i++) {
    const st = makeStudent(nodes, edges, rand)
    acc.newer.push(runNew(nodes, edges, st, rand, opts))
    acc.older.push(runOld(nodes, edges, st, rand))
  }
  const avg = (xs: SimMetrics[], k: keyof SimMetrics) => Math.round((xs.reduce((s, x) => s + x[k], 0) / xs.length) * 1000) / 1000
  const agg = (xs: SimMetrics[]) => ({ accuracy: avg(xs, 'accuracy'), scopeAccuracy: avg(xs, 'scopeAccuracy'), weakRecall: avg(xs, 'weakRecall'), items: avg(xs, 'items') })
  return { students, nodes: nodes.length, scopeNodes: nodes.filter(n => n.depth === 0).length, newer: agg(acc.newer), older: agg(acc.older) }
}
