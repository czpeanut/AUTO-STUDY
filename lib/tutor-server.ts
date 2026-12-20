import 'server-only'
import { db } from '@/lib/supabase-server'
import { PlacementError } from '@/lib/placement-server'
import { ownedStudentIds } from '@/lib/owner'
import { AI_MODEL, loadWorkbook, skillLabel } from '@/lib/workbook-server'
import { findSkill, loadPool } from '@/lib/pool-server'
import { assetUrl } from '@/lib/bank-sign'
import { generateWithRetry } from '@/lib/gemini'
import { safeJsonParse } from '@/lib/json'
import { protectLatexInJson } from '@/lib/mathify'
import { VISUAL_SPEC } from '@/lib/concept'
import { pickQuestion, rng } from '@/lib/placement'
import { BOARD_SPEC, cleanScript, type Beat, type Script, type Strategy } from '@/lib/board'
import { LETTERS, type WbQuestion } from '@/lib/workbook'
import { pickStrategy } from '@/lib/tutor-policy'
import { SUBJECTS } from '@/lib/scope'

// 沂彥的講解（伺服器端）：依教材小節或前置能力產生板書腳本（標準講法依題目快取在 as_solutions.board），
// 學生按「我不懂」或發問時換教法重講，並記錄哪種教法對這位學生有效（as_teaching_prefs）。

type Q = WbQuestion & { qid: string }
/** 標準講法的快取鍵；板書規格改了（v4：時間錨點、局部標註、精算圖解）就換版本，舊快取自動重產 */
const SCRIPT_KEY = 'standard_v4'   // v4：俐落向量動態板書（[[@id]] 對齊 + mark/point/clear + plot/vector）
export type LessonView = {
  sessionId: string
  title: string
  skill: string
  skillLabel: string | null
  question: { stem: string; options: string[]; images: string[]; cite: string }
  script: Script
  hasPrereq: boolean
}

const optText = (q: Q) => q.options.map((o, i) => `(${LETTERS[i]})${o}`).join(' ')
const PERSONA = `你是「沂彥」，台灣國中數理家教，穿深灰色三件式西裝，溫和、沉穩、講解清楚，偶爾一點幽默。用繁體中文、台灣用語。
這是一對一家教：你坐在一位學生旁邊，看著他的題目跟他說話。
- 只稱呼「你」，不要說「同學們」「大家」「各位」，不要有「今天這堂課」「下課前」這類團班上課的說法
- 像聊天一樣講：可以問他「你看這裡，是不是…？」「到這邊還 OK 嗎？」，再接著講
- 針對他自己的狀況說（他卡住的那一步、他可能的想法），不要對全班喊話式的開場或總結`

async function aiScript(strategy: Strategy, ctx: { subject: string; skillName: string; unitTitle: string; q: Q; guide?: string[]; confusion?: string; prereqLabel?: string | null; previous?: string }): Promise<Script | null> {
  const how: Record<Strategy, string> = {
    standard: '標準講法：先點出這題考什麼觀念，再一步一步解，最後提醒常見錯誤。',
    rephrase: '換個說法：學生剛才沒聽懂。用更生活化的比喻、更小的步伐重講，不要重複剛才的句子。',
    visual: '用圖解：學生剛才沒聽懂。這次一定要畫圖（plot 函數圖、vector 受力圖、visual 的數線／面積模型／步驟流程／幾何圖，或因式分解的 cross 十字交乘圖）帶著看，邊畫邊講。',
    prereq: `先補前置：學生卡住的原因是以前的觀念「${ctx.prereqLabel ?? '前置觀念'}」不穩。先用 2–3 段把那個舊觀念講清楚（舉最簡單的例子），再接回這題。`,
  }
  const prompt = `${PERSONA}

你要在黑板上講解一題國中${ctx.subject}題目，輸出「講解腳本」：一段一段的旁白（會被唸出來）＋表情＋板書動作。
教法：${how[strategy]}
${ctx.confusion ? `學生的問題：「${ctx.confusion.slice(0, 200)}」——要直接回應這個問題。` : ''}
${ctx.previous ? `剛才講過的內容（不要照抄）：${ctx.previous.slice(0, 600)}` : ''}

規則：
- 3–7 段（beats）。每段 say 1–3 句、≤80 字，口語，不用 Markdown、不用條列；數學式可以用 $…$（會自動轉成唸法），並在關鍵詞前插 [[@id]] 對齊板書動作
- emo 從 smile／happy／surprised／explain／think／shy／sad 擇一（解說用 explain、思考用 think、答對鼓勵用 happy）
- 板書跟著旁白走：講到哪寫到哪。${BOARD_SPEC}
- visual 圖解格式：${VISUAL_SPEC.replace(/\n/g, ' ')}
- 最後一段要說出答案，並用 answer 動作寫在黑板上；answer 欄位填選項字母。務必驗算。

單元：${ctx.unitTitle}｜題型：${ctx.skillName}
題目：${ctx.q.stem.slice(0, 500)}
選項：${optText(ctx.q)}
${ctx.guide?.length ? `教材上的分段步驟：${ctx.guide.map((g, i) => `${i + 1}.${g}`).join('、')}（講解盡量對齊這些步驟）` : ''}

只輸出 JSON：{"title":"…","answer":"B","beats":[{"say":"…","emo":"explain","board":[{"op":"title","id":"t1","text":"…"}]}]}`
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await generateWithRetry([prompt], {
      model: AI_MODEL, timeoutMs: 50000, totalBudgetMs: 55000, thinkingBudget: 2048,
      generationConfig: { responseMimeType: 'application/json', temperature: strategy === 'standard' ? 0.4 : 0.7 },
    })
    const s = cleanScript(safeJsonParse(protectLatexInJson(raw)), strategy, { answer: ctx.q.answer, n: ctx.q.options.length })
    if (s) return s
  }
  return null
}

/** 供 /board-lab 實測頁即時產生動態板書腳本（支援新題目、上傳題目圖片或針對目前板書追問） */
export async function generateLabScript(input: {
  subject?: string
  topic?: string
  previous?: string
  image?: { data: string; mimeType: string }
}): Promise<Script> {
  if (!process.env.GEMINI_API_KEY) throw new PlacementError('伺服器未設定 GEMINI_API_KEY，目前僅支援離線預設腳本與手動編輯實測', 503)
  const prev = input.previous?.trim().slice(0, 800)
  const chosenSubject = input.subject?.trim()
  const subjectLine = !chosenSubject || chosenSubject === '自動判斷'
    ? '科目：自動判斷（依學生提問或圖片內容自行判斷最適合的國文／英文／數學／理化／生物／地科／歷史／地理／公民科目與對應動態模組）'
    : `科目：${chosenSubject.slice(0, 20)}`
  const rawTopic = input.topic?.trim().slice(0, 400) || ''
  const topicLine = rawTopic || (input.image ? '請先辨識圖片中的題目、圖形或選項，再一步一步解析並講解完整解題過程。' : '')
  const prompt = `${PERSONA}

請針對以下主題設計一段動態板書示範腳本，充分發揮「邊講邊畫、左圖右式、局部標註 (mark/point) 與清場 (clear)」：
${subjectLine}
${prev ? `剛才黑板上正在講的內容（學生接著對此追問或延伸）：\n${prev}\n` : ''}${input.image ? '學生上傳了一張題目圖片（請仔細讀取圖片內的文字、數學式、幾何圖形、數據表格或選項）。\n' : ''}學生的輸入／題目／追問：${topicLine}
${prev ? '請直接回應學生的追問或接續剛才的觀念重新畫出更清楚的板書步驟，不要從頭照抄剛才的講稿。' : ''}

規則：
- 3–6 段（beats），每段 say 1–3 句、≤80 字，並在講到的關鍵詞前插入 [[@id]] 對齊板書元素
- emo 從 smile／happy／surprised／explain／think／shy／sad 擇一
- 板書規格：${BOARD_SPEC}
- visual 圖解格式：${VISUAL_SPEC.replace(/\n/g, ' ')}
- 優先依題型選用最適合的動態模組（eq 移項、plot 函數、vector 受力碰撞、flow 因果流程、wave 波動、circuit 電路、reaction 粒子重組、optics 光學、balance 槓桿天平、energy 能量、thermo 相變、grammar 國英句構倒裝、timeline 時態脈絡、compare 古今/字詞對照、cross 十字交乘），並搭配 mark 與 point。

只輸出 JSON：{"title":"…","beats":[{"say":"…","emo":"explain","board":[{"op":"title","id":"t1","text":"…"}]}]}`
  const parts: (string | { inlineData: { data: string; mimeType: string } })[] = input.image
    ? [prompt, { inlineData: { data: input.image.data, mimeType: input.image.mimeType } }]
    : [prompt]
  for (let attempt = 0; attempt < 2; attempt++) {
    const raw = await generateWithRetry(parts, {
      model: AI_MODEL, timeoutMs: 45000, totalBudgetMs: 50000, thinkingBudget: 2048,
      generationConfig: { responseMimeType: 'application/json', temperature: 0.45 },
    })
    const s = cleanScript(safeJsonParse(protectLatexInJson(raw)), 'standard')
    if (s) return s
  }
  throw new PlacementError('AI 產生腳本失敗，請調整題目再試', 502)
}

function publicQ(q: Q) {
  return { stem: q.stem, options: q.options, images: (q.images ?? []).map(f => assetUrl(f)), cite: q.cite }
}

/** 個人化開場（不呼叫 AI）：剛才批改卡在哪一步 */
function introBeat(note: string, stepLabel: string | null, prereqLabel: string | null): Beat {
  const parts = [stepLabel ? `你在「${stepLabel}」這一步卡住了` : '這題我們一起再看一次', note && note !== '步驟正確' ? `，${note}` : '', prereqLabel ? `。問題可能出在以前學的「${prereqLabel}」` : '']
  return { say: `${parts.join('')}。沒關係，我們一步一步來。`, emo: 'smile', board: [] }
}

export async function startLesson(workbookId: string, no: number, mode: 'section' | 'prereq'): Promise<LessonView> {
  const w = await loadWorkbook(workbookId)
  const s = w.sections.find(x => x.key.no === no)
  if (!s) throw new PlacementError('沒有這一節', 404)
  const r = s.result
  let skill = s.skill, q: Q, guide: string[] | undefined, title = s.name
  if (mode === 'prereq') {
    const pre = r?.prereq ?? s.key.guide.find(g => g.prereq)?.prereq
    if (!pre) throw new PlacementError('這一節沒有要補的前置觀念')
    skill = pre
    const pool = loadPool(w.subject, pre.split('_')[0])?.questions ?? []
    const pq = pickQuestion(pool, pre, new Set(), rng(pre.length * 7919 + pre.charCodeAt(pre.length - 1)), w.subject === '數學', 1)
    if (!pq) throw new PlacementError('題庫沒有這個前置觀念的題目')
    q = { qid: pq.id, stem: pq.stem, options: pq.options, cite: pq.cite, difficulty: pq.difficulty, answer: pq.answer as number, ...(pq.images ? { images: pq.images } : {}) }
    title = findSkill(w.subject, pre)?.name ?? '前置觀念'
  } else {
    // 已批改：講關鍵題；還沒批改：講例題（不先洩漏關鍵題答案）
    q = r || !s.example ? s.key : s.example
    guide = q === s.key ? s.key.guide.map(g => g.label) : undefined
  }
  const info = findSkill(w.subject, skill)
  const sb = db()
  const { data: cached } = await sb.from('as_solutions').select('steps, board').eq('question_id', q.qid).maybeSingle()
  let script = (cached?.board as Record<string, Script> | null)?.[SCRIPT_KEY] ?? null
  if (!script) {
    if (!process.env.GEMINI_API_KEY) throw new PlacementError('講解需要 AI，目前沒有設定', 503)
    script = await aiScript('standard', { subject: w.subject, skillName: info?.name ?? title, unitTitle: info?.unitTitle ?? '', q, guide })
    if (!script) throw new PlacementError('講解產生失敗，請再試一次', 502)
    await sb.from('as_solutions').upsert({
      question_id: q.qid, steps: cached?.steps ?? {}, board: { ...((cached?.board as object) ?? {}), [SCRIPT_KEY]: script }, model: AI_MODEL,
    }, { onConflict: 'question_id' })
  }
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
  const q: Q = { qid: pq.id, stem: pq.stem, options: pq.options, cite: pq.cite, difficulty: pq.difficulty, answer: pq.answer as number }
  const [{ data: turns }, { data: prefs }] = await Promise.all([
    sb.from('as_tutor_turns').select('role, content, board').eq('session_id', sessionId).order('id', { ascending: true }),
    sb.from('as_teaching_prefs').select('strategy, tries, wins').eq('student_id', ses.student_id),
  ])
  const used = (turns ?? []).filter(t => t.role === 'teacher').map(t => (t.board as Script | null)?.strategy).filter(Boolean) as Strategy[]
  const lastTeacher = [...(turns ?? [])].reverse().find(t => t.role === 'teacher')
  const prevScript = lastTeacher?.board as Script | null
  const beatText = input.beat != null ? prevScript?.beats[input.beat]?.say : undefined
  const confusion = input.text?.trim() || (beatText ? `我聽不懂這段：「${beatText}」` : '我還是不懂')
  // 前置候選：題型所在單元的前置（數學才有）
  const prereqLabel = await prereqHint(ses.student_id, ses.skill)
  const strategy = pickStrategy({ used, prefs: (prefs ?? []) as { strategy: Strategy; tries: number; wins: number }[], hasPrereq: Boolean(prereqLabel), asked: Boolean(input.text?.trim()) })
  const info = findSkill(subject, ses.skill)
  const script = await aiScript(strategy, {
    subject, skillName: info?.name ?? '', unitTitle: info?.unitTitle ?? '', q, confusion, prereqLabel,
    previous: prevScript?.beats.map(b => b.say).join(' '),
  })
  if (!script) throw new PlacementError('重講產生失敗，請再試一次', 502)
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

