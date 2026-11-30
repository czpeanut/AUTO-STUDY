// 教材講解內容的整理（純函式）：AI 產生的觀念講解、例題詳解、分段引導步驟，逐項檢查後才用。
// 原則：AI 只提供文字與圖解資料；答案一律跟題庫比，對不上的詳解直接丟掉。

import { cleanCard, type ConceptCard } from './concept'
import { autoMath, clipMath, wrapLatexRuns } from './mathify'
import type { StepGuide, WorkedStep } from './workbook'

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
type O = Record<string, unknown>

export type Lesson = { card: ConceptCard; pitfalls: string[] }

/** 觀念講解：圖解觀念卡＋1–3 條常見錯誤 */
export function cleanLesson(raw: unknown, fallbackTitle: string): Lesson | null {
  const o = (raw ?? {}) as O
  const rawCard = ((o.card ?? o) ?? {}) as O
  // cleanCard（快照）會把重點截在 40 字、公式截在 80 字，先自己處理好，免得切斷 LaTeX
  const card = cleanCard({
    ...rawCard,
    formula: fitFormula(typeof rawCard.formula === 'string' ? rawCard.formula : ''),
    points: arr(rawCard.points).map(p => clipMath(wrapLatexRuns(typeof p === 'string' ? p : ''), 40)),
  }, fallbackTitle)
  if (!card) return null
  // 比較表的格子是純文字顯示，LaTeX 要自己包 $
  if (card.visual?.type === 'table') card.visual = { ...card.visual, head: card.visual.head.map(autoMath), rows: card.visual.rows.map(r => r.map(autoMath)) }
  const pitfalls = arr(o.pitfalls).map(p => clipMath(wrapLatexRuns(typeof p === 'string' ? p : ''), 60)).filter(Boolean).slice(0, 3)
  return { card, pitfalls }
}

/** 公式太長（>78 字）時只留前面幾段（以逗號、分號分段）；第一段就太長就不放 */
export function fitFormula(f: string, max = 78): string {
  const t = f.trim()
  if (t.length <= max) return t
  let out = ''
  for (const part of t.split(/\s*(?:,\\[ ;]|,\s|，|；|;)\s*/)) {
    const next = out ? `${out},\\ ${part}` : part
    if (next.length > max) break
    out = next
  }
  return out
}

/** 快取裡的舊例題詳解也套修補（沒加 $ 的 LaTeX、$ 不成對） */
export function fixWorked(w: WorkedStep[] | undefined): WorkedStep[] | undefined {
  return w?.map(s => ({ ...s, text: clipMath(wrapLatexRuns(s.text), 160) }))
}

/** 快取裡的舊講解也套同樣的修補（格子補 $、$ 成對、公式過長） */
export function fixLesson(l: Lesson): Lesson {
  const card = { ...l.card, formula: l.card.formula ? fitFormula(l.card.formula) || undefined : undefined, points: l.card.points.map(p => clipMath(wrapLatexRuns(p), 60)) }
  if (card.visual?.type === 'table') card.visual = { ...card.visual, head: card.visual.head.map(autoMath), rows: card.visual.rows.map(r => r.map(autoMath)) }
  return { card, pitfalls: (l.pitfalls ?? []).map(p => clipMath(wrapLatexRuns(p), 60)).filter(Boolean) }
}

/** 字母 → 選項序號（A=0）；不合法回 -1 */
export function letterIndex(v: unknown, n: number): number {
  const t = typeof v === 'string' ? v.trim().toUpperCase().replace(/[()（）\s]/g, '') : ''
  const i = 'ABCDE'.indexOf(t)
  return t.length === 1 && i >= 0 && i < n ? i : -1
}

/**
 * 例題分步詳解：2–6 步，每步 ≤120 字＋為什麼（≤16 字）；AI 算出的答案必須等於題庫答案，否則整份不用。
 */
export function cleanWorked(raw: unknown, answer: number, nOptions: number): WorkedStep[] | null {
  const o = (raw ?? {}) as O
  if (letterIndex(o.answer, nOptions) !== answer) return null
  const steps = arr(o.steps).map(s => ({ text: clipMath(wrapLatexRuns(str((s as O).text, 200)), 160), why: str((s as O).why, 16) })).filter(s => s.text)
  return steps.length >= 2 ? steps.slice(0, 6) : null
}

/**
 * 分段引導步驟：2–4 步標題（4–14 字、不可含答案），每步可綁一個前置能力，只能從候選清單挑。
 */
export function cleanGuide(raw: unknown, candidates: Map<string, string>, answerText: string): StepGuide[] | null {
  const ans = answerText.replace(/\s|\$/g, '')
  const steps = arr(raw).map(s => {
    const label = str((s as O).label, 16)
    const id = str((s as O).prereq, 10)
    return { label, prereq: id && candidates.has(id) ? candidates.get(id)! : null }
  }).filter(s => s.label && !(ans.length >= 2 && s.label.replace(/\s|\$/g, '').includes(ans)))
  return steps.length >= 2 ? steps.slice(0, 4) : null
}
