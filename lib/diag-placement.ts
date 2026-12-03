// 檢測（v2，混合式診斷）的狀態與結果轉換（純函式）。
// 診斷以「節點」為單位；專屬教材、推薦、前置缺口仍以「能力（題型）」為單位，
// 所以結果同時保留診斷結果（diag）與轉換後的舊格式（skills／gaps）。

import type { Answer, Confidence, DiagModel, DiagResult, DNode } from './diagnosis'
import type { Routing } from './exam-routing'
import type { GapResult, PlacementResult, SkillResult } from './placement'

export type DItem = {
  qid: string
  node: string
  skill: string
  answer: number                 // 正解（只在伺服器）
  stage: 1 | 2
  reason: 'anchor' | 'scope' | 'prereq'
  expectedMs: number
  issuedAt: number               // 伺服器出題時間（核對作答秒數）
  choice?: number | null         // undefined＝還沒答；null＝跳過
  confidence?: Confidence
  ms?: number
  correct?: boolean | null
  misconception?: string
}

export type DiagState = { v: 2; subject: string; book: string; routing: Routing; model: DiagModel; items: DItem[]; seed: number }

export const MISCONCEPTION_OPTIONS = ['計算或正負號算錯', '公式／定義記錯', '題目看錯、漏看條件', '以為是另一種題型', '其他'] as const

/** 作答秒數：用瀏覽器量的，但不可能比伺服器出題到收到答案還久 */
export function clampMs(clientMs: number, issuedAt: number, now: number): number {
  const server = Math.max(0, now - issuedAt)
  return Math.round(Math.max(0, Math.min(clientMs, server + 2000, 15 * 60000)))
}

/** 答錯又很確定（不是秒猜）→ 問「你是怎麼想的」 */
export const needsFollowup = (a: Pick<Answer, 'correct' | 'confidence' | 'ms'>) => a.correct === false && a.confidence === 'sure' && a.ms >= 3000

/** 節點的代表能力：題庫題數最多的題型 */
export function representative(node: DNode, nOf: (skill: string) => number): string {
  return [...node.items].sort((a, b) => nOf(b) - nOf(a))[0]
}

/** 診斷結果 → 舊格式（專屬教材、前置缺口用） */
export function toLegacy(diag: DiagResult, routing: Routing, model: DiagModel, nOf: (skill: string) => number): PlacementResult {
  const rep = new Map(diag.nodes.map(n => [n.id, representative(n, nOf)]))
  const skills: SkillResult[] = diag.nodes.filter(n => n.depth === 0).map(n => ({
    skill: rep.get(n.id)!, book: n.book, unit: n.unit, unitTitle: n.unitTitle, name: n.name, weight: n.weight,
    status: n.state === 'mastered' ? 'ok' : n.asked === 0 && n.state === 'untested' ? 'untested' : 'weak',
  }))
  const dependents = (id: string) => model.edges.filter(e => e.from === id).map(e => e.to)
  // 確認的前置缺口：考過、而且不會；考後清單另外標 deferred
  const gaps: GapResult[] = diag.nodes.filter(n => n.depth > 0 && ((n.asked > 0 && n.p < 0.45) || diag.deferred.includes(n.id))).map(n => {
    const dep = dependents(n.id).map(d => diag.nodes.find(x => x.id === d)).find(x => x && x.p < 0.45)
    return {
      skill: rep.get(n.id)!, book: n.book, unit: n.unit, unitTitle: n.unitTitle, name: n.name,
      foundIn: dep ? rep.get(dep.id)! : '', confirmed: n.asked > 0 && !diag.deferred.includes(n.id),
    }
  })
  const scopeAnswers = model.answers.filter(a => diag.nodes.find(n => n.id === a.node)?.depth === 0)
  return {
    readiness: diag.readiness,
    tested: scopeAnswers.length,
    correct: scopeAnswers.filter(a => a.correct).length,
    skills: skills.sort((a, b) => b.weight - a.weight),
    gaps,
    diag,
    routing,
  }
}
