// 弱點檢測引擎（純函式）：段考範圍 → 檢測目標能力 → 逐題自適應 → 結果（弱點、前置缺口、準備度）
//
// 做法：
// 1. 目標能力：範圍內每個單元輪流挑「題庫題數最多」的能力（＝最常考的題型），單元依出題率排序，最多 maxTargets 個。
// 2. 每個目標能力出一題標準題（數學挑難度 2，其他科不分難度）。
// 3. 答錯 → 往前追一層：出一題前置能力的題目（數學用 lib/prereq.ts；其他科目前沒有前置對照，BACKLOG A3）。
//    前置也答錯 → 記成前置缺口。追溯題數有上限 prereqBudget。
// 4. 準備度：各目標能力依權重（出題率 × 題型占比）加總，答對 1、答錯 0、沒測到 0.5。

import type { DiagResult } from './diagnosis'
import type { Routing } from './exam-routing'

export type SkillInfo = { key: string; type: string; name: string; desc: string; n: number }
export type CatalogUnit = { id: string; title: string; chapter: string; skills: SkillInfo[] }
export type PoolQuestion = {
  id: string; skill: string; unit: string; kind: 'choice' | 'fill' | 'calc'
  difficulty: number | null; stem: string; options: string[]; answer: number | string[]
  answerStatus: 'verified' | 'ai_generated'; cite: string
  images?: string[]; optionImages?: (string | null)[]; groupId?: string
  hold?: boolean           // 答案待查（data/overlay/hold.json）：不再抽到
}

export type Target = { skill: string; book: string; unit: string; unitTitle: string; name: string; weight: number }
export type ItemRole = 'target' | 'prereq'
export type Item = {
  qid: string; skill: string; role: ItemRole
  parent?: string          // 前置題：是從哪個目標能力追過來的
  answer: number           // 正解選項（只在伺服器）
  choice?: number          // 學生選的；undefined = 還沒作答
  correct?: boolean
}
export type PlacementState = {
  subject: string
  book: string
  targets: Target[]
  items: Item[]
  maxItems: number
  prereqBudget: number
  seed: number
}

export type SkillResult = Target & { status: 'ok' | 'weak' | 'untested'; qid?: string }
export type GapResult = { skill: string; book: string; unit: string; unitTitle: string; name: string; foundIn: string; confirmed: boolean }
export type PlacementResult = {
  readiness: number                       // 0–100
  tested: number
  correct: number
  skills: SkillResult[]                   // 依權重排序
  gaps: GapResult[]                       // 前置缺口（前置題答錯＝confirmed）
  diag?: DiagResult                       // v2 混合式診斷的完整結果（lib/diagnosis.ts）
  routing?: Routing                       // v2 時間軸路由
}

const skillBook = (skill: string) => skill.split('_')[0]
const skillUnit = (skill: string) => skill.slice(skill.indexOf('_') + 1, skill.lastIndexOf(':'))

/** 決定要檢測哪些能力（依出題率輪流挑各單元最常考的題型） */
export function planTargets(book: string, units: CatalogUnit[], scope: { id: string; share: number }[], maxTargets: number): Target[] {
  const byId = new Map(units.map(u => [u.id, u]))
  const queues = scope
    .filter(s => byId.has(s.id))
    .sort((a, b) => b.share - a.share)
    .map(s => {
      const u = byId.get(s.id)!
      const skills = u.skills.filter(k => k.n > 0)
      const real = skills.filter(k => k.type !== 'OTHER')
      const list = (real.length ? real : skills).slice().sort((a, b) => b.n - a.n)
      const total = list.reduce((n, k) => n + k.n, 0) || 1
      return list.map(k => ({ skill: k.key, book, unit: u.id, unitTitle: u.title, name: k.name, weight: s.share * (k.n / total) }))
    })
    .filter(q => q.length)
  const out: Target[] = []
  for (let round = 0; out.length < maxTargets; round++) {
    let added = false
    for (const q of queues) {
      if (q[round] && out.length < maxTargets) { out.push(q[round]); added = true }
    }
    if (!added) break
  }
  return out
}

/** 小型決定性亂數（同一份檢測重整頁面出一樣的題） */
export function rng(seed: number) {
  let s = seed >>> 0 || 1
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296 }
}

/** 挑一題：單選、不是題組、沒出過；數學偏好難度 target（預設 2），原卷答案優先 */
export function pickQuestion(pool: PoolQuestion[], skill: string, used: Set<string>, rand: () => number, math: boolean, target = 2): PoolQuestion | null {
  const cands = pool.filter(q => q.skill === skill && !q.hold && q.kind === 'choice' && !q.groupId && !used.has(q.id) && typeof q.answer === 'number')
  if (!cands.length) return null
  const score = (q: PoolQuestion) => (math ? Math.abs((q.difficulty ?? 2) - target) * 2 : 0) + (q.answerStatus === 'verified' ? 0 : 0.5)
  const best = Math.min(...cands.map(score))
  const top = cands.filter(q => score(q) === best)
  return top[Math.floor(rand() * top.length)]
}

export type NextStep = { skill: string; role: ItemRole; parent?: string } | null

/**
 * 下一題要測哪個能力。
 * @param prereqsOf 某目標能力的前置能力（近的在前）；沒有就回空陣列
 * @param hasQuestion 這個能力還有沒有題目可出
 */
export function nextStep(st: PlacementState, prereqsOf: (skill: string) => string[], hasQuestion: (skill: string) => boolean): NextStep {
  if (st.items.some(i => i.choice === undefined)) return null       // 還有題目沒答
  if (st.items.length >= st.maxItems) return null
  const tested = new Set(st.items.map(i => i.skill))
  const last = st.items[st.items.length - 1]
  const used = st.items.filter(i => i.role === 'prereq').length
  // 目標題答錯 → 追一題前置
  if (last && last.role === 'target' && last.correct === false && used < st.prereqBudget) {
    const p = prereqsOf(last.skill).find(s => !tested.has(s) && hasQuestion(s))
    if (p) return { skill: p, role: 'prereq', parent: last.skill }
  }
  const t = st.targets.find(t => !tested.has(t.skill) && hasQuestion(t.skill))
  return t ? { skill: t.skill, role: 'target' } : null
}

/** 作答：回傳新狀態（不改原物件） */
export function answer(st: PlacementState, qid: string, choice: number): PlacementState {
  const idx = st.items.findIndex(i => i.qid === qid && i.choice === undefined)
  if (idx < 0) throw new Error('這題不是目前要作答的題目')
  const items = st.items.slice()
  items[idx] = { ...items[idx], choice, correct: choice === items[idx].answer }
  return { ...st, items }
}

/** 數學前置能力：前置單元裡題庫題數最多的題型 */
export function mathPrereqSkills(
  skill: string,
  prereqUnits: (book: string, unit: string) => { book: string; unit: string }[],
  catalogOf: (book: string) => CatalogUnit[] | undefined,
): string[] {
  const out: string[] = []
  for (const r of prereqUnits(skillBook(skill), skillUnit(skill))) {
    const u = catalogOf(r.book)?.find(x => x.id === r.unit)
    const best = u?.skills.filter(k => k.n > 0 && k.type !== 'OTHER').sort((a, b) => b.n - a.n)[0]
    if (best) out.push(best.key)
  }
  return out
}

export function summarize(st: PlacementState, describe: (skill: string) => { unitTitle: string; name: string }): PlacementResult {
  const answered = st.items.filter(i => i.choice !== undefined)
  const bySkill = new Map(answered.map(i => [i.skill, i]))
  const skills: SkillResult[] = st.targets.map(t => {
    const it = bySkill.get(t.skill)
    const status: SkillResult['status'] = !it ? 'untested' : it.correct ? 'ok' : 'weak'
    return { ...t, status, qid: it?.qid }
  }).sort((a, b) => b.weight - a.weight)
  const totalW = skills.reduce((n, s) => n + s.weight, 0) || 1
  const got = skills.reduce((n, s) => n + s.weight * (s.status === 'ok' ? 1 : s.status === 'untested' ? 0.5 : 0), 0)
  const gaps: GapResult[] = answered.filter(i => i.role === 'prereq' && i.correct === false).map(i => ({
    skill: i.skill, book: skillBook(i.skill), unit: skillUnit(i.skill), ...describe(i.skill), foundIn: i.parent ?? '', confirmed: true,
  }))
  return {
    readiness: Math.round((got / totalW) * 100),
    tested: answered.filter(i => i.role === 'target').length,
    correct: answered.filter(i => i.role === 'target' && i.correct).length,
    skills,
    gaps,
  }
}
