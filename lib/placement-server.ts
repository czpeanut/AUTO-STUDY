import 'server-only'
import { randomBytes } from 'node:crypto'
import { anonToken, tokenHash } from '@/lib/owner'
import { db } from '@/lib/supabase-server'
import { catalogOf, loadPool } from '@/lib/pool-server'
import { assetUrl } from '@/lib/bank-sign'
import { examLabel } from '@/lib/exam-calendar'
import { routeByCalendar, type Routing } from '@/lib/exam-routing'
import { buildDiagGraph, type MathGraph } from '@/lib/diag-graph'
import { createModel, expectedMs, nextNode, record, summarizeDiag, type Confidence, type DNode } from '@/lib/diagnosis'
import { MISCONCEPTION_OPTIONS, clampMs, needsFollowup, toLegacy, type DiagState, type DItem } from '@/lib/diag-placement'
import { pickQuestion, rng, type PlacementResult, type PoolQuestion } from '@/lib/placement'
import mathGraph from '@/lib/data/diag-math.json'

// 檢測的伺服器流程（v2：混合式診斷，說明在 lib/diagnosis.ts）。
// 答案只存在 as_placements.items（伺服器讀），送到瀏覽器的題目不含答案。免登入：擁有權見 lib/owner.ts。

const COLS = 'id, student_id, anon_token_hash, subject, grade, semester, exam_seq, items, result, status, scope'
const hash = tokenHash

export class PlacementError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

export type PublicQuestion = {
  qid: string; index: number; total: number; unitTitle: string; stem: string
  options: string[]; images: string[]; optionImages: (string | null)[] | null; cite: string
  prereq: boolean; stage: 1 | 2; tier: 1 | 2 | 3
}
export type PlacementView = {
  id: string; subject: string; label: string; status: 'in_progress' | 'done'
  mode: { label: string; goal: string } | null
  progress: { answered: number; max: number }
  question: PublicQuestion | null
  result: PlacementResult | null
  claimed: boolean
}

type Row = {
  id: string; student_id: string | null; anon_token_hash: string | null; subject: string
  grade: number; semester: number; exam_seq: number; items: DiagState | { v?: undefined }; result: PlacementResult | null; status: string
  scope: { schoolId?: string | null } | null
}
const isV2 = (s: Row['items']): s is DiagState => (s as DiagState)?.v === 2

const nCache = new Map<string, number>()
function nOf(subject: string, skill: string): number {
  const key = `${subject}|${skill}`
  if (!nCache.has(key)) {
    const book = skill.split('_')[0]
    let n = 0
    for (const u of catalogOf(subject, book) ?? []) for (const k of u.skills) if (k.key === skill) n = k.n
    nCache.set(key, n)
  }
  return nCache.get(key)!
}

function poolFor(subject: string) {
  const pools = new Map<string, PoolQuestion[]>()
  return (skill: string) => {
    const b = skill.split('_')[0]
    if (!pools.has(b)) pools.set(b, loadPool(subject, b)?.questions ?? [])
    return pools.get(b)!
  }
}
const usable = (q: PoolQuestion, used: Set<string>) => !q.hold && q.kind === 'choice' && !q.groupId && !used.has(q.id) && typeof q.answer === 'number'

/** 推進：沒有待答題就出下一題；出不了題就結束 */
function advance(st: DiagState): { st: DiagState; done: boolean } {
  if (st.items.some(i => i.choice === undefined)) return { st, done: false }
  const pf = poolFor(st.subject)
  const used = new Set(st.items.map(i => i.qid))
  const remaining = (skill: string) => pf(skill).filter(q => q.skill === skill && usable(q, used)).length
  const available = (n: DNode) => n.items.some(k => remaining(k) > 0)
  const pick = nextNode(st.model, available)
  if (!pick) return { st, done: true }
  const node = st.model.nodes.find(n => n.id === pick.node)!
  const rand = rng(st.seed + st.items.length * 7919)
  // 節點底下挑一個還有題目的題型（題目多的機率高），再依層級挑難度
  const skills = node.items.filter(k => remaining(k) > 0)
  const total = skills.reduce((s, k) => s + remaining(k), 0)
  let r = rand() * total, skill = skills[0]
  for (const k of skills) { r -= remaining(k); if (r <= 0) { skill = k; break } }
  const q = pickQuestion(pf(skill), skill, used, rand, st.subject === '數學', node.tier)!
  const item: DItem = {
    qid: q.id, node: node.id, skill: q.skill, answer: q.answer as number, stage: pick.stage, reason: pick.reason,
    expectedMs: expectedMs(q.stem, q.options), issuedAt: Date.now(),
  }
  return { st: { ...st, items: [...st.items, item] }, done: false }
}

function currentQuestion(st: DiagState): PublicQuestion | null {
  const it = st.items.find(i => i.choice === undefined)
  if (!it) return null
  const q = loadPool(st.subject, it.skill.split('_')[0])?.questions.find(x => x.id === it.qid)
  const node = st.model.nodes.find(n => n.id === it.node)
  if (!q || !node) return null
  return {
    qid: q.id, index: st.items.length, total: st.model.maxItems, unitTitle: node.unitTitle, stem: q.stem, options: q.options,
    images: (q.images ?? []).map(f => assetUrl(f)),
    optionImages: q.optionImages ? q.optionImages.map(f => (f ? assetUrl(f) : null)) : null,
    cite: q.cite, prereq: it.reason === 'prereq', stage: it.stage, tier: node.tier,
  }
}

function view(row: Row): PlacementView {
  const done = row.status === 'done'
  const st = isV2(row.items) ? row.items : null
  return {
    id: row.id,
    subject: row.subject,
    label: `${examLabel(row.grade, row.semester, row.exam_seq)} · ${row.subject}`,
    status: done ? 'done' : 'in_progress',
    mode: st ? { label: st.routing.label, goal: st.routing.goal } : row.result?.routing ? { label: row.result.routing.label, goal: row.result.routing.goal } : null,
    progress: st ? { answered: st.items.filter(i => i.choice !== undefined).length, max: st.model.maxItems } : { answered: row.result?.tested ?? 0, max: row.result?.tested ?? 0 },
    question: done || !st ? null : currentQuestion(st),
    result: done ? row.result : null,
    claimed: Boolean(row.student_id),
  }
}

export async function startPlacement(input: {
  subject: string; grade: number; semester: 1 | 2; seq: number; schoolId?: string; units: { id: string; share: number }[]; basis?: string
  band?: 'A' | 'B' | 'C'; examDate?: string
}): Promise<PlacementView> {
  const book = `${input.grade}-${input.semester}`
  if (!loadPool(input.subject, book)) throw new PlacementError('這一冊目前沒有題目')
  const examDate = input.examDate ? new Date(`${input.examDate}T00:00:00+08:00`) : undefined
  const routing: Routing = routeByCalendar({ today: new Date(), grade: input.grade, semester: input.semester, seq: input.seq, examDate })
  const { nodes, edges } = buildDiagGraph({
    subject: input.subject, book, scope: input.units, catalogOf: b => catalogOf(input.subject, b),
    math: input.subject === '數學' ? (mathGraph as unknown as MathGraph) : undefined, backtrackDepth: routing.backtrackDepth,
  })
  if (!nodes.some(n => n.depth === 0)) throw new PlacementError('範圍內沒有可出的題目，請多勾幾個單元')
  const model = createModel(nodes, edges, { band: input.band ?? null, maxItems: routing.maxItems, minItems: routing.minItems, backtrack: routing.backtrackDepth })
  let st: DiagState = { v: 2, subject: input.subject, book, routing, model, items: [], seed: randomBytes(4).readUInt32LE(0) }
  st = advance(st).st
  const token = (await anonToken(true))!
  const { data, error } = await db().from('as_placements').insert({
    anon_token_hash: hash(token), subject: input.subject, grade: input.grade, semester: input.semester, exam_seq: input.seq,
    exam_date: input.examDate ?? null,
    scope: { units: input.units, schoolId: input.schoolId ?? null, basis: input.basis ?? null, band: input.band ?? null }, items: st,
  }).select(COLS).single()
  if (error) throw new PlacementError(`建立檢測失敗：${error.message}`, 500)
  return view(data as Row)
}

export async function loadOwned(id: string): Promise<Row> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new PlacementError('找不到這份檢測', 404)
  const token = await anonToken(false)
  const { data, error } = await db().from('as_placements').select(COLS).eq('id', id).maybeSingle()
  if (error) throw new PlacementError(error.message, 500)
  if (!data || !token || data.anon_token_hash !== hash(token)) throw new PlacementError('找不到這份檢測', 404)
  return data as Row
}

/** 未留資料前只給摘要：準備度、預估等級、最該先補的 3 個節點 */
function redact(v: PlacementView): PlacementView {
  if (!v.result || v.claimed) return v
  const d = v.result.diag
  const top = d ? new Set(d.priorities) : null
  return {
    ...v,
    result: {
      ...v.result,
      skills: v.result.skills.filter(s => s.status === 'weak').slice(0, 3),
      gaps: v.result.gaps.map(g => ({ ...g, name: '', unitTitle: '' })),
      ...(d ? { diag: { ...d, nodes: d.nodes.filter(n => top!.has(n.id)), deferred: d.deferred.map(() => '') } } : {}),
    },
  }
}

export async function getPlacement(id: string): Promise<PlacementView> {
  return redact(view(await loadOwned(id)))
}

export async function answerPlacement(id: string, input: { qid: string; choice: number | null; confidence: Confidence; ms: number }): Promise<{
  correct: boolean | null; answer: number; followup: readonly string[] | null; view: PlacementView
}> {
  const row = await loadOwned(id)
  if (row.status !== 'in_progress') throw new PlacementError('檢測已結束')
  if (!isV2(row.items)) throw new PlacementError('檢測方式已更新，請回首頁重新開始', 409)
  const st0 = row.items
  const idx = st0.items.findIndex(i => i.qid === input.qid && i.choice === undefined)
  if (idx < 0) throw new PlacementError('這題不是目前要作答的題目', 409)
  const item = st0.items[idx]
  const skip = input.choice == null || input.confidence === 'skip'
  const correct = skip ? null : input.choice === item.answer
  const ms = clampMs(input.ms, item.issuedAt, Date.now())
  const confidence: Confidence = skip ? 'skip' : input.confidence
  const answered: DItem = { ...item, choice: skip ? null : input.choice, confidence, ms, correct }
  let st: DiagState = {
    ...st0,
    items: st0.items.map((x, i) => (i === idx ? answered : x)),
    model: record(st0.model, { node: item.node, qid: item.qid, skill: item.skill, correct, confidence, ms, expectedMs: item.expectedMs }),
  }
  const next = advance(st)
  st = next.st
  const done = next.done
  let result: PlacementResult | null = null
  if (done) {
    const diag = summarizeDiag(st.model)
    result = toLegacy(diag, st.routing, st.model, s => nOf(st.subject, s))
  }

  const sb = db()
  const node = st.model.nodes.find(n => n.id === item.node)
  const ev = await sb.from('as_events').upsert({
    student_id: row.student_id, placement_id: id, kind: 'placement_answer', subject: st.subject, skill: item.skill,
    question_id: item.qid, correct, prereq_skill: item.reason === 'prereq' ? item.skill : null,
    payload: { v: 2, node: item.node, tier: node?.tier, stage: item.stage, reason: item.reason, choice: answered.choice, confidence, ms, expectedMs: item.expectedMs, p: Math.round(st.model.p[item.node] * 1000) / 1000 },
    dedupe_key: `placement:${id}:${item.qid}`,
  }, { onConflict: 'dedupe_key', ignoreDuplicates: true })
  if (ev.error) throw new PlacementError(ev.error.message, 500)
  const up = await sb.from('as_placements').update({
    items: st, ...(done ? { status: 'done', result, finished_at: new Date().toISOString() } : {}),
  }).eq('id', id).eq('status', 'in_progress')
  if (up.error) throw new PlacementError(up.error.message, 500)

  return {
    correct, answer: item.answer,
    followup: needsFollowup({ correct, confidence, ms }) ? MISCONCEPTION_OPTIONS : null,
    view: redact(view({ ...row, items: st, status: done ? 'done' : 'in_progress', result })),
  }
}

/** 「答錯又很確定」時學生選的想法（迷思標籤）：記在作答與事件上，不影響機率 */
export async function tagMisconception(id: string, qid: string, tag: string): Promise<void> {
  const row = await loadOwned(id)
  if (!isV2(row.items)) return
  const st = row.items
  const items = st.items.map(i => (i.qid === qid ? { ...i, misconception: tag } : i))
  const answers = st.model.answers.map(a => (a.qid === qid ? { ...a, misconception: tag } : a))
  const next: DiagState = { ...st, items, model: { ...st.model, answers } }
  let result = row.result
  if (row.status === 'done' && result?.diag) {
    const diag = summarizeDiag(next.model)
    result = toLegacy(diag, next.routing, next.model, s => nOf(st.subject, s))
  }
  const sb = db()
  const [a, b] = await Promise.all([
    sb.from('as_placements').update({ items: next, ...(result ? { result } : {}) }).eq('id', id),
    sb.from('as_events').update({ payload: { v: 2, misconception: tag } }).eq('dedupe_key', `placement:${id}:${qid}`).select('id'),
  ])
  const err = a.error ?? b.error
  if (err) throw new PlacementError(err.message, 500)
}

/** 留聯絡方式 → 建學生、綁檢測、寫熟練度（＝BKT 起始值）與前置缺口，回完整結果 */
export async function claimPlacement(id: string, input: { name?: string; phone?: string; line?: string; source?: Record<string, string> }): Promise<PlacementView> {
  const row = await loadOwned(id)
  if (row.status !== 'done' || !row.result) throw new PlacementError('檢測還沒完成')
  const sb = db()
  let studentId = row.student_id
  if (!studentId) {
    const scope = row.scope
    const ins = await sb.from('as_students').insert({
      display_name: input.name || null, grade: row.grade, school_id: scope?.schoolId ?? null,
      city: scope?.schoolId?.split('|')[0] ?? null, contact_phone: input.phone || null, contact_line: input.line || null,
      stage: 'lead', source: input.source ?? {},
    }).select('id').single()
    if (ins.error) throw new PlacementError(ins.error.message, 500)
    studentId = ins.data.id as string
    const now = new Date().toISOString()
    const diag = row.result.diag
    const st = isV2(row.items) ? row.items : null
    // 熟練度：診斷算出的節點精熟機率，寫到節點底下每個題型（之後批改用 BKT 從這裡更新）
    const stateRows = diag && st
      ? diag.nodes.filter(n => n.depth === 0 || n.asked > 0).flatMap(n => n.items.map(skill => {
        const as = st.model.answers.filter(a => a.node === n.id && a.skill === skill && a.correct !== null)
        return { student_id: studentId, skill, subject: row.subject, mastery: n.p, attempts: as.length, correct: as.filter(a => a.correct).length, last_at: now }
      }))
      : []
    const results = await Promise.all([
      sb.from('as_placements').update({ student_id: studentId }).eq('id', id),
      sb.from('as_events').update({ student_id: studentId }).eq('placement_id', id),
      stateRows.length ? sb.from('as_skill_state').upsert(stateRows, { onConflict: 'student_id,skill' }) : Promise.resolve({ error: null }),
      row.result.gaps.length
        ? sb.from('as_prereq_gaps').insert(row.result.gaps.map(g => ({
          student_id: studentId, skill: g.skill, found_in_skill: g.foundIn || null, source: 'placement',
          evidence: { placement_id: id, deferred: !g.confirmed, phase: row.result!.routing?.phase ?? null },
        })))
        : Promise.resolve({ error: null }),
    ])
    const err = results.find(r => r.error)?.error
    if (err) throw new PlacementError(err.message, 500)
  }
  return view({ ...row, student_id: studentId })
}
