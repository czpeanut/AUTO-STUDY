import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { db } from '@/lib/supabase-server'
import { catalogOf, describeSkill, loadPool } from '@/lib/pool-server'
import { assetUrl } from '@/lib/bank-sign'
import { prereqUnits } from '@/lib/prereq'
import { examLabel } from '@/lib/exam-calendar'
import {
  answer as applyAnswer, mathPrereqSkills, nextStep, pickQuestion, planTargets, rng, summarize,
  type PlacementResult, type PlacementState, type PoolQuestion,
} from '@/lib/placement'

// 檢測的伺服器流程。答案只存在 as_placements.items（伺服器讀），送到瀏覽器的題目不含答案。
// 免登入：瀏覽器帶 httpOnly cookie as_anon，資料庫只存它的雜湊。

const ANON = 'as_anon'
const COLS = 'id, student_id, anon_token_hash, subject, grade, semester, exam_seq, items, result, status, scope'
const hash = (s: string) => createHash('sha256').update(s).digest('hex')

export class PlacementError extends Error {
  constructor(message: string, public status = 400) { super(message) }
}

/** 取得（沒有就發一個）匿名代碼 */
export async function anonToken(create: boolean): Promise<string | null> {
  const jar = await cookies()
  const cur = jar.get(ANON)?.value
  if (cur || !create) return cur ?? null
  const t = randomBytes(24).toString('base64url')
  jar.set(ANON, t, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 60 * 60 * 24 * 180, path: '/' })
  return t
}

const LIMITS: Record<string, { targets: number; prereq: number }> = { 數學: { targets: 12, prereq: 3 } }
const limitOf = (subject: string) => LIMITS[subject] ?? { targets: 15, prereq: 0 }

export type PublicQuestion = {
  qid: string; index: number; total: number; unitTitle: string; stem: string
  options: string[]; images: string[]; optionImages: (string | null)[] | null; cite: string; prereq: boolean
}
export type PlacementView = {
  id: string; subject: string; label: string; status: 'in_progress' | 'done'
  progress: { answered: number; max: number }
  question: PublicQuestion | null
  result: PlacementResult | null
  claimed: boolean
}

type Row = {
  id: string; student_id: string | null; anon_token_hash: string | null; subject: string
  grade: number; semester: number; exam_seq: number; items: PlacementState; result: PlacementResult | null; status: string
  scope: { schoolId?: string | null } | null
}

function toPublic(q: PoolQuestion, st: PlacementState, role: 'target' | 'prereq'): PublicQuestion {
  const d = describeSkill(st.subject, q.skill)
  return {
    qid: q.id,
    index: st.items.length,
    total: st.maxItems,
    unitTitle: d.unitTitle,
    stem: q.stem,
    options: q.options,
    images: (q.images ?? []).map(f => assetUrl(f)),
    optionImages: q.optionImages ? q.optionImages.map(f => (f ? assetUrl(f) : null)) : null,
    cite: q.cite,
    prereq: role === 'prereq',
  }
}

/** 推進：沒有待答題就出下一題；出不了題就結束 */
function advance(st: PlacementState): { st: PlacementState; done: boolean } {
  const pool = loadPool(st.subject, st.book)
  if (!pool) throw new PlacementError('題目池不存在', 500)
  const pools = new Map<string, PoolQuestion[]>([[st.book, pool.questions]])
  const poolFor = (skill: string) => {
    const b = skill.split('_')[0]
    if (!pools.has(b)) pools.set(b, loadPool(st.subject, b)?.questions ?? [])
    return pools.get(b)!
  }
  const used = new Set(st.items.map(i => i.qid))
  const rand = rng(st.seed + st.items.length * 7919)
  const math = st.subject === '數學'
  const prereqsOf = (skill: string) => (math ? mathPrereqSkills(skill, prereqUnits, b => catalogOf('數學', b)) : [])
  const has = (skill: string) => poolFor(skill).some(q => q.skill === skill && q.kind === 'choice' && !q.groupId && !used.has(q.id))
  const step = nextStep(st, prereqsOf, has)
  if (!step) return { st, done: !st.items.some(i => i.choice === undefined) }
  const q = pickQuestion(poolFor(step.skill), step.skill, used, rand, math)!
  return {
    st: { ...st, items: [...st.items, { qid: q.id, skill: q.skill, role: step.role, parent: step.parent, answer: q.answer as number }] },
    done: false,
  }
}

function currentQuestion(st: PlacementState): PublicQuestion | null {
  const it = st.items.find(i => i.choice === undefined)
  if (!it) return null
  const book = it.skill.split('_')[0]
  const q = loadPool(st.subject, book)?.questions.find(x => x.id === it.qid)
  return q ? toPublic(q, st, it.role) : null
}

function view(row: Row): PlacementView {
  const st = row.items
  const done = row.status === 'done'
  return {
    id: row.id,
    subject: row.subject,
    label: `${examLabel(row.grade, row.semester, row.exam_seq)} · ${row.subject}`,
    status: done ? 'done' : 'in_progress',
    progress: { answered: st.items.filter(i => i.choice !== undefined).length, max: st.maxItems },
    question: done ? null : currentQuestion(st),
    result: done ? row.result : null,
    claimed: Boolean(row.student_id),
  }
}

export async function startPlacement(input: {
  subject: string; grade: number; semester: 1 | 2; seq: number; schoolId?: string; units: { id: string; share: number }[]; basis?: string
}): Promise<PlacementView> {
  const book = `${input.grade}-${input.semester}`
  const pool = loadPool(input.subject, book)
  if (!pool) throw new PlacementError('這一冊目前沒有題目')
  const lim = limitOf(input.subject)
  const targets = planTargets(book, pool.units, input.units, lim.targets)
  if (!targets.length) throw new PlacementError('範圍內沒有可出的題目，請多勾幾個單元')
  let st: PlacementState = {
    subject: input.subject, book, targets, items: [],
    maxItems: targets.length + lim.prereq, prereqBudget: lim.prereq,
    seed: randomBytes(4).readUInt32LE(0),
  }
  st = advance(st).st
  const token = (await anonToken(true))!
  const { data, error } = await db().from('as_placements').insert({
    anon_token_hash: hash(token), subject: input.subject, grade: input.grade, semester: input.semester, exam_seq: input.seq,
    scope: { units: input.units, schoolId: input.schoolId ?? null, basis: input.basis ?? null }, items: st,
  }).select(COLS).single()
  if (error) throw new PlacementError(`建立檢測失敗：${error.message}`, 500)
  return view(data as Row)
}

async function loadOwned(id: string): Promise<Row> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new PlacementError('找不到這份檢測', 404)
  const token = await anonToken(false)
  const { data, error } = await db().from('as_placements')
    .select(COLS).eq('id', id).maybeSingle()
  if (error) throw new PlacementError(error.message, 500)
  if (!data || !token || data.anon_token_hash !== hash(token)) throw new PlacementError('找不到這份檢測', 404)
  return data as Row
}

/** 未留資料前只給摘要：準備度、題數、最弱的 3 個能力名稱 */
function redact(v: PlacementView): PlacementView {
  if (!v.result || v.claimed) return v
  const weak = v.result.skills.filter(s => s.status === 'weak')
  return {
    ...v,
    result: {
      ...v.result,
      skills: weak.slice(0, 3),
      gaps: v.result.gaps.map(g => ({ ...g, name: '', unitTitle: '' })),
    },
  }
}

export async function getPlacement(id: string): Promise<PlacementView> {
  return redact(view(await loadOwned(id)))
}

export async function answerPlacement(id: string, qid: string, choice: number): Promise<{ correct: boolean; answer: number; view: PlacementView }> {
  const row = await loadOwned(id)
  if (row.status !== 'in_progress') throw new PlacementError('檢測已結束')
  const item = row.items.items.find(i => i.qid === qid && i.choice === undefined)
  if (!item) throw new PlacementError('這題不是目前要作答的題目', 409)
  let st = applyAnswer(row.items, qid, choice)
  const correct = choice === item.answer
  const next = advance(st)
  st = next.st
  const done = next.done
  const result = done ? summarize(st, s => describeSkill(st.subject, s)) : null

  const sb = db()
  const ev = await sb.from('as_events').upsert({
    student_id: row.student_id, placement_id: id, kind: 'placement_answer', subject: st.subject, skill: item.skill,
    question_id: qid, correct, prereq_skill: item.role === 'prereq' ? item.skill : null,
    payload: { role: item.role, parent: item.parent ?? null, choice }, dedupe_key: `placement:${id}:${qid}`,
  }, { onConflict: 'dedupe_key', ignoreDuplicates: true })
  if (ev.error) throw new PlacementError(ev.error.message, 500)
  const up = await sb.from('as_placements').update({
    items: st, ...(done ? { status: 'done', result, finished_at: new Date().toISOString() } : {}),
  }).eq('id', id).eq('status', 'in_progress')
  if (up.error) throw new PlacementError(up.error.message, 500)

  return { correct, answer: item.answer, view: redact(view({ ...row, items: st, status: done ? 'done' : 'in_progress', result })) }
}

/** 留聯絡方式 → 建學生、綁檢測、寫熟練度與前置缺口，回完整結果 */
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
    const st = row.items
    const now = new Date().toISOString()
    const results = await Promise.all([
      sb.from('as_placements').update({ student_id: studentId }).eq('id', id),
      sb.from('as_events').update({ student_id: studentId }).eq('placement_id', id),
      sb.from('as_skill_state').upsert(
        st.items.filter(i => i.choice !== undefined).map(i => ({
          student_id: studentId, skill: i.skill, subject: st.subject,
          mastery: i.correct ? 0.7 : 0.2, attempts: 1, correct: i.correct ? 1 : 0, last_at: now,
        })), { onConflict: 'student_id,skill' }),
      row.result.gaps.length
        ? sb.from('as_prereq_gaps').insert(row.result.gaps.map(g => ({
          student_id: studentId, skill: g.skill, found_in_skill: g.foundIn, source: 'placement', evidence: { placement_id: id },
        })))
        : Promise.resolve({ error: null }),
    ])
    const err = results.find(r => r.error)?.error
    if (err) throw new PlacementError(err.message, 500)
  }
  return view({ ...row, student_id: studentId })
}
