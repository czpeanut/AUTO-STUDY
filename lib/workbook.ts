// 專屬教材（純函式）：依檢測結果排出小節、版面幾何（列印與拍照閱卷共用）
//
// 一份教材＝
//   前置補強區：檢測或上一份教材發現「之前章節沒學好」的能力，每個一小節
//   本輪重點區：範圍內的弱點題型（答錯優先，其次沒測到），每個一小節
// 每一小節＝ 觀念講解（圖解觀念卡＋常見錯誤）→ 例題（分步詳解）→ 題型關鍵題（分段引導作答欄＋劃記圈）
// 關鍵題的每一步都綁一個前置能力：拍照閱卷時第一個錯的步驟 → 直接知道是哪個舊章節不穩（P3）。
//
// 版面幾何、定位符、頁碼條碼沿用 Self-learning-sys lib/workbook.ts（同一套 scan.ts 可讀）。

import type { ConceptCard } from './concept'
import type { SkillResult, GapResult } from './placement'
import type { ItemResult } from './grading'

// ── 版面幾何（mm，A4 直式）：列印頁、掃描校正共用 ──
export const PAGE_W = 210
export const PAGE_H = 297
/** 四角定位方塊：邊長 8mm；左上是中空方框（判斷方向用），其他三個實心 */
export const FID_SIZE = 8
export const FID_HOLE = 4
export const FID_CENTERS: [number, number][] = [[9, 9], [201, 9], [201, 288], [9, 288]]
/** 頁碼條碼：10 格（5 位頁碼＋5 位反碼），每格 4mm、間距 5mm */
export const CODE_Y = 9
export const CODE_X0 = 140
export const CODE_STEP = 5
export const CODE_CELL = 4
export const CODE_BITS = 10
export const MAX_PAGES = 31
/** 內容區 */
export const CONTENT = { x: 18, y: 26, w: 174, h: 252 }
/** 劃記圈直徑 */
export const BUBBLE_D = 5.5
export const LETTERS = ['A', 'B', 'C', 'D', 'E']

export type Rect = { x: number; y: number; w: number; h: number }
export type LayoutRegion = { no: number; box: Rect; steps: Rect[]; bubbles: { x: number; y: number }[] }
export type Layout = { pages: { page: number; regions: LayoutRegion[] }[]; total: number }

// ── 內容 ──
export type WbQuestion = {
  qid: string; stem: string; options: string[]; cite: string; difficulty: number | null
  images?: string[]; optionImages?: (string | null)[]
  answer: number                     // 只在伺服器與閱卷後給學生
}
/** 分段引導作答欄的一步：標題＋這一步靠的前置能力（skill key；null＝本單元觀念） */
export type StepGuide = { label: string; prereq: string | null; prereqLabel?: string | null }   // prereqLabel 只在送到瀏覽器時填
/** 例題詳解的一步 */
export type WorkedStep = { text: string; why: string }

export type Section = {
  no: number                         // 小節序號（從 1）
  kind: 'prereq' | 'core'
  skill: string
  book: string
  unit: string
  unitTitle: string
  name: string                       // 題型名稱
  desc: string
  reason?: string                    // 為什麼排這一節（前置補強：在哪個題型卡住）
  lesson?: ConceptCard               // 圖解觀念卡
  pitfalls?: string[]                // 常見錯誤
  example?: WbQuestion & { worked?: WorkedStep[] }
  key: WbQuestion & { no: number; guide: StepGuide[] }   // no＝全卷題號（作答區、掃描用）
  prepared?: boolean                 // AI 講解、詳解、步驟已準備
  result?: ItemResult                // 拍照批改結果（P3）
}

export type PlannedSection = Pick<Section, 'kind' | 'skill' | 'book' | 'unit' | 'unitTitle' | 'name' | 'desc' | 'reason'>

export const MAX_CORE = 12
export const MAX_PREREQ = 6
const MIN_CORE = 6

/**
 * 依檢測結果排小節：前置缺口在前（同一能力只排一次），再來答錯的、沒測到的；
 * 重點題型不到 MIN_CORE 個時補已答對的（鞏固）。
 */
export function planSections(input: {
  skills: SkillResult[]
  gaps: GapResult[]
  openGaps?: { skill: string; foundIn: string | null }[]     // 資料庫裡還沒補的前置缺口（含以前的）
  describe: (skill: string) => { unitTitle: string; name: string; desc: string } | null
}): PlannedSection[] {
  const out: PlannedSection[] = []
  const seen = new Set<string>()
  const nameOf = (s: string) => input.describe(s)?.name ?? ''
  const gapList = [...input.gaps.map(g => ({ skill: g.skill, foundIn: g.foundIn })), ...(input.openGaps ?? [])]
  for (const g of gapList) {
    if (seen.has(g.skill) || out.length >= MAX_PREREQ) continue
    const d = input.describe(g.skill)
    if (!d) continue
    seen.add(g.skill)
    const [book, unit] = splitSkill(g.skill)
    out.push({ kind: 'prereq', skill: g.skill, book, unit, unitTitle: d.unitTitle, name: d.name, desc: d.desc, reason: g.foundIn ? `做「${nameOf(g.foundIn)}」時卡在這裡` : '之前章節沒學穩' })
  }
  const rank = { weak: 0, untested: 1, ok: 2 } as const
  const ordered = [...input.skills].sort((a, b) => rank[a.status] - rank[b.status] || b.weight - a.weight)
  let core = 0
  for (const s of ordered) {
    if (core >= MAX_CORE) break
    if (s.status === 'ok' && core >= MIN_CORE) break
    if (seen.has(s.skill)) continue
    const d = input.describe(s.skill)
    if (!d) continue
    seen.add(s.skill)
    out.push({ kind: 'core', skill: s.skill, book: s.book, unit: s.unit, unitTitle: d.unitTitle, name: d.name, desc: d.desc, reason: s.status === 'ok' ? '鞏固' : undefined })
    core++
  }
  // 重點區依單元順序（書本順序），前置區維持原順序
  const pre = out.filter(x => x.kind === 'prereq')
  const cor = out.filter(x => x.kind === 'core')
  return [...pre, ...cor.sort((a, b) => a.unit.localeCompare(b.unit, 'zh-Hant', { numeric: true }))]
}

export const splitSkill = (skill: string): [string, string] => [skill.split('_')[0], skill.slice(skill.indexOf('_') + 1, skill.lastIndexOf(':'))]

/** 沒有 AI 時的分段步驟（只有標題，不綁前置） */
export function defaultGuide(difficulty: number | null): StepGuide[] {
  const d = difficulty ?? 2
  const labels = d <= 1 ? ['寫出用到的觀念', '計算並寫出答案'] : d === 2 ? ['寫出觀念或公式', '列式', '計算並寫出答案'] : ['寫出觀念或公式', '整理條件、列式', '計算', '檢查並寫出答案']
  return labels.map(label => ({ label, prereq: null }))
}

/** 學生端：關鍵題批改前不給答案；例題是詳解示範，答案照給（只在有通過驗算的詳解時才會有例題） */
export function publicSections(sections: Section[]) {
  return sections.map(s => ({
    ...s,
    key: { ...s.key, answer: s.result ? s.key.answer : null },
  }))
}

// ── 頁碼條碼：5 位頁碼（1–31）＋ 5 位反碼 ──
const HALF = CODE_BITS / 2
export function encodePage(n: number): boolean[] {
  const v = Math.max(1, Math.min(MAX_PAGES, Math.round(n)))
  const bits = Array.from({ length: HALF }, (_, i) => ((v >> (HALF - 1 - i)) & 1) === 1)
  return [...bits, ...bits.map(b => !b)]
}
export function decodePage(bits: boolean[]): number | null {
  if (bits.length !== CODE_BITS) return null
  for (let i = 0; i < HALF; i++) if (bits[i] === bits[i + HALF]) return null
  const v = bits.slice(0, HALF).reduce((s, b) => s * 2 + (b ? 1 : 0), 0)
  return v >= 1 ? v : null
}

/** 教材代碼（印在每頁，6 碼，避開易混淆字元） */
export function workbookCode(rand: () => number = Math.random): string {
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  return Array.from({ length: 6 }, () => A[Math.floor(rand() * A.length)]).join('')
}

/** 版面檢查：每個作答區要有步驟列與劃記圈，且都在內容區裡 */
export function validLayout(l: Layout, keyNos: number[]): boolean {
  if (!l || !Array.isArray(l.pages) || l.total !== l.pages.length || l.total < 1 || l.total > MAX_PAGES) return false
  const nos = l.pages.flatMap(p => p.regions.map(r => r.no))
  if (new Set(nos).size !== nos.length || !keyNos.every(n => nos.includes(n))) return false
  const inPage = (r: Rect) => r.x >= 0 && r.y >= 0 && r.x + r.w <= PAGE_W + 0.5 && r.y + r.h <= PAGE_H + 0.5
  return l.pages.every(p => p.regions.every(r => inPage(r.box) && r.steps.length >= 1 && r.bubbles.length >= 2 && r.steps.every(inPage)))
}
