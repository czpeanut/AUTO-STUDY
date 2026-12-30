import 'server-only'
import { db } from '@/lib/supabase-server'
import { PlacementError } from '@/lib/placement-server'
import { ownedStudentIds } from '@/lib/owner'
import { AI_MODEL, loadWorkbook, skillLabel } from '@/lib/workbook-server'
import { findSkill, loadPool } from '@/lib/pool-server'
import { freshCache, questionFp } from '@/lib/question-fp'
import { markSegments } from '@/lib/segments'
import { assetUrl } from '@/lib/bank-sign'
import { freeScript, lessonScript, type Solution } from '@/lib/lesson-script'
import { pickQuestion, rng } from '@/lib/placement'
import type { Beat, LessonKind, Script, Strategy } from '@/lib/board'
import type { WbQuestion } from '@/lib/workbook'
import { pickStrategy } from '@/lib/tutor-policy'
import { SUBJECTS } from '@/lib/scope'

// 沂彥的講解（伺服器端）：依教材小節或前置能力產生板書腳本（標準講法依題目快取在 as_solutions.board），
// 學生按「我不懂」或發問時換教法重講，並記錄哪種教法對這位學生有效（as_teaching_prefs）。

type Q = WbQuestion & { qid: string }
/** 標準講法的快取鍵；規格改了就換版本，舊快取自動重產。v5：課本章節、先解題再寫稿、隨堂小考 */
const SCRIPT_KEY: Record<LessonKind, string> = { solve: 'standard_v5', concept: 'concept_v5' }
const SOLUTION_KEY = 'solution_v5'
type BoardCache = Record<string, unknown> & { fp?: string; [SOLUTION_KEY]?: Solution }
export type LessonMode = 'section' | 'prereq' | 'concept'
export type LessonView = {
  sessionId: string
  title: string
  skill: string
  skillLabel: string | null
  question: { stem: string; options: string[]; images: string[]; optionImages: (string | null)[] | null; cite: string }
  script: Script
  hasPrereq: boolean
}

/** 供 /board-lab 即時產生講解（新題目、主題、題目圖片，或針對目前板書追問） */
export async function generateLabScript(input: {
  kind?: LessonKind
  subject?: string
  topic?: string
  previous?: string
  image?: { data: string; mimeType: string }
}): Promise<Script> {
  if (!process.env.GEMINI_API_KEY) throw new PlacementError('伺服器未設定 GEMINI_API_KEY，目前僅支援離線預設腳本與手動編輯實測', 503)
  const subject = input.subject?.trim()
  const script = await freeScript({
    kind: input.kind,
    subject: subject && subject !== '自動判斷' ? subject.slice(0, 20) : undefined,
    topic: input.topic?.trim().slice(0, 400) || '請解這張圖片上的題目',
    previous: input.previous?.trim().slice(0, 800) || undefined,
    image: input.image,
  })
  if (!script) throw new PlacementError('AI 產生腳本失敗，請調整題目再試', 502)
  return script
}

function publicQ(q: Q) {
  return { stem: q.stem, options: q.options, images: (q.images ?? []).map(f => assetUrl(f)), optionImages: q.optionImages?.map(f => (f ? assetUrl(f) : null)) ?? null, cite: q.cite }
}

/** 個人化開場（不呼叫 AI）：剛才批改卡在哪一步 */
function introBeat(note: string, stepLabel: string | null, prereqLabel: string | null): Beat {
  const parts = [stepLabel ? `你在「${stepLabel}」這一步卡住了` : '這題我們一起再看一次', note && note !== '步驟正確' ? `，${note}` : '', prereqLabel ? `。問題可能出在以前學的「${prereqLabel}」` : '']
  return { say: `${parts.join('')}。沒關係，我們一步一步來。`, emo: 'smile', board: [] }
}

export async function startLesson(workbookId: string, no: number, mode: LessonMode): Promise<LessonView> {
  const w = await loadWorkbook(workbookId)
  const s = w.sections.find(x => x.key.no === no)
  if (!s) throw new PlacementError('沒有這一節', 404)
  const r = s.result
  let skill = s.skill, q: Q, guide: string[] | undefined, title = s.name
  if (mode === 'prereq') {
    const pre = r?.prereq ?? s.key.guide.find(g => g.prereq)?.prereq
    if (!pre) throw new PlacementError('這一節沒有要補的前置觀念')
    skill = pre
    const eg = conceptExample(w.subject, pre)
    if (!eg) throw new PlacementError('題庫沒有這個前置觀念的題目')
    q = eg
    title = findSkill(w.subject, pre)?.name ?? '前置觀念'
  } else if (mode === 'concept') {
    // 同一個能力固定用同一題當例題，全館共用一份觀念課
    const eg = conceptExample(w.subject, skill) ?? s.example
    if (!eg) throw new PlacementError('題庫沒有這個觀念的例題')
    q = eg
  } else {
    // 已批改：講關鍵題；還沒批改：講例題（不先洩漏關鍵題答案）
    q = r || !s.example ? s.key : s.example
    guide = q === s.key ? s.key.guide.map(g => g.label) : undefined
  }
  const info = findSkill(w.subject, skill)
  const sb = db()
  // 前置觀念以前學過但不穩，用觀念課重講
  const kind: LessonKind = mode === 'section' ? 'solve' : 'concept'
  const { data: cached } = await sb.from('as_solutions').select('steps, board').eq('question_id', q.qid).maybeSingle()
  const cache: BoardCache = freshCache(cached?.board as BoardCache | null, q) ?? {}
  let script = (cache[SCRIPT_KEY[kind]] as Script | undefined) ?? null
  if (!script) {
    if (!process.env.GEMINI_API_KEY) throw new PlacementError('講解需要 AI，目前沒有設定', 503)
    const out = await lessonScript('standard', { kind, subject: w.subject, skillName: info?.name ?? title, skillDesc: info?.desc, unitTitle: info?.unitTitle ?? '', q, guide, solution: cache[SOLUTION_KEY] })
    if (!out) throw new PlacementError('這題的講解沒有通過檢查，請先看別題', 502)
    script = out.script
    await saveBoard(q, { [SOLUTION_KEY]: out.solution, ...(out.clean ? { [SCRIPT_KEY[kind]]: out.script } : {}) })
  }
  if (w.subject === '數學') script = markSegments(script, q.stem)   // 舊快取沒有線段記號
  const step = r?.firstWrongStep ? s.key.guide[r.firstWrongStep - 1] : undefined
  const prereqLabel = skillLabel(w.subject, r?.prereq ?? null)
  if (mode === 'section' && r && r.status !== 'correct') script = { ...script, beats: [introBeat(r.note, step?.label ?? null, prereqLabel), ...script.beats] }
  if (mode === 'prereq') script = { ...script, beats: [{ say: `我們先回頭補一下「${skillLabel(w.subject, skill)}」，這是第 ${s.no} 節要用到的觀念。`, emo: 'explain', board: [] }, ...script.beats] }

  const ses = await sb.from('as_tutor_sessions').insert({ student_id: w.student_id, skill, question_id: q.qid, strategy: 'standard' }).select('id').single()
  if (ses.error) throw new PlacementError(ses.error.message, 500)
  await sb.from('as_tutor_turns').insert({ session_id: ses.data.id, role: 'teacher', content: script.beats.map(b => b.say).join('\n'), board: script })
  return {
    sessionId: ses.data.id as string, title, skill, skillLabel: skillLabel(w.subject, skill), question: publicQ(q), script,
    hasPrereq: mode === 'section' && Boolean(r?.prereq ?? s.key.guide.some(g => g.prereq)),
  }
}

/** 觀念課的例題：這個能力裡偏簡單、答案驗證過的一題（固定選同一題，快取才共用得到） */
function conceptExample(subject: string, skill: string): Q | null {
  const pool = loadPool(subject, skill.split('_')[0])?.questions ?? []
  const pq = pickQuestion(pool, skill, new Set(), rng(skill.length * 7919 + skill.charCodeAt(skill.length - 1)), subject === '數學', 1)
  return pq && { qid: pq.id, stem: pq.stem, options: pq.options, cite: pq.cite, difficulty: pq.difficulty, answer: pq.answer as number, ...(pq.images ? { images: pq.images } : {}), ...(pq.optionImages ? { optionImages: pq.optionImages } : {}) }
}

/** 寫進共用快取；題目改過就整份換新，先重讀一次再合併，產生期間別人存的內容才不會被蓋掉 */
async function saveBoard(q: Q, patch: BoardCache): Promise<void> {
  const sb = db()
  const { data } = await sb.from('as_solutions').select('steps, board').eq('question_id', q.qid).maybeSingle()
  await sb.from('as_solutions').upsert({
    question_id: q.qid, steps: data?.steps ?? {}, board: { ...freshCache(data?.board as BoardCache | null, q), ...patch, fp: questionFp(q) }, model: AI_MODEL,
  }, { onConflict: 'question_id' })
}

async function loadSession(id: string) {
  if (!/^[0-9a-f-]{36}$/.test(id)) throw new PlacementError('找不到這堂講解', 404)
  const owned = await ownedStudentIds()
  const { data } = await db().from('as_tutor_sessions').select('id, student_id, skill, question_id, strategy').eq('id', id).maybeSingle()
  if (!data || !owned.includes(data.student_id as string)) throw new PlacementError('找不到這堂講解', 404)
  return data as { id: string; student_id: string; skill: string; question_id: string; strategy: Strategy }
}

/** 學生「我不懂」或發問 → 依教法偏好挑下一種講法重講 */
export async function askTutor(sessionId: string, input: { text?: string; beat?: number }): Promise<{ script: Script; strategy: Strategy }> {
  const ses = await loadSession(sessionId)
  const sb = db()
  const subject = subjectOfSkill(ses.skill)
  const pool = loadPool(subject, ses.skill.split('_')[0])?.questions ?? []
  const pq = pool.find(x => x.id === ses.question_id)
  if (!pq) throw new PlacementError('找不到題目', 404)
  const q: Q = { qid: pq.id, stem: pq.stem, options: pq.options, cite: pq.cite, difficulty: pq.difficulty, answer: pq.answer as number, ...(pq.images ? { images: pq.images } : {}), ...(pq.optionImages ? { optionImages: pq.optionImages } : {}) }
  const [{ data: turns }, { data: prefs }, { data: cached }] = await Promise.all([
    sb.from('as_tutor_turns').select('role, content, board').eq('session_id', sessionId).order('id', { ascending: true }),
    sb.from('as_teaching_prefs').select('strategy, tries, wins').eq('student_id', ses.student_id),
    sb.from('as_solutions').select('board').eq('question_id', ses.question_id).maybeSingle(),
  ])
  const known = freshCache(cached?.board as BoardCache | null, q)?.[SOLUTION_KEY]
  const used = (turns ?? []).filter(t => t.role === 'teacher').map(t => (t.board as Script | null)?.strategy).filter(Boolean) as Strategy[]
  const lastTeacher = [...(turns ?? [])].reverse().find(t => t.role === 'teacher')
  const prevScript = lastTeacher?.board as Script | null
  const beatText = input.beat != null ? prevScript?.beats[input.beat]?.say : undefined
  const confusion = input.text?.trim() || (beatText ? `我聽不懂這段：「${beatText}」` : '我還是不懂')
  // 前置候選：題型所在單元的前置（數學才有）
  const prereqLabel = await prereqHint(ses.student_id, ses.skill)
  const strategy = pickStrategy({ used, prefs: (prefs ?? []) as { strategy: Strategy; tries: number; wins: number }[], hasPrereq: Boolean(prereqLabel), asked: Boolean(input.text?.trim()) })
  const info = findSkill(subject, ses.skill)
  const out = await lessonScript(strategy, {
    kind: prevScript?.kind ?? 'solve', solution: known,
    subject, skillName: info?.name ?? '', unitTitle: info?.unitTitle ?? '', q, confusion, prereqLabel,
    previous: prevScript?.beats.map(b => b.say).join(' '),
  })
  if (!out) throw new PlacementError('重講產生失敗，請再試一次', 502)
  const script = out.script
  if (!known) await saveBoard(q, { [SOLUTION_KEY]: out.solution })
  await Promise.all([
    sb.from('as_tutor_turns').insert([
      { session_id: sessionId, role: 'student', content: confusion },
      { session_id: sessionId, role: 'teacher', content: script.beats.map(b => b.say).join('\n'), board: script },
    ]),
    sb.from('as_tutor_sessions').update({ strategy }).eq('id', sessionId),
    sb.from('as_events').insert({ student_id: ses.student_id, kind: 'tutor_question', skill: ses.skill, question_id: ses.question_id, payload: { sessionId, strategy, text: confusion.slice(0, 200) } }),
  ])
  return { script, strategy }
}

/** 學生回饋「懂了／還是不懂」→ 記到目前教法 */
export async function tutorFeedback(sessionId: string, understood: boolean): Promise<void> {
  const ses = await loadSession(sessionId)
  const sb = db()
  const { data: cur } = await sb.from('as_teaching_prefs').select('tries, wins').eq('student_id', ses.student_id).eq('strategy', ses.strategy).maybeSingle()
  await Promise.all([
    sb.from('as_teaching_prefs').upsert({
      student_id: ses.student_id, strategy: ses.strategy, tries: ((cur?.tries as number) ?? 0) + 1, wins: ((cur?.wins as number) ?? 0) + (understood ? 1 : 0),
    }, { onConflict: 'student_id,strategy' }),
    sb.from('as_events').insert({ student_id: ses.student_id, kind: 'tutor_feedback', skill: ses.skill, question_id: ses.question_id, correct: understood, payload: { sessionId, strategy: ses.strategy } }),
  ])
}

/** 能力屬於哪一科（從能力目錄找） */
function subjectOfSkill(skill: string): string {
  return SUBJECTS.find(sub => findSkill(sub, skill)) ?? '數學'
}

/** 這位學生在這個能力上有沒有未補的前置缺口（有就可以用「先補前置」教法） */
async function prereqHint(studentId: string, skill: string): Promise<string | null> {
  const { data } = await db().from('as_prereq_gaps').select('skill').eq('student_id', studentId).eq('found_in_skill', skill).neq('status', 'resolved').limit(1)
  const gap = data?.[0]?.skill as string | undefined
  return gap ? skillLabel(subjectOfSkill(gap), gap) : null
}

