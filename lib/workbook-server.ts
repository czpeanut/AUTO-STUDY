import 'server-only'
import { db } from '@/lib/supabase-server'
import { ownedStudentIds } from '@/lib/owner'
import { isAdmin } from '@/lib/admin'
import { catalogOf, findSkill, loadPool } from '@/lib/pool-server'
import { loadOwned, PlacementError } from '@/lib/placement-server'
import { assetUrl, sign as hmac } from '@/lib/bank-sign'
import { BOOK_NAME, examLabel } from '@/lib/exam-calendar'
import { generateWithRetry } from '@/lib/gemini'
import { safeJsonParse } from '@/lib/json'
import { protectLatexInJson } from '@/lib/mathify'
import { markSegments } from '@/lib/segments'
import { freshCache, questionFp } from '@/lib/question-fp'
import { prereqUnits } from '@/lib/prereq'
import { VISUAL_SPEC, plainCard } from '@/lib/concept'
import { cleanGuide, cleanLesson, cleanWorked, fixLesson, fixWorked, type Lesson } from '@/lib/lesson'
import { pickQuestion, rng, type PoolQuestion } from '@/lib/placement'
import { recommend } from '@/lib/grading'
import {
  LETTERS, defaultGuide, planSections, publicSections, validLayout, workbookCode,
  type Layout, type Section, type StepGuide, type WbQuestion, type WorkedStep,
} from '@/lib/workbook'

// 專屬教材（伺服器端）：從檢測結果組教材 → 列印前用 AI 準備講解、例題詳解、分段步驟（有快取）→ 存版面。
// 答案只在伺服器；送到瀏覽器的版本由 publicSections 拿掉。

export const AI_MODEL = (process.env.AS_GEMINI_MODEL ?? '').trim() || 'gemini-3.7-flash'
const hasAI = () => Boolean(process.env.GEMINI_API_KEY)

type Target = { code: string; label: string; placementId: string; book: string; grade: number; semester: number; seq: number; deferPrereq?: boolean }
export type Row = {
  id: string; student_id: string; round: number; subject: string; target: Target; delivery: 'self_print' | 'mail'
  sections: Section[]; layout: Layout | Record<string, never>; status: string; created_at: string
}
const COLS = 'id, student_id, round, subject, target, delivery, sections, layout, status, created_at'

function toWb(q: PoolQuestion): WbQuestion {
  return {
    qid: q.id, stem: q.stem, options: q.options, cite: q.cite, difficulty: q.difficulty, answer: q.answer as number,
    ...(q.images ? { images: q.images } : {}), ...(q.optionImages ? { optionImages: q.optionImages } : {}),
  }
}

/** 從一份已留資料的檢測產生教材 */
export async function createWorkbook(placementId: string, delivery: 'self_print' | 'mail'): Promise<{ id: string }> {
  const p = await loadOwned(placementId)
  if (p.status !== 'done' || !p.result) throw new PlacementError('檢測還沒完成')
  if (!p.student_id) throw new PlacementError('請先留聯絡方式')
  const sb = db()
  const subject = p.subject
  const book = `${p.grade}-${p.semester}`

  const [gaps, events, existing] = await Promise.all([
    sb.from('as_prereq_gaps').select('skill, found_in_skill').eq('student_id', p.student_id).eq('status', 'open'),
    sb.from('as_events').select('question_id').eq('student_id', p.student_id).not('question_id', 'is', null),
    sb.from('as_workbooks').select('id', { count: 'exact', head: true }).eq('student_id', p.student_id).eq('subject', subject),
  ])
  // 考前衝刺（不回溯）：舊章節缺口全部留到考後，這份只練範圍內
  const noBacktrack = p.result.routing?.backtrackDepth === 0
  const planned = planSections({
    skills: p.result.skills,
    gaps: noBacktrack ? [] : p.result.gaps,
    openGaps: noBacktrack ? [] : (gaps.data ?? []).map(g => ({ skill: g.skill as string, foundIn: (g.found_in_skill as string | null) ?? null })),
    describe: s => findSkill(subject, s),
  })
  const used = new Set((events.data ?? []).map(e => e.question_id as string))
  const rand = rng(Date.now() % 2147483647)
  const math = subject === '數學'
  const sections: Section[] = []
  for (const s of planned) {
    const pool = loadPool(subject, s.book)?.questions ?? []
    const key = pickQuestion(pool, s.skill, used, rand, math, s.kind === 'prereq' ? 1 : 2)
    if (!key) continue
    used.add(key.id)
    const ex = pickQuestion(pool, s.skill, used, rand, math, 1)
    if (ex) used.add(ex.id)
    sections.push({
      ...s, no: sections.length + 1,
      example: ex ? toWb(ex) : undefined,
      key: { ...toWb(key), no: sections.length + 1, guide: defaultGuide(key.difficulty) },
    })
  }
  if (!sections.length) throw new PlacementError('範圍內沒有可用的題目')

  const target: Target = {
    code: workbookCode(), label: examLabel(p.grade, p.semester, p.exam_seq), placementId, book,
    grade: p.grade, semester: p.semester, seq: p.exam_seq, ...(noBacktrack ? { deferPrereq: true } : {}),
  }
  const ins = await sb.from('as_workbooks').insert({
    student_id: p.student_id, round: (existing.count ?? 0) + 1, subject, target, delivery, sections, status: 'draft',
  }).select('id').single()
  if (ins.error) throw new PlacementError(ins.error.message, 500)
  const wbId = ins.data.id as string
  // 新教材取代舊教材：舊的「下一步」全部收掉，再給這份的第一批（寫第 1、2 節），批改後再更新
  await sb.from('as_recommendations').update({ status: 'dismissed' }).eq('student_id', p.student_id).eq('status', 'active')
  const recs = recommend(sections, wbId, { deferPrereq: noBacktrack })
  if (recs.length) await sb.from('as_recommendations').insert(recs.map(r => ({ student_id: p.student_id, ...r })))
  const preSkills = sections.filter(s => s.kind === 'prereq').map(s => s.skill)
  if (preSkills.length) {
    await sb.from('as_prereq_gaps').update({ status: 'scheduled', scheduled_workbook_id: wbId })
      .eq('student_id', p.student_id).eq('status', 'open').in('skill', preSkills)
  }
  return { id: wbId }
}

export async function loadWorkbook(id: string): Promise<Row> {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new PlacementError('找不到這份教材', 404)
  const [owned, admin] = await Promise.all([ownedStudentIds(), isAdmin()])
  const { data, error } = await db().from('as_workbooks').select(COLS).eq('id', id).maybeSingle()
  if (error) throw new PlacementError(error.message, 500)
  // 館方（寄送清單）可以看與列印所有教材
  if (!data || (!admin && !owned.includes(data.student_id as string))) throw new PlacementError('找不到這份教材', 404)
  return data as Row
}

export type NextStep = { id: string; kind: string; reason: string; target: Record<string, unknown> }
export type WorkbookView = {
  id: string; code: string; title: string; label: string; subject: string; round: number; name: string
  delivery: 'self_print' | 'mail'; status: string; hasLayout: boolean; prepared: number
  sections: ReturnType<typeof publicSections>
  next: NextStep[]
  feed: string            // Realtime 頻道名稱（批改完伺服器送 refresh）
}

/** 能力 → 「七上 分數的四則運算」 */
export function skillLabel(subject: string, skill: string | null): string | null {
  if (!skill) return null
  const [book] = skill.split('_')
  return `${BOOK_NAME[book] ?? book} ${(findSkill(subject, skill)?.unitTitle ?? '').slice(0, 10)}`.trim()
}

/** 學生專屬的 Realtime 頻道名稱（不可猜；內容只有「重新整理」通知，資料仍要經 API 取） */
export const feedTopic = (studentId: string) => `as-feed-${hmac('feed', studentId).slice(0, 24)}`

export async function getWorkbook(id: string): Promise<WorkbookView> {
  const w = await loadWorkbook(id)
  const [{ data: st }, { data: recs }] = await Promise.all([
    db().from('as_students').select('display_name').eq('id', w.student_id).maybeSingle(),
    db().from('as_recommendations').select('id, kind, reason, target').eq('student_id', w.student_id).eq('status', 'active')
      .contains('target', { workbookId: w.id }).order('priority', { ascending: false }).limit(6),
  ])
  const sign = (q: { images?: string[]; optionImages?: (string | null)[] }) => ({
    ...(q.images ? { images: q.images.map(f => assetUrl(f)) } : {}),
    ...(q.optionImages ? { optionImages: q.optionImages.map(f => (f ? assetUrl(f) : null)) } : {}),
  })
  const prereqLabel = (skill: string | null) => skillLabel(w.subject, skill)
  const sections = publicSections(w.sections).map(s => ({
    ...s,
    // 舊教材存的講解也在讀出時修補（式子被截斷、格子缺 $）
    ...(s.lesson ? (({ card, pitfalls }) => ({ lesson: card, pitfalls }))(fixLesson({ card: s.lesson, pitfalls: s.pitfalls ?? [] })) : {}),
    example: s.example ? { ...s.example, ...sign(s.example) } : undefined,
    key: { ...s.key, ...sign(s.key), guide: s.key.guide.map(g => ({ ...g, prereqLabel: prereqLabel(g.prereq) })) },
  }))
  return {
    id: w.id, code: w.target.code, label: w.target.label, subject: w.subject, round: w.round,
    title: `${w.target.label} · ${w.subject}專屬教材`, name: (st?.display_name as string | null) || '同學',
    delivery: w.delivery, status: w.status, hasLayout: Boolean((w.layout as Layout).pages?.length),
    prepared: w.sections.filter(s => s.prepared).length, sections,
    next: (recs ?? []) as NextStep[],
    feed: feedTopic(w.student_id),
  }
}

// ── 列印前準備：觀念講解（依能力快取 as_concept_cards）、例題詳解與分段步驟（依題目快取 as_solutions） ──
const PER_CALL = 6
const BATCH = 3

type Cached = { fp?: string; worked?: WorkedStep[]; guide?: StepGuide[] }

/** 數學前置候選：這一節單元的前置單元裡的題型（AI 只能從這裡挑，給 P 代號） */
function prereqCandidates(subject: string, sections: Section[]) {
  const table = new Map<string, { id: string; label: string }>()   // skill → { id, label }
  const bySection = new Map<number, string[]>()
  if (subject !== '數學') return { table, bySection }
  for (const s of sections) {
    const ids: string[] = []
    for (const u of prereqUnits(s.book, s.unit)) {
      const unit = catalogOf(subject, u.book)?.find(x => x.id === u.unit)
      for (const k of unit?.skills ?? []) {
        if (k.type === 'OTHER' || k.n === 0) continue
        if (!table.has(k.key)) table.set(k.key, { id: `P${table.size + 1}`, label: `${BOOK_NAME[u.book] ?? u.book} ${u.unit} ${unit!.title}／${k.name}` })
        ids.push(table.get(k.key)!.id)
      }
    }
    bySection.set(s.no, ids)
  }
  return { table, bySection }
}

const optText = (q: WbQuestion) => q.options.map((o, i) => `(${LETTERS[i]})${o}`).join(' ')

async function aiBatch(subject: string, secs: Section[], needLesson: Set<string>, needWorked: Set<number>, needGuide: Set<number>) {
  const { table, bySection } = prereqCandidates(subject, secs)
  const prompt = `你是台灣國中${subject}名師，要替學生的紙本專屬教材寫內容，品質要像市售自修書：精準、簡潔、步驟清楚。數學式一律用 $…$（LaTeX）；線段長度寫 $\\overline{AB}$。

每一節輸出：
A. lesson（只有標「要講解」的節才寫）：這個題型的核心觀念，盡量圖形化
   - card.title：觀念名稱 ≤12 字；card.formula：關鍵公式或規則（LaTeX，不加 $），沒有可省略
   - card.points：2–3 條重點，每條 ≤28 字；講觀念，不要解本節的題目
   - card.${VISUAL_SPEC.replace(/\n/g, '\n     ')}
   - 圖解用一般化的例子，數值要正確一致
   - pitfalls：1–2 條學生最常犯的錯，每條 ≤28 字
B. worked（只有標「要例題詳解」的節才寫）：解「例題」，2–5 步，每步 text ≤80 字（含算式）、why ≤12 字說明這一步在做什麼；answer＝你算出的選項字母。務必驗算。
C. guide（只有標「要分段步驟」的節才寫）：「關鍵題」作答欄每一列的標題，2–4 步，每個 4–12 字，依解法拆、不可寫出答案。
   每一步如果要用到「以前單元」的觀念，prereq 填候選代號（只能從該節的候選清單挑），用本單元觀念就填 null。

只輸出 JSON：{"sections":[{"no":1,"lesson":{"card":{"title":"…","formula":"…","points":["…"],"visual":{…}},"pitfalls":["…"]},"worked":{"steps":[{"text":"…","why":"…"}],"answer":"B"},"guide":[{"label":"…","prereq":"P2"}]}]}

${secs.map(s => `第${s.no}節｜${[needLesson.has(s.skill) && '要講解', needWorked.has(s.no) && '要例題詳解', needGuide.has(s.no) && '要分段步驟'].filter(Boolean).join('、')}
  單元：${s.unit} ${s.unitTitle}｜題型：${s.name}（${s.desc.slice(0, 80)}）
  ${s.example && needWorked.has(s.no) ? `例題：${s.example.stem.slice(0, 400)}｜選項：${optText(s.example)}` : ''}
  ${needGuide.has(s.no) ? `關鍵題：${s.key.stem.slice(0, 400)}｜選項：${optText(s.key)}｜候選前置：${(bySection.get(s.no) ?? []).join(',') || '無'}` : ''}`).join('\n')}

候選前置：
${Array.from(table.values()).map(c => `${c.id}＝${c.label}`).join('\n') || '（無）'}`
  const raw = await generateWithRetry([prompt], {
    model: AI_MODEL, timeoutMs: 50000, totalBudgetMs: 55000, thinkingBudget: 2048,
    generationConfig: { responseMimeType: 'application/json', temperature: 0.3 },
  })
  const d = safeJsonParse<{ sections?: { no: number; lesson?: unknown; worked?: unknown; guide?: unknown }[] }>(protectLatexInJson(raw))
  const idToSkill = new Map(Array.from(table.entries()).map(([skill, c]) => [c.id, skill]))
  return new Map((d?.sections ?? []).filter(x => Number.isInteger(x.no)).map(x => {
    const s = secs.find(y => y.no === x.no)
    if (!s) return [x.no, {}] as const
    const allowed = new Map((bySection.get(s.no) ?? []).map(id => [id, idToSkill.get(id)!]))
    return [x.no, {
      lesson: needLesson.has(s.skill) ? cleanLesson(x.lesson, s.name) : null,
      worked: s.example && needWorked.has(s.no) ? cleanWorked(x.worked, s.example.answer, s.example.options.length) : null,
      guide: needGuide.has(s.no) ? cleanGuide(x.guide, allowed, s.key.options[s.key.answer] ?? '') : null,
    }] as const
  }))
}

export async function prepareWorkbook(id: string): Promise<{ remaining: number }> {
  const w = await loadWorkbook(id)
  const todo = w.sections.filter(s => !s.prepared).slice(0, PER_CALL)
  if (!todo.length) return { remaining: 0 }
  const sb = db()
  const qids = todo.flatMap(s => [s.key.qid, s.example?.qid].filter(Boolean) as string[])
  const [cards, sols] = await Promise.all([
    sb.from('as_concept_cards').select('skill, card').in('skill', todo.map(s => s.skill)),
    sb.from('as_solutions').select('question_id, steps').in('question_id', qids),
  ])
  const lessons = new Map((cards.data ?? []).map(r => [r.skill as string, fixLesson(r.card as Lesson)]))
  // 舊快取若有被 JSON 吃掉的 LaTeX（控制字元），當作沒有、重新產生
  const broken = (c: Cached) => (c.worked ?? []).some(w => /[\u0000-\u0008\u000b-\u001f]|\n/.test(w.text))
  const qById = new Map(todo.flatMap(s => [s.key, ...(s.example ? [s.example] : [])]).map(q => [q.qid, q]))
  const solved = new Map((sols.data ?? []).map(r => [r.question_id as string, freshCache(r.steps as Cached, qById.get(r.question_id as string)!)]).filter(([, c]) => c && !broken(c as Cached))
    .map(([q, c]) => [q, { ...(c as Cached), worked: fixWorked((c as Cached).worked) }]) as [string, Cached][])

  if (hasAI()) {
    const batches: Section[][] = []
    for (let i = 0; i < todo.length; i += BATCH) batches.push(todo.slice(i, i + BATCH))
    const results = await Promise.all(batches.map(b => {
      const needLesson = new Set(b.filter(s => !lessons.has(s.skill)).map(s => s.skill))
      const needWorked = new Set(b.filter(s => s.example && !solved.get(s.example.qid)?.worked).map(s => s.no))
      const needGuide = new Set(b.filter(s => !solved.get(s.key.qid)?.guide).map(s => s.no))
      if (!needLesson.size && !needWorked.size && !needGuide.size) return Promise.resolve(new Map())
      return aiBatch(w.subject, b, needLesson, needWorked, needGuide).catch(e => { console.error('prepare', e); return new Map() })
    }))
    const newCards: { skill: string; card: Lesson; model: string }[] = []
    const newSols = new Map<string, Cached>()
    for (const m of results) for (const [no, r] of m as Map<number, { lesson?: Lesson | null; worked?: WorkedStep[] | null; guide?: StepGuide[] | null }>) {
      const s = todo.find(x => x.no === no)!
      if (r.lesson && !lessons.has(s.skill)) { lessons.set(s.skill, r.lesson); newCards.push({ skill: s.skill, card: r.lesson, model: AI_MODEL }) }
      if (r.worked && s.example) newSols.set(s.example.qid, { ...(solved.get(s.example.qid) ?? newSols.get(s.example.qid) ?? {}), worked: r.worked })
      if (r.guide) newSols.set(s.key.qid, { ...(solved.get(s.key.qid) ?? newSols.get(s.key.qid) ?? {}), guide: r.guide })
    }
    for (const [q, v] of newSols) solved.set(q, v)
    await Promise.all([
      newCards.length ? sb.from('as_concept_cards').upsert(newCards, { onConflict: 'skill' }) : null,
      newSols.size ? sb.from('as_solutions').upsert(Array.from(newSols.entries()).map(([question_id, steps]) => ({ question_id, steps: { ...steps, fp: questionFp(qById.get(question_id)!) }, model: AI_MODEL })), { onConflict: 'question_id' }) : null,
    ])
  }

  const sections = w.sections.map(s => {
    if (!todo.includes(s)) return s
    const mark = <T,>(v: T, stem = '') => (v && w.subject === '數學' ? markSegments(v, stem) : v)
    const lesson = mark(lessons.get(s.skill), s.name)
    const worked = mark(s.example ? solved.get(s.example.qid)?.worked : undefined, s.example?.stem)
    const guide = solved.get(s.key.qid)?.guide
    return {
      ...s,
      lesson: lesson?.card ?? plainCard(s.name, s.desc),
      pitfalls: lesson?.pitfalls ?? [],
      // 例題沒有通過驗算的詳解就不放（避免印出錯的解法）
      example: s.example && worked ? { ...s.example, worked } : undefined,
      key: { ...s.key, guide: guide ?? s.key.guide },
      prepared: true,
    }
  })
  const up = await sb.from('as_workbooks').update({ sections }).eq('id', id)
  if (up.error) throw new PlacementError(up.error.message, 500)
  return { remaining: sections.filter(s => !s.prepared).length }
}

export async function saveLayout(id: string, layout: Layout): Promise<void> {
  const w = await loadWorkbook(id)
  if (!validLayout(layout, w.sections.map(s => s.key.no))) throw new PlacementError('版面資料不完整')
  const up = await db().from('as_workbooks').update({ layout, ...(w.status === 'draft' ? { status: 'ready' } : {}) }).eq('id', id)
  if (up.error) throw new PlacementError(up.error.message, 500)
}


export async function getLayout(id: string): Promise<Layout | null> {
  const w = await loadWorkbook(id)
  return (w.layout as Layout).pages?.length ? (w.layout as Layout) : null
}
