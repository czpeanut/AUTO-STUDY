// 板書腳本（純函式）：沂彥的講解＝一段段「旁白＋表情＋板書動作」。
// 升級為俐落向量動態板書（v4）：支援語音時間錨點 [[@id]]、局部標註 mark/point、多幕清場 clear、
// 數學程式精算函數圖 plot、物理受力向量圖 vector，並完全向下相容既有板書動作與單元測試。

import { cleanVisual, type Visual } from './concept'
import { sampleFunctionPath } from './board-plot'
import { clipMath, wrapLatexRuns } from './mathify'

export const EMOTIONS = ['smile', 'happy', 'surprised', 'explain', 'think', 'shy', 'sad'] as const
export type Emotion = (typeof EMOTIONS)[number]
export const STRATEGIES = ['standard', 'rephrase', 'visual', 'prereq'] as const
export type Strategy = (typeof STRATEGIES)[number]
export const STRATEGY_LABEL: Record<Strategy, string> = { standard: '標準講法', rephrase: '換個說法', visual: '用圖解', prereq: '先補前置' }

export type BoardColor = 'white' | 'yellow' | 'sky' | 'red' | 'emerald'
export type MarkStyle = 'highlight' | 'underline' | 'circle' | 'cross-out'
export type BoardZone = 'left' | 'main'

export type PlotFunc = {
  id?: string
  expr?: string
  points?: [number, number][]
  label?: string
  color?: BoardColor
  dashed?: boolean
}

export type PlotMark = {
  id?: string
  x: number
  y: number
  label?: string
  color?: BoardColor
  projectAxes?: boolean
}

export type VectorBody = {
  id?: string
  x: number
  y: number
  shape?: 'box' | 'ball' | 'point' | 'wall'
  label?: string
  color?: BoardColor
  toX?: number
  toY?: number
  bounce?: boolean
}

export type VectorArrow = {
  id?: string
  body?: string
  from?: [number, number]
  dx: number
  dy: number
  label?: string
  color?: BoardColor
  dashed?: boolean
}

export type VectorTrajectory = {
  id?: string
  points: [number, number][]
  label?: string
  color?: BoardColor
  dashed?: boolean
}

export type VectorSwarm = {
  count?: number
  fromX: number
  toX: number
  yRange: [number, number]
  color?: BoardColor
  arrowColor?: BoardColor
  sumLabel?: string
  sumColor?: BoardColor
}

export type EqTerm = {
  tex: string
  color?: BoardColor
  moveTo?: 'left' | 'right'
  flippedTex?: string
}

export type BoardOp =
  | { op: 'title'; id?: string; zone?: BoardZone; text: string }
  | { op: 'line'; id?: string; zone?: BoardZone; text: string; color: BoardColor }
  | { op: 'note'; id?: string; zone?: BoardZone; text: string }
  | { op: 'answer'; id?: string; zone?: BoardZone; text: string }
  | { op: 'tip'; id?: string; zone?: BoardZone; text: string }
  | { op: 'visual'; id?: string; zone?: BoardZone; visual: Visual }
  /** 十字交乘：左欄是首項的兩個因式、右欄是常數項的兩個因式，交叉相乘加起來＝一次項 */
  | { op: 'cross'; id?: string; zone?: BoardZone; left: [string, string]; right: [string, string]; check?: string; result?: string }
  /** 動態等式移項變號：不同顏色標記移項，並以弧線飛越等號與變號落位 */
  | { op: 'eq'; id?: string; zone?: BoardZone; lhs: EqTerm[]; rhs: EqTerm[]; note?: string; result?: string }
  /** 對既有元素畫螢光、底線、圈選或交叉劃除 */
  | { op: 'mark'; id?: string; target: string; style: MarkStyle; color?: BoardColor }
  /** 移動白板光筆游標指向既有元素 */
  | { op: 'point'; id?: string; target: string }
  /** 局部清場：清除目前黑板上不在 keep 名單內的元素，釋放空間給下一幕 */
  | { op: 'clear'; keep?: string[] }
  /** 精算函數／關係曲線圖 */
  | {
      op: 'plot'
      id?: string
      zone?: BoardZone
      xDomain: [number, number]
      yDomain: [number, number]
      xLabel?: string
      yLabel?: string
      showGrid?: boolean
      funcs: PlotFunc[]
      marks?: PlotMark[]
    }
  /** 物理受力與運動軌跡向量圖（0..100 場景座標） */
  | {
      op: 'vector'
      id?: string
      zone?: BoardZone
      inclineAngle?: number
      groundY?: number
      zoomOut?: boolean
      bodies: VectorBody[]
      arrows?: VectorArrow[]
      trajectories?: VectorTrajectory[]
      swarm?: VectorSwarm
    }

export type Beat = { say: string; emo: Emotion; board: BoardOp[] }
export type Script = { title: string; strategy: Strategy; beats: Beat[]; answer?: number }

const COLORS: readonly BoardColor[] = ['white', 'yellow', 'sky', 'red', 'emerald']
const MARK_STYLES: readonly MarkStyle[] = ['highlight', 'underline', 'circle', 'cross-out']
const ID_RE = /^[a-zA-Z0-9_-]{1,24}$/
const CUE_RE = /\[\[@([a-zA-Z0-9_-]{1,24})\]\]/g
const PAUSE_CHAR_RE = /[，、：；。！？!?…,.]/

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
type O = Record<string, unknown>
const tex = (v: unknown, max: number) => clipMath(wrapLatexRuns(str(v, max + 40)), max)

const cleanId = (v: unknown) => {
  const s = str(v, 24)
  return ID_RE.test(s) ? s : undefined
}
const cleanZone = (v: unknown): BoardZone | undefined => (v === 'left' || v === 'main' ? v : undefined)
const cleanColor = (v: unknown): BoardColor | undefined => (COLORS.includes(v as BoardColor) ? (v as BoardColor) : undefined)

function withMeta<T extends object>(obj: T, o: O): T & { id?: string; zone?: BoardZone } {
  const id = cleanId(o.id)
  const zone = cleanZone(o.zone)
  return { ...obj, ...(id ? { id } : {}), ...(zone ? { zone } : {}) }
}

/** 移除旁白內的 [[@id]] 時間錨點標記，保留乾淨可讀文字 */
export function stripCues(s: string): string {
  return s.replace(CUE_RE, '').replace(/[^\S\n]{2,}/g, ' ').trim()
}

/** 旁白要能直接唸：拿掉時間錨點、LaTeX 與 Markdown 符號 */
export function speakable(s: string): string {
  return stripCues(s)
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

function speechWeight(chunk: string): number {
  const spoken = speakable(chunk)
  let w = 0
  for (const ch of spoken) {
    if (PAUSE_CHAR_RE.test(ch)) w += 2.2
    else if (/\s/.test(ch)) w += 0.2
    else w += 1
  }
  return w
}

/** 解析旁白中的 [[@id]] 時間錨點，依發音音節與標點停頓權重計算比例時間 (0..0.95) */
export function extractCues(say: string): {
  displaySay: string
  speechText: string
  cues: { id: string; ratio: number }[]
} {
  const chunks: string[] = []
  const ids: string[] = []
  let last = 0
  for (const m of say.matchAll(CUE_RE)) {
    const idx = m.index ?? 0
    chunks.push(say.slice(last, idx))
    ids.push(m[1])
    last = idx + m[0].length
  }
  chunks.push(say.slice(last))

  const displaySay = stripCues(say)
  const speechText = speakable(say)
  if (!ids.length) return { displaySay, speechText, cues: [] }

  const weights = chunks.map(speechWeight)
  const total = weights.reduce((a, b) => a + b, 0)
  const cues: { id: string; ratio: number }[] = []
  let cum = 0
  let prevRatio = -0.02
  for (let i = 0; i < ids.length; i++) {
    cum += weights[i]
    let ratio = total > 0 ? Math.min(0.95, Math.max(0, cum / total)) : 0
    if (ratio <= prevRatio + 0.005) ratio = Math.min(0.95, prevRatio + 0.015)
    prevRatio = ratio
    cues.push({ id: ids[i], ratio })
  }
  return { displaySay, speechText, cues }
}

export type ScheduledOp = { op: BoardOp; atMs: number; drawMs: number }

const isDiagramOp = (op: BoardOp) => op.op === 'visual' || op.op === 'cross' || op.op === 'plot' || op.op === 'vector'

/** 依旁白時長與 [[@id]] 錨點排程本段板書的精準動畫時間點 */
export function scheduleBeatOps(beat: Beat, durationMs: number): ScheduledOp[] {
  const dur = Math.max(400, durationMs)
  const n = beat.board.length
  if (!n) return []
  const { cues } = extractCues(beat.say)
  const cueMap = new Map<string, number>()
  for (const c of cues) if (!cueMap.has(c.id)) cueMap.set(c.id, c.ratio)

  const slot = dur / n
  const defaultSpan = dur * 0.82
  let fallbackCount = 0
  const fallbackIndices = new Set<number>()
  const producedIds = new Set<string>()
  for (const op of beat.board) if ('id' in op && op.id) producedIds.add(op.id)

  beat.board.forEach((op, idx) => {
    const ownId = 'id' in op ? op.id : undefined
    const hasOwn = ownId ? cueMap.has(ownId) : false
    const hasTarget = (op.op === 'mark' || op.op === 'point') && cueMap.has(op.target)
    if (!hasOwn && !hasTarget) fallbackIndices.add(idx)
  })
  const fbTotal = Math.max(1, fallbackIndices.size)

  const out: { item: ScheduledOp; order: number }[] = []
  beat.board.forEach((op, idx) => {
    const drawMs = op.op === 'eq'
      ? Math.min(4400, Math.max(2600, dur * 0.78))
      : isDiagramOp(op)
        ? Math.min(4800, Math.max(2400, dur * 0.72))
        : op.op === 'mark'
          ? Math.min(950, Math.max(480, slot * 0.8))
          : op.op === 'point' || op.op === 'clear'
            ? 280
            : Math.min(1400, Math.max(520, slot * 0.95))

    const ownId = 'id' in op ? op.id : undefined
    let atMs: number
    if (ownId && cueMap.has(ownId)) {
      atMs = cueMap.get(ownId)! * dur
    } else if ((op.op === 'mark' || op.op === 'point') && cueMap.has(op.target)) {
      const base = cueMap.get(op.target)! * dur
      // 若同一段先寫出 target 再標註它，讓標註稍後於寫字啟動
      atMs = producedIds.has(op.target) ? Math.min(dur * 0.96, base + Math.min(450, drawMs * 0.65)) : base
    } else {
      atMs = (fallbackCount++ * defaultSpan) / fbTotal
    }

    out.push({ item: { op, atMs: Math.max(0, Math.round(atMs)), drawMs: Math.round(drawMs) }, order: idx })
  })

  out.sort((a, b) => a.item.atMs - b.item.atMs || a.order - b.order)
  return out.map(x => x.item)
}

function cleanPair(v: unknown): [number, number] | null {
  if (!Array.isArray(v) || v.length !== 2) return null
  const x = num(v[0]), y = num(v[1])
  return x != null && y != null ? [x, y] : null
}

function cleanPairs(v: unknown, max: number): [number, number][] {
  return arr(v).slice(0, max).map(cleanPair).filter((p): p is [number, number] => !!p)
}

function cleanPlot(o: O): BoardOp | null {
  const xd = cleanPair(o.xDomain), yd = cleanPair(o.yDomain)
  if (!xd || !yd || xd[1] <= xd[0] || yd[1] <= yd[0]) return null
  const funcs: PlotFunc[] = []
  for (const raw of arr(o.funcs).slice(0, 5)) {
    const f = (raw ?? {}) as O
    const expr = str(f.expr, 120)
    const points = cleanPairs(f.points, 60)
    let valid = points.length >= 2
    if (!valid && expr) {
      const test = sampleFunctionPath({ expr, xDomain: xd, yDomain: yd, width: 320, height: 220, pad: 24, samples: 40 })
      valid = test.d.length > 0
    }
    if (!valid) continue
    const id = cleanId(f.id)
    const label = str(f.label, 32)
    const color = cleanColor(f.color)
    funcs.push({
      ...(id ? { id } : {}),
      ...(expr ? { expr } : {}),
      ...(points.length >= 2 ? { points } : {}),
      ...(label ? { label } : {}),
      ...(color ? { color } : {}),
      ...(f.dashed === true ? { dashed: true } : {}),
    })
  }
  const marks: PlotMark[] = []
  for (const raw of arr(o.marks).slice(0, 8)) {
    const m = (raw ?? {}) as O
    const x = num(m.x), y = num(m.y)
    if (x == null || y == null) continue
    const id = cleanId(m.id)
    const label = str(m.label, 28)
    const color = cleanColor(m.color)
    marks.push({
      ...(id ? { id } : {}),
      x, y,
      ...(label ? { label } : {}),
      ...(color ? { color } : {}),
      ...(m.projectAxes === true ? { projectAxes: true } : {}),
    })
  }
  if (!funcs.length && !marks.length) return null
  const xLabel = str(o.xLabel, 12), yLabel = str(o.yLabel, 12)
  return withMeta({
    op: 'plot' as const,
    xDomain: xd,
    yDomain: yd,
    ...(xLabel ? { xLabel } : {}),
    ...(yLabel ? { yLabel } : {}),
    ...(o.showGrid === true ? { showGrid: true } : {}),
    funcs,
    ...(marks.length ? { marks } : {}),
  }, o)
}

function cleanVector(o: O): BoardOp | null {
  const bodies: VectorBody[] = []
  for (const raw of arr(o.bodies).slice(0, 6)) {
    const b = (raw ?? {}) as O
    const x = num(b.x), y = num(b.y)
    if (x == null || y == null || x < -20 || x > 120 || y < -20 || y > 120) continue
    const id = cleanId(b.id)
    const shape = b.shape === 'box' || b.shape === 'ball' || b.shape === 'point' || b.shape === 'wall' ? b.shape : undefined
    const label = str(b.label, 24)
    const color = cleanColor(b.color)
    const rawToX = num(b.toX), rawToY = num(b.toY)
    const toX = rawToX != null && rawToX >= -20 && rawToX <= 120 ? rawToX : undefined
    const toY = rawToY != null && rawToY >= -20 && rawToY <= 120 ? rawToY : undefined
    bodies.push({
      ...(id ? { id } : {}),
      x, y,
      ...(shape ? { shape } : {}),
      ...(label ? { label } : {}),
      ...(color ? { color } : {}),
      ...(toX != null ? { toX } : {}),
      ...(toY != null ? { toY } : {}),
      ...(b.bounce === true ? { bounce: true } : {}),
    })
  }
  const arrows: VectorArrow[] = []
  for (const raw of arr(o.arrows).slice(0, 8)) {
    const a = (raw ?? {}) as O
    const dx = num(a.dx), dy = num(a.dy)
    if (dx == null || dy == null || (dx === 0 && dy === 0)) continue
    const body = cleanId(a.body)
    const from = cleanPair(a.from)
    if (!body && !from) continue
    const id = cleanId(a.id)
    const label = str(a.label, 28)
    const color = cleanColor(a.color)
    arrows.push({
      ...(id ? { id } : {}),
      ...(body ? { body } : {}),
      ...(from ? { from } : {}),
      dx, dy,
      ...(label ? { label } : {}),
      ...(color ? { color } : {}),
      ...(a.dashed === true ? { dashed: true } : {}),
    })
  }
  const trajectories: VectorTrajectory[] = []
  for (const raw of arr(o.trajectories).slice(0, 6)) {
    const t = (raw ?? {}) as O
    const points = cleanPairs(t.points, 30)
    if (points.length < 2) continue
    const id = cleanId(t.id)
    const label = str(t.label, 28)
    const color = cleanColor(t.color)
    trajectories.push({
      ...(id ? { id } : {}),
      points,
      ...(label ? { label } : {}),
      ...(color ? { color } : {}),
      ...(t.dashed === true ? { dashed: true } : {}),
    })
  }
  let swarm: VectorSwarm | undefined
  if (o.swarm && typeof o.swarm === 'object') {
    const sw = o.swarm as O
    const fromX = num(sw.fromX), toX = num(sw.toX)
    const yr = cleanPair(sw.yRange)
    if (fromX != null && toX != null && yr && yr[1] > yr[0]) {
      const rawCount = num(sw.count)
      const count = rawCount != null ? Math.max(4, Math.min(20, Math.round(rawCount))) : undefined
      const color = cleanColor(sw.color)
      const arrowColor = cleanColor(sw.arrowColor)
      const sumLabel = str(sw.sumLabel, 28)
      const sumColor = cleanColor(sw.sumColor)
      swarm = {
        ...(count ? { count } : {}),
        fromX: Math.max(0, Math.min(100, fromX)),
        toX: Math.max(0, Math.min(100, toX)),
        yRange: [Math.max(5, Math.min(90, yr[0])), Math.max(10, Math.min(95, yr[1]))],
        ...(color ? { color } : {}),
        ...(arrowColor ? { arrowColor } : {}),
        ...(sumLabel ? { sumLabel } : {}),
        ...(sumColor ? { sumColor } : {}),
      }
    }
  }
  if (!bodies.length && !arrows.length && !trajectories.length && !swarm) return null
  const inclineAngle = num(o.inclineAngle)
  const groundY = num(o.groundY)
  return withMeta({
    op: 'vector' as const,
    ...(inclineAngle != null && inclineAngle >= 0 && inclineAngle <= 60 ? { inclineAngle } : {}),
    ...(groundY != null && groundY >= 0 && groundY <= 95 ? { groundY } : {}),
    ...(o.zoomOut === true ? { zoomOut: true } : {}),
    bodies,
    ...(arrows.length ? { arrows } : {}),
    ...(trajectories.length ? { trajectories } : {}),
    ...(swarm ? { swarm } : {}),
  }, o)
}

function flipSignTex(t: string): string {
  const s = t.trim()
  if (s.startsWith('+')) return `-${s.slice(1).trimStart()}`
  if (s.startsWith('-')) return `+${s.slice(1).trimStart()}`
  return `-${s}`
}

function cleanEqTerms(raw: unknown): EqTerm[] {
  const out: EqTerm[] = []
  for (const item of arr(raw).slice(0, 8)) {
    const t = (item ?? {}) as O
    const rawTex = str(t.tex, 36).replace(/\$/g, '').trim()
    if (!rawTex) continue
    const color = cleanColor(t.color)
    const moveTo = t.moveTo === 'left' || t.moveTo === 'right' ? t.moveTo : undefined
    const rawFlip = str(t.flippedTex, 36).replace(/\$/g, '').trim()
    const flippedTex = moveTo ? (rawFlip || flipSignTex(rawTex)) : undefined
    out.push({
      tex: rawTex,
      ...(color ? { color } : {}),
      ...(moveTo ? { moveTo } : {}),
      ...(flippedTex ? { flippedTex } : {}),
    })
  }
  return out
}

function cleanEq(o: O): BoardOp | null {
  const lhs = cleanEqTerms(o.lhs)
  const rhs = cleanEqTerms(o.rhs)
  if (!lhs.length || !rhs.length) return null
  const note = str(o.note, 20)
  const result = tex(o.result, 80)
  return withMeta({
    op: 'eq' as const,
    lhs,
    rhs,
    ...(note ? { note } : {}),
    ...(result ? { result } : {}),
  }, o)
}

export function cleanOp(raw: unknown): BoardOp | null {
  const o = (raw ?? {}) as O
  switch (o.op) {
    case 'title': { const text = tex(o.text, 40); return text ? withMeta({ op: 'title' as const, text }, o) : null }
    case 'line': {
      const text = tex(o.text, 120)
      if (!text) return null
      const color = cleanColor(o.color) ?? 'white'
      return withMeta({ op: 'line' as const, text, color }, o)
    }
    case 'note': { const text = tex(o.text, 60); return text ? withMeta({ op: 'note' as const, text }, o) : null }
    case 'answer': { const text = tex(o.text, 40); return text ? withMeta({ op: 'answer' as const, text }, o) : null }
    case 'tip': { const text = tex(o.text, 40); return text ? withMeta({ op: 'tip' as const, text }, o) : null }
    case 'visual': { const visual = cleanVisual(o.visual); return visual ? withMeta({ op: 'visual' as const, visual }, o) : null }
    case 'cross': {
      const l = arr(o.left).map(x => str(x, 12)).filter(Boolean), r = arr(o.right).map(x => str(x, 12)).filter(Boolean)
      if (l.length !== 2 || r.length !== 2) return null
      return withMeta({ op: 'cross' as const, left: [l[0], l[1]] as [string, string], right: [r[0], r[1]] as [string, string], check: tex(o.check, 40) || undefined, result: tex(o.result, 40) || undefined }, o)
    }
    case 'eq': return cleanEq(o)
    case 'mark': {
      const target = cleanId(o.target)
      const style = MARK_STYLES.includes(o.style as MarkStyle) ? (o.style as MarkStyle) : null
      if (!target || !style) return null
      const id = cleanId(o.id)
      const color = cleanColor(o.color)
      return { op: 'mark', ...(id ? { id } : {}), target, style, ...(color ? { color } : {}) }
    }
    case 'point': {
      const target = cleanId(o.target)
      if (!target) return null
      const id = cleanId(o.id)
      return { op: 'point', ...(id ? { id } : {}), target }
    }
    case 'clear': {
      const keep = arr(o.keep).map(cleanId).filter((x): x is string => !!x).slice(0, 8)
      return keep.length ? { op: 'clear', keep } : { op: 'clear' }
    }
    case 'plot': return cleanPlot(o)
    case 'vector': return cleanVector(o)
  }
  return null
}

/** 一對一家教口吻：AI 偶爾還是會冒出團班用語，改成對單一學生說話 */
export function oneOnOne(s: string): string {
  return s.replace(/各位同學|同學們|各位/g, '你').replace(/大家/g, '你').replace(/你們/g, '你').replace(/你你/g, '你')
}

const opCost = (op: BoardOp) => {
  if (op.op === 'mark' || op.op === 'point' || op.op === 'clear') return 0
  if (op.op === 'eq') return 2
  return isDiagramOp(op) ? 4 : 1
}

/**
 * 整理 AI 給的腳本：2–8 段，每段旁白 ≤120 字（含時間錨點最多 180 字）、每段內容板書 ≤4 個（含標註最多 8 個）；
 * 整份板書同時在場上限 14 行（遇 clear 局部清場後釋放空間）。
 * expectAnswer：講的是選擇題時，AI 講出的答案（answer 欄位，選項序號）必須等於題庫答案，否則整份不用。
 */
export function cleanScript(raw: unknown, strategy: Strategy, expectAnswer?: { answer: number; n: number }): Script | null {
  const o = (raw ?? {}) as O
  if (expectAnswer) {
    const a = typeof o.answer === 'string' ? 'ABCDE'.indexOf(o.answer.trim().toUpperCase().replace(/[()（）]/g, '')) : -1
    if (a !== expectAnswer.answer) return null
  }
  let budget = 14
  const idCosts = new Map<string, number>()

  const beats: Beat[] = arr(o.beats).slice(0, 8).map(b => {
    const bo = (b ?? {}) as O
    const board: BoardOp[] = []
    let contentOps = 0
    for (const rawOp of arr(bo.board).slice(0, 8)) {
      const op = cleanOp(rawOp)
      if (!op) continue
      const cost = opCost(op)
      if (op.op === 'clear') {
        const keepSet = new Set(op.keep ?? [])
        let kept = 0
        for (const [k, c] of [...idCosts.entries()]) {
          if (keepSet.has(k)) kept += c
          else idCosts.delete(k)
        }
        budget = Math.max(0, 14 - Math.min(14, kept))
        board.push(op)
        continue
      }
      if (cost > 0) {
        if (contentOps >= 4) continue
        if (budget < cost) continue
        budget -= cost
        contentOps++
        if ('id' in op && op.id) idCosts.set(op.id, cost)
      }
      board.push(op)
    }
    const emo = EMOTIONS.includes(bo.emo as Emotion) ? (bo.emo as Emotion) : 'explain'
    const rawSay = oneOnOne(str(bo.say, 180))
    const say = stripCues(rawSay) ? rawSay : ''
    return { say, emo, board }
  }).filter(b => b.say)
  if (beats.length < 2) return null
  return { title: str(o.title, 24) || '講解', strategy, beats, ...(expectAnswer ? { answer: expectAnswer.answer } : {}) }
}

/** 給 AI 的板書規格 */
export const BOARD_SPEC = `board 動作（每段內容型 0–4 個，搭配標註最多 8 個；同畫面 ≤14 行，可用 clear 換幕）：
- 每個元素都可加 "id":"s1"（英數底線減號，≤24字）與 "zone":"left|main"（有圖時圖放 left、算式放 main）；旁白 say 裡在唸到對應詞前插 [[@s1]] 即可音畫同步。
- {"op":"title","id":"t1","text":"…"}　標題 ≤12 字（白粉筆）
- {"op":"line","id":"s1","text":"…","color":"white|yellow|sky|emerald|red"}　一行算式或關鍵字，數學用 $…$；yellow＝重點
- {"op":"eq","id":"eq1","lhs":[{"tex":"2x^2"},{"tex":"+3x"},{"tex":"-5"}],"rhs":[{"tex":"x^2","color":"sky","moveTo":"left","flippedTex":"-x^2"},{"tex":"+4x","color":"yellow","moveTo":"left","flippedTex":"-4x"},{"tex":"+1","color":"red","moveTo":"left","flippedTex":"-1"}],"note":"移項變號","result":"$x^2 - x - 6 = 0$"}　動態移項變號動畫（解方程式、整理多項式一定要用！用不同 color 標記要移過去的項，會實際飛越等號並變號落位）
- {"op":"note","id":"n1","text":"…"}　小字補充 ≤30 字
- {"op":"answer","id":"ans","text":"…"}　紅粉筆框起來的答案或結論 ≤20 字
- {"op":"tip","text":"…"}　右下角速解口訣 ≤20 字
- {"op":"mark","target":"s1","style":"highlight|underline|circle|cross-out","color":"yellow|red|sky|emerald"}　對既有 id 元素掃螢光、畫底線、圈選或交叉劃除（約分/移項消去）
- {"op":"point","target":"s1"}　移動光筆游標指向目標
- {"op":"clear","keep":["t1"]}　局部清場，只留 keep 內 id，騰出白板空間給下一幕
- {"op":"visual","zone":"left","visual":{…}}　圖解（格式同觀念卡 visual）
- {"op":"plot","id":"p1","zone":"left","xDomain":[-2,4],"yDomain":[-1,10],"showGrid":true,"funcs":[{"id":"f1","expr":"x^2","label":"y=x²","color":"sky"},{"id":"f2","expr":"2x+3","label":"y=2x+3","color":"yellow"}],"marks":[{"id":"ptA","x":-1,"y":1,"label":"A(-1,1)","color":"red","projectAxes":true}]}　精算函數與交點圖
- {"op":"vector","id":"v1","zone":"left","groundY":82,"zoomOut":true,"bodies":[{"id":"b1","x":24,"y":46,"shape":"ball","label":"氣體分子","color":"sky","toX":72,"toY":46,"bounce":true},{"id":"w1","x":78,"y":50,"shape":"wall","label":"器壁","color":"white"}],"arrows":[{"id":"f1","body":"w1","dx":16,"dy":0,"label":"推力 F","color":"red"}],"swarm":{"count":12,"fromX":14,"toX":56,"yRange":[20,80],"sumLabel":"總推力 ΣF"}}　物理受力、碰撞與軌跡向量圖（0..100 場景座標；shape 支援 ball/box/point/wall；加 toX/toY/bounce:true 可讓單顆物體飛過去碰撞反彈；巨觀多粒子連續撞擊可用 zoomOut:true + swarm 呈現無數小球碰撞與小箭頭彙整成大箭頭）
- {"op":"cross","left":["3x","x"],"right":["+5","-2"],"check":"3x\\cdot(-2)+x\\cdot 5=-x","result":"(3x+5)(x-2)"}　十字交乘圖（因式分解一定要畫）
能畫圖就畫圖（每份 1–2 個）：解方程式移項用 eq、函數交點與變化率用 plot、受力與拋體運動用 vector、因式分解用 cross、數線不等式用 numberline、幾何與坐標用 figure`
