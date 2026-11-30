// 板書腳本（純函式）：沂彥的講解＝一段段「旁白＋表情＋板書動作」。
// 板書規格沿用 Teacher-manage 的三色粉筆：白＝一般、黃＝重點、紅＝答案框；左上標題、算式一行一行寫、右下速解口訣。
// AI 只產生資料，畫面（components/teacher/Chalkboard.tsx）自己畫；圖解沿用 lib/concept.ts 的 Visual。

import { cleanVisual, type Visual } from './concept'
import { clipMath, wrapLatexRuns } from './mathify'

export const EMOTIONS = ['smile', 'happy', 'surprised', 'explain', 'think', 'shy', 'sad'] as const
export type Emotion = (typeof EMOTIONS)[number]
export const STRATEGIES = ['standard', 'rephrase', 'visual', 'prereq'] as const
export type Strategy = (typeof STRATEGIES)[number]
export const STRATEGY_LABEL: Record<Strategy, string> = { standard: '標準講法', rephrase: '換個說法', visual: '用圖解', prereq: '先補前置' }

export type BoardOp =
  | { op: 'title'; text: string }
  | { op: 'line'; text: string; color: 'white' | 'yellow' }
  | { op: 'note'; text: string }
  | { op: 'answer'; text: string }
  | { op: 'tip'; text: string }
  | { op: 'visual'; visual: Visual }

export type Beat = { say: string; emo: Emotion; board: BoardOp[] }
export type Script = { title: string; strategy: Strategy; beats: Beat[]; answer?: number }

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
type O = Record<string, unknown>
const tex = (v: unknown, max: number) => clipMath(wrapLatexRuns(str(v, max + 40)), max)

/** 旁白要能直接唸：拿掉 LaTeX 與 Markdown 符號 */
export function speakable(s: string): string {
  return s
    .replace(/\$([^$]*)\$/g, (_, m: string) => latexToSpeech(m))
    .replace(/[*_#`>|]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}
/** 常見 LaTeX → 中文唸法（只求唸得出來，不求完整） */
export function latexToSpeech(m: string): string {
  return m
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$2分之$1')
    .replace(/\\sqrt\{([^}]*)\}/g, '根號$1')
    .replace(/\^\{?2\}?/g, '平方').replace(/\^\{?3\}?/g, '立方').replace(/\^\{([^}]*)\}/g, '的$1次方').replace(/\^(\w)/g, '的$1次方')
    .replace(/\\times/g, '乘').replace(/\\div/g, '除以').replace(/\\cdot/g, '乘').replace(/\\pm/g, '正負')
    .replace(/\\neq/g, '不等於').replace(/\\le(q)?/g, '小於等於').replace(/\\ge(q)?/g, '大於等於').replace(/</g, '小於').replace(/>/g, '大於')
    .replace(/=/g, '等於').replace(/\+/g, '加').replace(/(?<=[\w)}])-(?=[\w({\\])/g, '減').replace(/-/g, '負')
    .replace(/\\left|\\right|\\[a-zA-Z]+/g, '').replace(/[{}]/g, '')
}

function cleanOp(raw: unknown): BoardOp | null {
  const o = (raw ?? {}) as O
  switch (o.op) {
    case 'title': { const text = str(o.text, 24); return text ? { op: 'title', text } : null }
    case 'line': { const text = tex(o.text, 120); return text ? { op: 'line', text, color: o.color === 'yellow' ? 'yellow' : 'white' } : null }
    case 'note': { const text = tex(o.text, 60); return text ? { op: 'note', text } : null }
    case 'answer': { const text = tex(o.text, 40); return text ? { op: 'answer', text } : null }
    case 'tip': { const text = tex(o.text, 40); return text ? { op: 'tip', text } : null }
    case 'visual': { const visual = cleanVisual(o.visual); return visual ? { op: 'visual', visual } : null }
  }
  return null
}

/**
 * 整理 AI 給的腳本：2–8 段，每段旁白 ≤120 字、板書 ≤4 個動作；整份板書最多 14 行（黑板放得下）。
 * expectAnswer：講的是選擇題時，AI 講出的答案（answer 欄位，選項序號）必須等於題庫答案，否則整份不用。
 */
export function cleanScript(raw: unknown, strategy: Strategy, expectAnswer?: { answer: number; n: number }): Script | null {
  const o = (raw ?? {}) as O
  if (expectAnswer) {
    const a = typeof o.answer === 'string' ? 'ABCDE'.indexOf(o.answer.trim().toUpperCase().replace(/[()（）]/g, '')) : -1
    if (a !== expectAnswer.answer) return null
  }
  let budget = 14
  const beats: Beat[] = arr(o.beats).slice(0, 8).map(b => {
    const bo = (b ?? {}) as O
    const board = arr(bo.board).slice(0, 4).map(cleanOp).filter((x): x is BoardOp => !!x).filter(op => (op.op === 'visual' ? (budget -= 4) : --budget) >= 0)
    const emo = EMOTIONS.includes(bo.emo as Emotion) ? (bo.emo as Emotion) : 'explain'
    return { say: str(bo.say, 120), emo, board }
  }).filter(b => b.say)
  if (beats.length < 2) return null
  return { title: str(o.title, 24) || '講解', strategy, beats, ...(expectAnswer ? { answer: expectAnswer.answer } : {}) }
}

/** 給 AI 的板書規格 */
export const BOARD_SPEC = `board 動作（每段 0–4 個，整份 ≤14 行，黑板放得下）：
- {"op":"title","text":"…"}　標題 ≤12 字（白粉筆）
- {"op":"line","text":"…","color":"white|yellow"}　一行算式或關鍵字，數學用 $…$；yellow＝重點（黃粉筆），一般用 white
- {"op":"note","text":"…"}　小字補充 ≤30 字
- {"op":"answer","text":"…"}　紅粉筆框起來的答案或結論 ≤20 字
- {"op":"tip","text":"…"}　右下角速解口訣 ≤20 字
- {"op":"visual","visual":{…}}　圖解（格式同觀念卡 visual），一份最多 1 個`
