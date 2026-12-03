// 拍照批改與下一步推薦（純函式）
//
// 判分：選項以劃記影像判讀為準，讀不到才用 AI 讀的；對錯一律跟題庫答案比。
// 前置缺口：第一個錯的步驟如果綁了前置能力（教材印出的「↺ 卡住先複習」），而且 AI 判斷是觀念錯（不是粗心），
//           就記成前置缺口——這是分段引導作答的用意：錯在哪一步，就知道是哪個舊章節不穩。
// 推薦：先補前置 → 看講解（觀念錯但不是前置問題）→ 照順序寫下一節 → 全部寫完就重測。

import type { Section, StepGuide } from './workbook'
import { clipMath, wrapLatexRuns } from './mathify'

export type ErrorType = 'concept' | 'careless' | null
export type ItemResult = {
  status: 'correct' | 'wrong' | 'blank'
  chosen: number | null
  steps: { text: string; ok: boolean | null }[]
  firstWrongStep: number | null       // 從 1 起算
  errorType: ErrorType
  note: string                        // ≤24 字
  prereq: string | null               // 判斷出的前置缺口（skill key）
  source: 'scan' | 'manual'
  at: number
}

export type AIRead = { chosen?: string | null; steps?: { text?: unknown; ok?: unknown }[]; firstWrongStep?: unknown; errorType?: unknown; note?: unknown }

const LETTERS = 'ABCDE'

export function judge(answer: number, chosen: number | null): ItemResult['status'] {
  return chosen == null ? 'blank' : chosen === answer ? 'correct' : 'wrong'
}

/** 第一個錯的步驟 → 它綁的前置能力（觀念錯才算） */
export function prereqFromStep(guide: StepGuide[], firstWrongStep: number | null, errorType: ErrorType): string | null {
  if (!firstWrongStep || errorType !== 'concept') return null
  return guide[firstWrongStep - 1]?.prereq ?? null
}

/** 合併劃記判讀與 AI 判讀，產生一題的結果 */
export function buildResult(sec: Pick<Section, 'key'>, omrChosen: number | null | undefined, ai: AIRead | undefined, at: number): ItemResult {
  const k = sec.key
  const letter = typeof ai?.chosen === 'string' ? LETTERS.indexOf(ai.chosen.trim().toUpperCase().replace(/[()（）]/g, '')) : -1
  const chosen = omrChosen ?? (letter >= 0 && letter < k.options.length ? letter : null)
  const status = judge(k.answer, chosen)
  const steps = (Array.isArray(ai?.steps) ? ai!.steps : []).slice(0, k.guide.length).map(s => ({
    text: typeof s.text === 'string' ? s.text.slice(0, 80) : '',
    ok: typeof s.ok === 'boolean' ? s.ok : null,
  }))
  const fw = Number(ai?.firstWrongStep)
  let firstWrongStep = Number.isInteger(fw) && fw >= 1 && fw <= k.guide.length ? fw : null
  // 答對又沒有錯的步驟才算全對；答錯但 AI 沒指出步驟 → 取第一個標成錯的步驟
  if (!firstWrongStep && status === 'wrong') { const i = steps.findIndex(s => s.ok === false); firstWrongStep = i >= 0 ? i + 1 : null }
  const et = ai?.errorType === 'concept' || ai?.errorType === 'careless' ? ai.errorType : null
  const errorType: ErrorType = status === 'correct' && !firstWrongStep ? null : (et ?? (firstWrongStep ? 'concept' : null))
  return {
    status, chosen, steps, firstWrongStep, errorType,
    note: typeof ai?.note === 'string' ? clipMath(wrapLatexRuns(ai.note), 40) : (ai ? '' : '只判讀劃記'),
    prereq: status === 'correct' && errorType !== 'concept' ? null : prereqFromStep(k.guide, firstWrongStep, errorType),
    source: 'scan', at,
  }
}

/** 熟練度更新（0–1，指數平均；答對往 1、答錯往 0） */
/**
 * 熟練度更新（BKT，貝氏知識追蹤）：檢測算出的節點精熟機率當起始值 P(L0)，
 * 每次作答先用失誤率／猜對率做貝氏更新，再加上「這次練習學會」的機率。
 */
export const BKT = { slip: 0.1, guess: 0.2, learn: 0.1 }
export function nextMastery(prev: number | undefined, correct: boolean, prm = BKT): number {
  const p = prev ?? 0.3
  const post = correct
    ? (p * (1 - prm.slip)) / (p * (1 - prm.slip) + (1 - p) * prm.guess)
    : (p * prm.slip) / (p * prm.slip + (1 - p) * (1 - prm.guess))
  const next = post + (1 - post) * prm.learn
  return Math.round(Math.min(0.99, Math.max(0.01, next)) * 1000) / 1000
}

export type Rec = { kind: 'prereq_review' | 'online_lesson' | 'workbook_section' | 'retake'; target: Record<string, unknown>; reason: string; priority: number }

/**
 * 下一步推薦（依優先順序）：
 * 1. 卡在前置觀念的題 → 先補那個舊章節（線上講解，P4 虛擬老師）
 * 2. 觀念錯、但不是前置問題 → 看這一節的講解
 * 3. 還沒批改的小節 → 照順序寫下一節（最多列 2 節）
 * 4. 全部批改完 → 重測（看準備度有沒有上升）
 */
export function recommend(sections: (Section & { result?: ItemResult })[], workbookId: string, opts: { deferPrereq?: boolean } = {}): Rec[] {
  const out: Rec[] = []
  const seenPre = new Set<string>()
  for (const s of sections) {
    const r = s.result
    if (!r || r.status === 'correct') continue
    if (r.prereq && !seenPre.has(r.prereq)) {
      seenPre.add(r.prereq)
      const step = r.firstWrongStep ? s.key.guide[r.firstWrongStep - 1] : undefined
      out.push({
        // 考前衝刺：舊章節缺口照記，但排到考後（優先度降到寫下一節之後）
        kind: 'prereq_review', priority: (opts.deferPrereq ? 40 : 90) - out.length,
        target: { skill: r.prereq, workbookId, section: s.no, step: r.firstWrongStep, ...(opts.deferPrereq ? { afterExam: true } : {}) },
        reason: opts.deferPrereq
          ? `考後再補：第 ${s.no} 節卡在${step?.prereqLabel ? `「${step.prereqLabel}」` : '前置觀念'}`
          : `第 ${s.no} 節卡在「${step?.label ?? '步驟'}」，先補${step?.prereqLabel ? `「${step.prereqLabel}」` : '前置觀念'}`,
      })
    } else if (r.errorType === 'concept' || r.status === 'blank') {
      out.push({
        kind: 'online_lesson', priority: 70 - out.length,
        target: { skill: s.skill, workbookId, section: s.no },
        reason: `第 ${s.no} 節「${s.name}」${r.status === 'blank' ? '沒寫' : '觀念要再看一次'}`,
      })
    }
  }
  const todo = sections.filter(s => !s.result)
  for (const s of todo.slice(0, 2)) {
    out.push({ kind: 'workbook_section', priority: Math.max(31, 50 - s.no), target: { workbookId, section: s.no }, reason: `接下來寫第 ${s.no} 節「${s.name}」` })
  }
  if (!todo.length && sections.length) {
    out.push({ kind: 'retake', priority: 30, target: { workbookId }, reason: '這份教材寫完了，重測看看準備度' })
  }
  return out.sort((a, b) => b.priority - a.priority)
}

export function workbookStatus(sections: { result?: ItemResult }[], current: string): string {
  const n = sections.filter(s => s.result).length
  if (n && n >= sections.length) return 'graded'
  if (n) return 'grading'
  return current
}
