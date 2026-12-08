import 'server-only'
import { db } from '@/lib/supabase-server'
import { PlacementError } from '@/lib/placement-server'
import { AI_MODEL, feedTopic, loadWorkbook, type Row } from '@/lib/workbook-server'
import { generateWithRetry } from '@/lib/gemini'
import { safeJsonParse } from '@/lib/json'
import { protectLatexInJson } from '@/lib/mathify'
import { buildResult, judge, nextMastery, recommend, workbookStatus, type AIRead, type ItemResult } from '@/lib/grading'
import { LETTERS, type Section } from '@/lib/workbook'

// 拍照批改（伺服器端）：前端已校正照片、讀頁碼、判讀劃記、裁好作答區；這裡請 AI 抄寫步驟、找第一個錯的步驟、
// 分辨觀念錯／粗心，再依「步驟綁的前置能力」記前置缺口，更新熟練度、產生下一步推薦、即時通知學生端。

export type ScanInput = { page?: number; regions?: { no: number; chosen: number | null; image?: string }[]; image?: string }

async function aiRead(w: Row, secs: Section[], input: ScanInput): Promise<Map<number, AIRead>> {
  if (!process.env.GEMINI_API_KEY || (!input.image && !input.regions?.some(r => r.image))) return new Map()
  const omr = new Map((input.regions ?? []).map(r => [r.no, r.chosen]))
  const prompt = `你是台灣國中${w.subject}閱卷老師。以下是學生在專屬教材上的手寫作答：每題有分段作答欄（①②③…每一列一個步驟）和選項劃記圈。請逐題判讀。
${input.image ? '這是一整頁照片：每個作答區左上角印有「Q題號」，四角有定位角，請依題號找作答區；這頁沒有的題目不要輸出。' : '每張圖是一題的作答區，圖前面標了題號。'}

每題請做：
1. chosen：學生塗的選項字母（A–E），看不出來填 null；有塗改以最後明確的為準
2. steps：依作答欄每一列，簡短抄寫學生寫的（每步 ≤40 字，數學式照抄，用 $…$），判斷這一步對不對（ok：true／false；空白 null）
   - 逐步獨立判斷：這一步的數學內容本身要正確、而且跟這題有關；不要因為最後答案對就判步驟對
   - 只寫結論沒有過程、或內容跟題目無關（例如「我先寫公式」卻沒寫公式）→ ok:false
3. firstWrongStep：第一個錯的步驟序號（從 1 起），全對或無法判斷填 null
4. errorType：有錯時判斷是 "concept"（觀念不會、方法錯、公式記錯）還是 "careless"（抄錯、計算粗心、正負號一時看錯）；全對填 null
5. note：一句短評 ≤20 字，指出錯在哪（例：「通分時分子沒有一起乘」）；全對填「步驟正確」

只輸出 JSON：{"items":[{"no":3,"chosen":"B","steps":[{"text":"…","ok":true}],"firstWrongStep":2,"errorType":"concept","note":"…"}]}

題目：
${secs.map(s => `第${s.key.no}題｜${s.name}｜題目：${s.key.stem.slice(0, 400)}｜選項：${s.key.options.map((o, i) => `(${LETTERS[i]})${o}`).join(' ')}｜正解：(${LETTERS[s.key.answer]})｜作答欄：${s.key.guide.map((g, i) => `${i + 1}.${g.label}`).join('、')}${omr.get(s.key.no) != null ? `｜劃記判讀：(${LETTERS[omr.get(s.key.no)!]})` : ''}`).join('\n')}`
  const parts: (string | { inlineData: { data: string; mimeType: string } })[] = [prompt]
  if (input.image) parts.push({ inlineData: { data: input.image, mimeType: 'image/jpeg' } })
  for (const r of input.regions ?? []) if (r.image) parts.push(`第${r.no}題作答區：`, { inlineData: { data: r.image, mimeType: 'image/jpeg' } })
  const raw = await generateWithRetry(parts, {
    model: AI_MODEL, timeoutMs: 50000, totalBudgetMs: 55000, thinkingBudget: 2048,
    generationConfig: { responseMimeType: 'application/json', temperature: 0.1 },
  })
  const d = safeJsonParse<{ items?: (AIRead & { no?: number })[] }>(protectLatexInJson(raw))
  return new Map((d?.items ?? []).filter(x => Number.isInteger(x.no)).map(x => [x.no!, x]))
}

/** 把新結果寫進教材，並同步作答事件、熟練度、前置缺口、推薦，最後通知學生端 */
async function commit(w: Row, fresh: Map<number, ItemResult>, source: 'scan' | 'manual'): Promise<number[]> {
  const sb = db()
  const sections = w.sections.map(s => {
    const r = fresh.get(s.key.no)
    if (!r) return s
    if (source === 'scan' && s.result?.source === 'manual') return s        // 人工改過的不覆蓋
    return { ...s, result: r }
  })
  const changed = sections.filter(s => fresh.has(s.key.no) && s.result === fresh.get(s.key.no))
  if (!changed.length) return []
  const status = workbookStatus(sections, w.status)

  // 熟練度：讀目前值再更新
  const skills = Array.from(new Set(changed.filter(s => s.result!.status !== 'blank').map(s => s.skill)))
  const { data: states } = skills.length
    ? await sb.from('as_skill_state').select('skill, mastery, attempts, correct').eq('student_id', w.student_id).in('skill', skills)
    : { data: [] as { skill: string; mastery: number; attempts: number; correct: number }[] }
  const cur = new Map((states ?? []).map(r => [r.skill as string, r]))
  const now = new Date().toISOString()
  const stateRows = skills.map(skill => {
    const prev = cur.get(skill)
    const rs = changed.filter(s => s.skill === skill && s.result!.status !== 'blank')
    let m = prev?.mastery as number | undefined
    for (const s of rs) m = nextMastery(m, s.result!.status === 'correct')
    return {
      student_id: w.student_id, skill, subject: w.subject, mastery: m!, last_at: now, updated_at: now,
      attempts: ((prev?.attempts as number) ?? 0) + rs.length, correct: ((prev?.correct as number) ?? 0) + rs.filter(s => s.result!.status === 'correct').length,
    }
  })

  // 前置缺口：新發現的（同一能力已有未補的就不重複）；前置補強節答對 → 該缺口補好了
  const found = changed.filter(s => s.result!.prereq).map(s => ({ skill: s.result!.prereq!, from: s }))
  const { data: openGaps } = await sb.from('as_prereq_gaps').select('skill').eq('student_id', w.student_id).in('status', ['open', 'scheduled'])
  const openSet = new Set((openGaps ?? []).map(g => g.skill as string))
  const newGaps = found.filter((g, i) => !openSet.has(g.skill) && found.findIndex(x => x.skill === g.skill) === i)
  const resolved = changed.filter(s => s.kind === 'prereq' && s.result!.status === 'correct').map(s => s.skill)

  const recs = recommend(sections, w.id, { deferPrereq: Boolean((w.target as { deferPrereq?: boolean } | null)?.deferPrereq) })
  const writes = await Promise.all([
    sb.from('as_workbooks').update({ sections, status }).eq('id', w.id),
    sb.from('as_events').upsert(changed.flatMap(s => {
      const r = s.result!
      const base = { student_id: w.student_id, subject: w.subject, skill: s.skill, question_id: s.key.qid }
      const ev = [{ ...base, kind: 'workbook_answer', correct: r.status === 'blank' ? null : r.status === 'correct', payload: { workbookId: w.id, no: s.key.no, chosen: r.chosen, source }, dedupe_key: `wb:${w.id}:${s.key.no}:${r.at}` }]
      if (r.firstWrongStep) ev.push({ ...base, kind: 'workbook_step', correct: false, payload: { workbookId: w.id, no: s.key.no, step: r.firstWrongStep, errorType: r.errorType, note: r.note, prereq: r.prereq } as never, dedupe_key: `wbstep:${w.id}:${s.key.no}:${r.at}` })
      return ev.map(e => ({ ...e, step: e.kind === 'workbook_step' ? r.firstWrongStep : null, prereq_skill: e.kind === 'workbook_step' ? r.prereq : null }))
    }), { onConflict: 'dedupe_key', ignoreDuplicates: true }),
    stateRows.length ? sb.from('as_skill_state').upsert(stateRows, { onConflict: 'student_id,skill' }) : null,
    newGaps.length ? sb.from('as_prereq_gaps').insert(newGaps.map(g => ({
      student_id: w.student_id, skill: g.skill, found_in_skill: g.from.skill, found_step: g.from.result!.firstWrongStep,
      source: 'workbook', evidence: { workbookId: w.id, no: g.from.key.no, note: g.from.result!.note },
    }))) : null,
    resolved.length ? sb.from('as_prereq_gaps').update({ status: 'resolved', resolved_at: now })
      .eq('student_id', w.student_id).eq('scheduled_workbook_id', w.id).in('skill', resolved) : null,
    sb.from('as_recommendations').update({ status: 'dismissed' }).eq('student_id', w.student_id).eq('status', 'active').contains('target', { workbookId: w.id }),
  ])
  const err = writes.find(r => r && 'error' in r && r.error)
  if (err && 'error' in err && err.error) throw new PlacementError(err.error.message, 500)
  if (recs.length) {
    const ins = await sb.from('as_recommendations').insert(recs.map(r => ({ student_id: w.student_id, ...r })))
    if (ins.error) throw new PlacementError(ins.error.message, 500)
  }
  await notify(w.student_id)
  return changed.map(s => s.key.no)
}

/** Realtime broadcast：只送「重新整理」，學生端收到後經 API 重新讀 */
async function notify(studentId: string) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return
  await fetch(`${url}/realtime/v1/api/broadcast`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ topic: feedTopic(studentId), event: 'refresh', payload: { at: Date.now() }, private: false }] }),
    cache: 'no-store',
  }).catch(() => null)
}

export async function gradeScan(id: string, input: ScanInput): Promise<{ graded: number[]; status: string }> {
  const w = await loadWorkbook(id)
  const targets = input.regions
    ? w.sections.filter(s => input.regions!.some(r => r.no === s.key.no))
    : w.sections
  if (!targets.length) throw new PlacementError('這張照片對不到教材的題目')
  let ai = new Map<number, AIRead>()
  try { ai = await aiRead(w, targets, input) } catch (e) { console.error('grade ai', e) }
  const omr = new Map((input.regions ?? []).map(r => [r.no, r.chosen]))
  const at = Date.now()
  const fresh = new Map<number, ItemResult>()
  for (const s of targets) {
    if (!ai.has(s.key.no) && !omr.has(s.key.no)) continue                 // 整頁照片裡沒有這題
    fresh.set(s.key.no, buildResult(s, omr.get(s.key.no), ai.get(s.key.no), at))
  }
  const graded = await commit(w, fresh, 'scan')
  await db().from('as_scans').insert({
    workbook_id: w.id, student_id: w.student_id, page: input.page ?? null, status: graded.length ? 'graded' : 'failed',
    result: { mode: input.regions ? 'regions' : 'page', graded, omr: Object.fromEntries(omr) },
  })
  return { graded, status: workbookStatus(w.sections.map(s => ({ result: fresh.get(s.key.no) ?? s.result })), w.status) }
}

/** 人工修正某題選項（劃記判讀錯時）：保留 AI 的步驟判讀，重新判分 */
export async function setChoice(id: string, no: number, chosen: number | null): Promise<void> {
  const w = await loadWorkbook(id)
  const s = w.sections.find(x => x.key.no === no)
  if (!s) throw new PlacementError('沒有這一題', 404)
  if (chosen != null && (chosen < 0 || chosen >= s.key.options.length)) throw new PlacementError('選項錯誤')
  const prev = s.result
  const status = judge(s.key.answer, chosen)
  const r: ItemResult = prev
    ? { ...prev, chosen, status, source: 'manual', at: Date.now(), prereq: status === 'correct' && prev.errorType !== 'concept' ? null : prev.prereq }
    : { status, chosen, steps: [], firstWrongStep: null, errorType: null, note: '手動輸入', prereq: null, source: 'manual', at: Date.now() }
  await commit(w, new Map([[no, r]]), 'manual')
}

