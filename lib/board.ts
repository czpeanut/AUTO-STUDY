// 板書腳本（純函式）：沂彥的講解＝一段段「旁白＋表情＋板書動作」。
// 升級為俐落向量動態板書（v4）：支援語音時間錨點 [[@id]]、局部標註 mark/point、多幕清場 clear、
// 數學程式精算函數圖 plot、物理受力向量圖 vector，並完全向下相容既有板書動作與單元測試。

import { cleanVisual, type Visual } from './concept'
import { defaultMode, isModelKind, modelDef, modelParts, modelSpec, type ModelKind } from './board-models'
import { cleanSolid, type Solid } from './solid'
import { bindParam, PARAM_RE, sampleFunctionPath } from './board-plot'
import { clipMath, wrapLatexRuns } from './mathify'
import { answerAt, clauseOf, normalize, spokenAt, type Norm } from './cue-match'
import { charWeights, squeeze, timeAt, type Anchor } from './speech-align'

export const EMOTIONS = ['smile', 'happy', 'surprised', 'explain', 'think', 'shy', 'sad'] as const
export type Emotion = (typeof EMOTIONS)[number]
export const STRATEGIES = ['standard', 'rephrase', 'visual', 'prereq'] as const
export type Strategy = (typeof STRATEGIES)[number]
export const STRATEGY_LABEL: Record<Strategy, string> = { standard: '標準講法', rephrase: '換個說法', visual: '用圖解', prereq: '先補前置' }

/** 講解的章節：照課本的順序。觀念課與解題課各用其中幾個 */
export const PART_ORDER = [
  { id: 'hook', label: '生活引入' },
  { id: 'concept', label: '觀念說明' },
  { id: 'explore', label: '動手觀察' },
  { id: 'analyze', label: '讀懂題目' },
  { id: 'example', label: '例題示範' },
  { id: 'solve', label: '逐步解題' },
  { id: 'verify', label: '驗算' },
  { id: 'mistake', label: '常見錯誤' },
  { id: 'summary', label: '重點整理' },
] as const
export type Part = (typeof PART_ORDER)[number]['id']
export const PART_LABEL = Object.fromEntries(PART_ORDER.map(p => [p.id, p.label])) as Record<Part, string>
/** concept＝課本式觀念課；solve＝一題的完整解題 */
export type LessonKind = 'concept' | 'solve'
/** 隨堂小考：講完這段停下來問學生，答完才繼續 */
export type Quiz = { q: string; options: string[]; answer: number; why: string }

export const CARD_KINDS = { definition: '定義', theorem: '性質', formula: '公式', keypoint: '重點', mistake: '易錯' } as const
export type CardKind = keyof typeof CARD_KINDS
export const EQ_RELS = ['=', '<', '>', '≤', '≥'] as const
export type EqRel = (typeof EQ_RELS)[number]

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

export type FlowNode = {
  id?: string
  label: string
  sub?: string
  badge?: string
  color?: BoardColor
}

export type CircuitPart = {
  label: string
  value?: string
  color?: BoardColor
}

export type ReactionSpecies = {
  label: string
  count?: number
  color?: BoardColor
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
  | { op: 'eq'; id?: string; zone?: BoardZone; lhs: EqTerm[]; rhs: EqTerm[]; rel?: EqRel; note?: string; result?: string }
  /** 課本方框：定義、性質、公式、重點、易錯 */
  | { op: 'card'; id?: string; zone?: BoardZone; kind: CardKind; head: string; lines: string[] }
  /** 逐步推導：一行一步，右邊寫理由，跟著旁白一行一行長出來 */
  | { op: 'derive'; /** 每一步開始寫的時間（毫秒，排程時依旁白算出來） */ stepAt?: number[]; id?: string; zone?: BoardZone; steps: { tex: string; why?: string }[] }
  /** 等加速度直線運動：小車與 v–t 圖同步，學生可以拖時間 */
  | { op: 'motion'; id?: string; zone?: BoardZone; v0: number; a: number; duration: number; label?: string }
  /** 動態因果／流程／循環鏈（生物機制、地科循環、解題步驟） */
  | { op: 'flow'; id?: string; zone?: BoardZone; layout?: 'vertical' | 'horizontal' | 'cycle'; nodes: FlowNode[]; effects?: { label: string; color?: BoardColor }[] }
  /** 動態波動（橫波傳播＋質點上下振動、縱波疏密部、駐波節點腹點） */
  | { op: 'wave'; id?: string; zone?: BoardZone; mode?: 'transverse' | 'longitudinal' | 'standing'; wavelength?: string; amplitude?: string; speedLabel?: string; color?: BoardColor }
  /** 動態電路（串聯／並聯電池＋燈泡電阻＋電流粒子流動） */
  | { op: 'circuit'; id?: string; zone?: BoardZone; kind?: 'series' | 'parallel'; voltage?: string; current?: string; parts: CircuitPart[] }
  /** 動態微觀粒子反應／擴散滲透（反應物碰撞重組為生成物，或半透膜兩側擴散平衡） */
  | { op: 'reaction'; id?: string; zone?: BoardZone; mode?: 'recombine' | 'diffusion'; left: ReactionSpecies[]; right: ReactionSpecies[]; note?: string }
  /** 動態光學成像（凸透鏡/凹面鏡三條主光線逐條射出會聚成像） */
  | { op: 'optics'; id?: string; zone?: BoardZone; kind?: 'convex' | 'concave'; objDist?: number; focal?: number; objLabel?: string; imgLabel?: string }
  /** 動態天平／槓桿力矩平衡（支點＋力臂＋左右砝碼／力動態擺平） */
  | { op: 'balance'; id?: string; zone?: BoardZone; leftLabel: string; rightLabel: string; leftArm?: string; rightArm?: string; tilt?: 'left' | 'right' | 'level' }
  /** 動態能量轉換柱狀圖（動能 K / 位能 U / 總能 E 消長守恆） */
  | { op: 'energy'; id?: string; zone?: BoardZone; items: { label: string; from: number; to: number; color?: BoardColor }[]; totalLabel?: string }
  /** 動態相變化加熱曲線（固→液→氣 潛熱平台攀升） */
  /** 人體、細胞、天氣、地形模型；部位 id 是 `<id>-<部位>`，可以用 mark／point 指 */
  | { op: 'model'; id?: string; zone?: BoardZone; kind: ModelKind; mode?: string; focus?: string[] }
  /** 立體圖形：學生可以自由轉、看三視圖、攤成展開圖（lib/solid.ts） */
  | ({ op: 'solid'; id?: string; zone?: BoardZone } & Solid)
  | { op: 'thermo'; id?: string; zone?: BoardZone; meltLabel?: string; boilLabel?: string; substance?: string; mode?: 'heating' | 'cooling' }
  /** 動態語法與句構拆解（英文 S+V+O 修飾箭頭 / 文言倒裝移位還原） */
  | {
      op: 'grammar'
      id?: string
      zone?: BoardZone
      tokens: { text: string; role?: string; color?: BoardColor; moveTo?: number; modTarget?: number }[]
      result?: string
      note?: string
    }
  /** 動態時間軸（英文時態區間 Past→Now→Future / 國文朝代與起承轉合脈絡） */
  | {
      op: 'timeline'
      id?: string
      zone?: BoardZone
      events: { label: string; sub?: string; pos: number; color?: BoardColor }[]
      span?: { from: number; to: number; label?: string; color?: BoardColor }
      nowPos?: number
    }
  /** 動態對照／詞義辨析／字根拼合（國文古今異義與修辭 / 英文易混淆字與字根） */
  | {
      op: 'compare'
      id?: string
      zone?: BoardZone
      leftTitle: string
      rightTitle: string
      pairs: { left: string; right: string; note?: string; color?: BoardColor }[]
    }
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
      /** 可拖動的參數：式子裡用這個字母，先自動從 from 變到 to，之後學生可以自己拖 */
      param?: { name: string; from: number; to: number; label?: string }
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

export type Beat = { say: string; emo: Emotion; board: BoardOp[]; part?: Part; quiz?: Quiz }
export type Script = { title: string; strategy: Strategy; beats: Beat[]; answer?: number; kind?: LessonKind }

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
    .replace(/\\(?:overline|overleftrightarrow|overrightarrow|overparen)\s*\{([^{}]*)\}/g, '$1')   // 線段記號不唸，也免得擋到外層的分數、根號
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, '$2分之$1')
    .replace(/\\sqrt\{([^}]*)\}/g, '根號$1')
    .replace(/\^\{?2\}?/g, '平方').replace(/\^\{?3\}?/g, '立方').replace(/\^\{([^}]*)\}/g, '的$1次方').replace(/\^(\w)/g, '的$1次方')
    .replace(/\\(?:long)?(?:left|right|leftright|up|down)arrow|\\(?:to|implies|iff)(?![a-z])/gi, '，')   // 箭頭不唸，停一下
    .replace(/\\times/g, '乘').replace(/\\div/g, '除以').replace(/\\cdot/g, '乘').replace(/\\pm/g, '正負')
    .replace(/\\neq/g, '不等於').replace(/\\le(q)?/g, '小於等於').replace(/\\ge(q)?/g, '大於等於').replace(/</g, '小於').replace(/>/g, '大於')
    .replace(/=/g, '等於').replace(/\+/g, '加').replace(/(?<=[\w)}方])-(?=[\w({\\])/g, '減').replace(/-/g, '負')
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
  cues: { id: string; ratio: number; pos: number }[]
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
  const cues: { id: string; ratio: number; pos: number }[] = []
  let cum = 0
  let prevRatio = -0.02
  for (let i = 0; i < ids.length; i++) {
    cum += weights[i]
    let ratio = total > 0 ? Math.min(0.95, Math.max(0, cum / total)) : 0
    if (ratio <= prevRatio + 0.005) ratio = Math.min(0.95, prevRatio + 0.015)
    prevRatio = ratio
    // pos：錨點在去掉空白的唸稿裡是第幾個字，給語音對齊用
    cues.push({ id: ids[i], ratio, pos: Array.from(squeeze(speakable(chunks.slice(0, i + 1).join('')))).length })
  }
  return { displaySay, speechText, cues }
}

export type ScheduledOp = { op: BoardOp; atMs: number; drawMs: number }

/** 圖表類（預設放左欄） */
export const isDiagramOp = (op: BoardOp) =>
  op.op === 'visual' ||
  op.op === 'cross' ||
  op.op === 'plot' ||
  op.op === 'vector' ||
  op.op === 'motion' ||
  op.op === 'flow' ||
  op.op === 'wave' ||
  op.op === 'circuit' ||
  op.op === 'reaction' ||
  op.op === 'optics' ||
  op.op === 'balance' ||
  op.op === 'energy' ||
  op.op === 'thermo' ||
  op.op === 'model' ||
  op.op === 'solid' ||
  op.op === 'grammar' ||
  op.op === 'timeline' ||
  op.op === 'compare'

/** 推導的每一步在旁白唸到它的時候才寫；沒唸到的平均插在前後兩步中間 */
function deriveStepAt(op: Extract<BoardOp, { op: 'derive' }>, spoken: Norm, startPos: number, startMs: number, endMs: number, at: (pos: number) => number): number[] {
  let pos = startPos
  const hit = op.steps.map((s, i) => {
    if (!i) return startMs
    const text = speakable(`$${s.tex}$`), m = spokenAt(spoken, text, pos, 3) ?? (s.why ? spokenAt(spoken, speakable(s.why), pos, 2) : null)
    if (!m) return null
    pos = m.end
    return Math.max(startMs, at(m.pos))
  })
  const out: number[] = []
  for (let i = 0; i < hit.length; i++) {
    let v = hit[i]
    if (v == null) {
      const j = hit.findIndex((x, k) => k > i && x != null), next = j < 0 ? endMs : hit[j]!, left = (j < 0 ? hit.length : j) - i + 1
      v = out[i - 1] + (next - out[i - 1]) / left
    }
    out.push(Math.max(v, i ? out[i - 1] + 250 : v))
  }
  return out.map(v => Math.round(v - startMs))
}

/** 依旁白時長與 [[@id]] 錨點排程本段板書的精準動畫時間點；有 anchors（跟語音波形對過）就用真正唸到的時間 */
export function scheduleBeatOps(beat: Beat, durationMs: number, anchors?: Anchor[]): ScheduledOp[] {
  const dur = Math.max(400, durationMs)
  const n = beat.board.length
  if (!n) return []
  const { cues, speechText } = extractCues(beat.say)
  const spoken = squeeze(speechText), weights = charWeights(spoken), sum = (n: number) => weights.slice(0, n).reduce((a, b) => a + b, 0), whole = sum(weights.length) || 1
  const at = (pos: number) => (anchors ? timeAt(spoken, anchors, pos) : (sum(pos) / whole) * dur)
  const cueMap = new Map<string, number>()
  for (const c of cues) if (!cueMap.has(c.id)) cueMap.set(c.id, anchors ? Math.min(0.97, at(c.pos) / dur) : c.ratio)
  const cuePos = new Map(cues.map(c => [c.id, c.pos]))

  const slot = dur / n
  const producedIds = new Set<string>()
  for (const op of beat.board) if ('id' in op && op.id) producedIds.add(op.id)

  // 沒標錨點的：標題和圖跟著前一個內容出現，文字找旁白講到它的那一句，都找不到就平均插在前後之間
  const norm = normalize(spoken)
  const plain = (op: BoardOp) => (op.op === 'card' ? [op.head, ...(op.lines ?? [])].join('，')
    : op.op === 'derive' ? op.steps.slice(0, 1).map(x => `$${x.tex}$${x.why ?? ''}`).join('')
      : 'text' in op && typeof op.text === 'string' ? op.text : '')
  const want: (number | null)[] = []
  let seen = 0, known = 0
  beat.board.forEach(op => {
    const id = 'id' in op ? op.id : undefined
    const pointing = op.op === 'mark' || op.op === 'point'
    let ms: number | null = null
    if (id && cueMap.has(id)) {
      ms = cueMap.get(id)! * dur
      seen = Math.max(seen, cuePos.get(id)!)
    } else if (op.op === 'mark' || op.op === 'point') {
      ms = cueMap.has(op.target) ? cueMap.get(op.target)! * dur : null
    } else if (op.op === 'clear' || op.op === 'title' || isDiagramOp(op)) {
      ms = known
    } else {
      const pos = clauseOf(norm, speakable(plain(op)), seen) ?? (op.op === 'answer' ? Math.max(seen, answerAt(norm)) : null)
      if (pos != null) { ms = at(pos); seen = pos }
    }
    if (ms != null && !pointing) known = Math.max(known, ms)
    want.push(ms)
  })
  for (let i = 0; i < n; i++) {
    if (want[i] != null) continue
    let j = i
    while (j < n && want[j] == null) j++
    const lead = i === 0, a = lead ? 0 : want[i - 1]!
    const b = Math.max(a, j < n ? want[j]! : dur * (lead ? 0.82 : 0.9)), gaps = j - i + (lead ? 0 : 1)
    for (let k = i; k < j; k++) want[k] = a + ((b - a) * (k - i + (lead ? 0 : 1))) / gaps
  }

  let lastContentAtMs = 0
  const out: { item: ScheduledOp; order: number }[] = []
  beat.board.forEach((op, idx) => {
    const drawMs = op.op === 'eq'
      ? Math.min(4400, Math.max(2600, dur * 0.78))
      : op.op === 'derive'
        ? Math.max(1200, dur * 0.7)
      : (op.op === 'plot' && op.param) || op.op === 'motion'
        ? Math.min(9000, Math.max(4200, dur * 0.8))
      : isDiagramOp(op)
        ? Math.min(4800, Math.max(2400, dur * 0.72))
        : op.op === 'mark'
          ? Math.min(950, Math.max(480, slot * 0.8))
          : op.op === 'point' || op.op === 'clear'
            ? 280
            : Math.min(1400, Math.max(520, slot * 0.95))

    const ownId = 'id' in op ? op.id : undefined
    const isContent = op.op !== 'mark' && op.op !== 'point' && op.op !== 'clear' && op.op !== 'tip'
    let atMs = want[idx]!
    // 若同一段先寫出 target 再標註它，讓標註稍後於寫字啟動
    if ((op.op === 'mark' || op.op === 'point') && !(ownId && cueMap.has(ownId)) && cueMap.has(op.target) && producedIds.has(op.target)) atMs = Math.min(dur * 0.96, atMs + Math.min(450, drawMs * 0.65))

    // 內容型板書（含 1. 2. 3. 條列與算式）嚴格維持 board[] 陣列順序，避免因語音錨點順序或漏標而錯亂倒置
    if (op.op === 'clear') {
      lastContentAtMs = Math.max(lastContentAtMs, Math.min(dur * 0.4, 380))
    } else if (isContent) {
      atMs = Math.max(atMs, lastContentAtMs)
      lastContentAtMs = Math.min(dur * 0.96, atMs + 60)
    }

    out.push({ item: { op, atMs: Math.max(0, Math.round(atMs)), drawMs: Math.round(drawMs) }, order: idx })
  })

  out.sort((a, b) => a.item.atMs - b.item.atMs || a.order - b.order)
  // 畫的時間不能超過語音剩下的時間，不然會越拖越後面
  for (const { item } of out) {
    const left = dur - item.atMs
    if (item.op.op === 'derive') {
      const end = Math.max(item.atMs + item.op.steps.length * 450, dur - 500)
      const stepAt = deriveStepAt(item.op, norm, cuePos.get(item.op.id ?? '') ?? 0, item.atMs, end, at)
      item.op = { ...item.op, stepAt }
      item.drawMs = Math.round(Math.max(1200, stepAt[stepAt.length - 1] + 900))
    } else if (item.op.op === 'eq' || isDiagramOp(item.op)) item.drawMs = Math.round(Math.min(item.drawMs, Math.max(1800, left)))
  }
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
  const rp = (o.param ?? {}) as O
  const pFrom = num(rp.from), pTo = num(rp.to), pName = str(rp.name, 1)
  const param = PARAM_RE.test(pName) && pFrom != null && pTo != null && pFrom !== pTo && Math.abs(pFrom) <= 1000 && Math.abs(pTo) <= 1000
    ? { name: pName, from: pFrom, to: pTo, ...(str(rp.label, 12) ? { label: str(rp.label, 12) } : {}) }
    : undefined
  for (const raw of arr(o.funcs).slice(0, 5)) {
    const f = (raw ?? {}) as O
    const expr = str(f.expr, 120)
    const points = cleanPairs(f.points, 60)
    let valid = points.length >= 2
    if (!valid && expr) {
      const test = sampleFunctionPath({ expr: param ? bindParam(expr, param.name, param.to) : expr, xDomain: xd, yDomain: yd, width: 320, height: 220, pad: 24, samples: 40 })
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
    ...(param && funcs.some(f => f.expr && bindParam(f.expr, param.name, 1) !== f.expr) ? { param } : {}),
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
  const rel = EQ_RELS.find(x => x === o.rel)
  return withMeta({
    op: 'eq' as const,
    lhs,
    rhs,
    ...(rel && rel !== '=' ? { rel } : {}),
    ...(note ? { note } : {}),
    ...(result ? { result } : {}),
  }, o)
}

function cleanCardOp(o: O): BoardOp | null {
  const kind = Object.keys(CARD_KINDS).includes(o.kind as string) ? (o.kind as CardKind) : 'keypoint'
  const lines = (Array.isArray(o.lines) ? o.lines : [o.text]).map(x => tex(x, 90)).filter(Boolean).slice(0, 4)
  if (!lines.length) return null
  return withMeta({ op: 'card' as const, kind, head: tex(o.head, 30), lines }, o)
}

/** 數學模式會吃掉中文旁邊的空白：\\text 以外的中文包進 \\text{} */
function textRuns(t: string): string {
  if (/\\text/.test(t)) return t
  return t.replace(/[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]+(?: +[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]+)*/g, (m, i: number) =>
    /[_^]\{?$/.test(t.slice(0, i)) ? `{\\text{${m}}}` : `\\text{ ${m} }`)
}

function cleanDerive(o: O): BoardOp | null {
  const steps = arr(o.steps).slice(0, 6).map(raw => {
    const s = (raw ?? {}) as O
    const t = textRuns(str(s.tex, 140).replace(/\$/g, '').trim())
    const why = tex(s.why, 30)
    return { tex: t, ...(why ? { why } : {}) }
  }).filter(s => s.tex)
  return steps.length >= 2 ? withMeta({ op: 'derive' as const, steps }, o) : null
}

function cleanMotion(o: O): BoardOp | null {
  const v0 = num(o.v0), a = num(o.a), d = num(o.duration)
  if (v0 == null || a == null || d == null || (v0 === 0 && a === 0)) return null
  if (Math.abs(v0) > 200 || Math.abs(a) > 100 || d <= 0 || d > 60) return null
  const label = str(o.label, 12)
  return withMeta({ op: 'motion' as const, v0, a, duration: d, ...(label ? { label } : {}) }, o)
}

function cleanFlow(o: O): BoardOp | null {
  const nodes: FlowNode[] = []
  for (const raw of arr(o.nodes).slice(0, 6)) {
    const n = (raw ?? {}) as O
    const label = tex(n.label, 60)
    if (!label) continue
    const id = cleanId(n.id)
    const sub = tex(n.sub, 60)
    const badge = str(n.badge, 14)
    const color = cleanColor(n.color)
    nodes.push({
      ...(id ? { id } : {}),
      label,
      ...(sub ? { sub } : {}),
      ...(badge ? { badge } : {}),
      ...(color ? { color } : {}),
    })
  }
  if (nodes.length < 2) return null
  const layout: 'vertical' | 'horizontal' | 'cycle' = o.layout === 'horizontal' ? 'horizontal' : o.layout === 'cycle' ? 'cycle' : 'vertical'
  const effects = arr(o.effects)
    .slice(0, 4)
    .map(raw => {
      const e = (raw ?? {}) as O
      const label = tex(e.label, 24)
      if (!label) return null
      const color = cleanColor(e.color)
      return { label, ...(color ? { color } : {}) }
    })
    .filter((x): x is { label: string; color?: BoardColor } => !!x)
  return withMeta({
    op: 'flow' as const,
    layout,
    nodes,
    ...(effects.length ? { effects } : {}),
  }, o)
}

function cleanWave(o: O): BoardOp | null {
  const mode: 'transverse' | 'longitudinal' | 'standing' = o.mode === 'longitudinal' ? 'longitudinal' : o.mode === 'standing' ? 'standing' : 'transverse'
  const wavelength = str(o.wavelength, 16)
  const amplitude = str(o.amplitude, 16)
  const speedLabel = str(o.speedLabel, 18)
  const color = cleanColor(o.color)
  return withMeta({
    op: 'wave' as const,
    mode,
    ...(wavelength ? { wavelength } : {}),
    ...(amplitude ? { amplitude } : {}),
    ...(speedLabel ? { speedLabel } : {}),
    ...(color ? { color } : {}),
  }, o)
}

function cleanCircuit(o: O): BoardOp | null {
  const parts: CircuitPart[] = []
  for (const raw of arr(o.parts).slice(0, 4)) {
    const p = (raw ?? {}) as O
    const label = str(p.label, 16)
    if (!label) continue
    const value = str(p.value, 14)
    const color = cleanColor(p.color)
    parts.push({ label, ...(value ? { value } : {}), ...(color ? { color } : {}) })
  }
  if (!parts.length) return null
  const kind: 'series' | 'parallel' = o.kind === 'parallel' ? 'parallel' : 'series'
  const voltage = str(o.voltage, 14)
  const current = str(o.current, 14)
  return withMeta({
    op: 'circuit' as const,
    kind,
    ...(voltage ? { voltage } : {}),
    ...(current ? { current } : {}),
    parts,
  }, o)
}

function cleanReaction(o: O): BoardOp | null {
  const cleanSide = (v: unknown) =>
    arr(v)
      .slice(0, 4)
      .map(raw => {
        const s = (raw ?? {}) as O
        const label = tex(s.label, 20)
        if (!label) return null
        const rawCount = num(s.count)
        const count = rawCount != null ? Math.max(1, Math.min(8, Math.round(rawCount))) : undefined
        const color = cleanColor(s.color)
        return { label, ...(count ? { count } : {}), ...(color ? { color } : {}) }
      })
      .filter((x): x is ReactionSpecies => !!x)
  const left = cleanSide(o.left)
  const right = cleanSide(o.right)
  if (!left.length || !right.length) return null
  const mode: 'recombine' | 'diffusion' = o.mode === 'diffusion' ? 'diffusion' : 'recombine'
  const note = tex(o.note, 32)
  return withMeta({
    op: 'reaction' as const,
    mode,
    left,
    right,
    ...(note ? { note } : {}),
  }, o)
}

function cleanOptics(o: O): BoardOp | null {
  const kind: 'convex' | 'concave' = o.kind === 'concave' ? 'concave' : 'convex'
  const rawObj = num(o.objDist), rawF = num(o.focal)
  const objDist = rawObj != null ? Math.max(15, Math.min(180, rawObj)) : undefined
  const focal = rawF != null ? Math.max(20, Math.min(90, rawF)) : undefined
  const objLabel = str(o.objLabel, 16)
  const imgLabel = str(o.imgLabel, 16)
  return withMeta({
    op: 'optics' as const,
    kind,
    ...(objDist != null ? { objDist } : {}),
    ...(focal != null ? { focal } : {}),
    ...(objLabel ? { objLabel } : {}),
    ...(imgLabel ? { imgLabel } : {}),
  }, o)
}

function cleanBalance(o: O): BoardOp | null {
  const leftLabel = tex(o.leftLabel, 40)
  const rightLabel = tex(o.rightLabel, 40)
  if (!leftLabel || !rightLabel) return null
  const leftArm = str(o.leftArm, 14)
  const rightArm = str(o.rightArm, 14)
  const tilt: 'left' | 'right' | 'level' = o.tilt === 'left' ? 'left' : o.tilt === 'right' ? 'right' : 'level'
  return withMeta({
    op: 'balance' as const,
    leftLabel,
    rightLabel,
    ...(leftArm ? { leftArm } : {}),
    ...(rightArm ? { rightArm } : {}),
    tilt,
  }, o)
}

function cleanEnergy(o: O): BoardOp | null {
  const items = arr(o.items)
    .slice(0, 4)
    .map(raw => {
      const it = (raw ?? {}) as O
      const label = str(it.label, 14)
      const from = num(it.from), to = num(it.to)
      if (!label || from == null || to == null) return null
      const color = cleanColor(it.color)
      return {
        label,
        from: Math.max(0, Math.min(100, from)),
        to: Math.max(0, Math.min(100, to)),
        ...(color ? { color } : {}),
      }
    })
    .filter((x): x is { label: string; from: number; to: number; color?: BoardColor } => !!x)
  if (!items.length) return null
  const totalLabel = str(o.totalLabel, 24)
  return withMeta({
    op: 'energy' as const,
    items,
    ...(totalLabel ? { totalLabel } : {}),
  }, o)
}

function cleanModel(o: O): BoardOp | null {
  if (!isModelKind(o.kind)) return null
  const kind = o.kind
  const mode = Object.keys(modelDef(kind).modes ?? {}).find(m => m === o.mode) ?? defaultMode(kind)
  const ok = new Set(modelParts(kind, mode).map(p => p.id))
  const focus = arr(o.focus).filter((x): x is string => typeof x === 'string' && ok.has(x)).slice(0, 4)
  // 部位 id 接在後面，總長不能超過 24
  const op = withMeta({ op: 'model' as const, kind, ...(mode ? { mode } : {}), ...(focus.length ? { focus } : {}) }, o)
  return { ...op, id: (op.id ?? kind).slice(0, 12) }
}

function cleanThermo(o: O): BoardOp | null {
  const meltLabel = str(o.meltLabel, 16)
  const boilLabel = str(o.boilLabel, 16)
  const substance = str(o.substance, 16)
  return withMeta({
    op: 'thermo' as const,
    ...(meltLabel ? { meltLabel } : {}),
    ...(boilLabel ? { boilLabel } : {}),
    ...(substance ? { substance } : {}),
    ...(o.mode === 'cooling' ? { mode: 'cooling' as const } : {}),
  }, o)
}

function cleanGrammar(o: O): BoardOp | null {
  const tokens: { text: string; role?: string; color?: BoardColor; moveTo?: number; modTarget?: number }[] = []
  for (const raw of arr(o.tokens).slice(0, 8)) {
    const t = (raw ?? {}) as O
    const text = str(t.text, 32)
    if (!text) continue
    const role = str(t.role, 12)
    const color = cleanColor(t.color)
    const moveTo = num(t.moveTo)
    const modTarget = num(t.modTarget)
    tokens.push({
      text,
      ...(role ? { role } : {}),
      ...(color ? { color } : {}),
      ...(moveTo != null && moveTo >= 0 && moveTo <= 7 ? { moveTo: Math.round(moveTo) } : {}),
      ...(modTarget != null && modTarget >= 0 && modTarget <= 7 ? { modTarget: Math.round(modTarget) } : {}),
    })
  }
  if (!tokens.length) return null
  const result = str(o.result, 60)
  const note = str(o.note, 28)
  return withMeta({
    op: 'grammar' as const,
    tokens,
    ...(result ? { result } : {}),
    ...(note ? { note } : {}),
  }, o)
}

function cleanTimeline(o: O): BoardOp | null {
  const events: { label: string; sub?: string; pos: number; color?: BoardColor }[] = []
  for (const raw of arr(o.events).slice(0, 6)) {
    const e = (raw ?? {}) as O
    const label = str(e.label, 20)
    const pos = num(e.pos)
    if (!label || pos == null) continue
    const sub = str(e.sub, 20)
    const color = cleanColor(e.color)
    events.push({
      label,
      pos: Math.max(5, Math.min(95, pos)),
      ...(sub ? { sub } : {}),
      ...(color ? { color } : {}),
    })
  }
  if (!events.length) return null
  let span: { from: number; to: number; label?: string; color?: BoardColor } | undefined
  if (o.span && typeof o.span === 'object') {
    const sp = o.span as O
    const from = num(sp.from), to = num(sp.to)
    if (from != null && to != null && to > from) {
      const label = str(sp.label, 24)
      const color = cleanColor(sp.color)
      span = {
        from: Math.max(5, Math.min(95, from)),
        to: Math.max(5, Math.min(95, to)),
        ...(label ? { label } : {}),
        ...(color ? { color } : {}),
      }
    }
  }
  const nowPos = num(o.nowPos)
  return withMeta({
    op: 'timeline' as const,
    events,
    ...(span ? { span } : {}),
    ...(nowPos != null && nowPos >= 5 && nowPos <= 95 ? { nowPos } : {}),
  }, o)
}

function cleanCompare(o: O): BoardOp | null {
  const leftTitle = tex(o.leftTitle, 40)
  const rightTitle = tex(o.rightTitle, 40)
  if (!leftTitle || !rightTitle) return null
  const pairs = arr(o.pairs)
    .slice(0, 5)
    .map(raw => {
      const p = (raw ?? {}) as O
      const left = tex(p.left, 60)
      const right = tex(p.right, 60)
      if (!left || !right) return null
      const note = tex(p.note, 40)
      const color = cleanColor(p.color)
      return { left, right, ...(note ? { note } : {}), ...(color ? { color } : {}) }
    })
    .filter((x): x is { left: string; right: string; note?: string; color?: BoardColor } => !!x)
  if (!pairs.length) return null
  return withMeta({
    op: 'compare' as const,
    leftTitle,
    rightTitle,
    pairs,
  }, o)
}

export function cleanOp(raw: unknown): BoardOp | null {
  const o = (raw ?? {}) as O
  switch (o.op) {
    case 'title': { const text = tex(o.text, 60); return text ? withMeta({ op: 'title' as const, text }, o) : null }
    case 'line': {
      const text = tex(o.text, 160)
      if (!text) return null
      const color = cleanColor(o.color) ?? 'white'
      return withMeta({ op: 'line' as const, text, color }, o)
    }
    case 'note': { const text = tex(o.text, 90); return text ? withMeta({ op: 'note' as const, text }, o) : null }
    case 'answer': { const text = tex(o.text, 140); return text ? withMeta({ op: 'answer' as const, text }, o) : null }
    case 'tip': { const text = tex(o.text, 60); return text ? withMeta({ op: 'tip' as const, text }, o) : null }
    case 'visual': { const visual = cleanVisual(o.visual); return visual ? withMeta({ op: 'visual' as const, visual }, o) : null }
    case 'cross': {
      const l = arr(o.left).map(x => str(x, 12)).filter(Boolean), r = arr(o.right).map(x => str(x, 12)).filter(Boolean)
      if (l.length !== 2 || r.length !== 2) return null
      return withMeta({ op: 'cross' as const, left: [l[0], l[1]] as [string, string], right: [r[0], r[1]] as [string, string], check: tex(o.check, 80) || undefined, result: tex(o.result, 80) || undefined }, o)
    }
    case 'eq': return cleanEq(o)
    case 'card': return cleanCardOp(o)
    case 'derive': return cleanDerive(o)
    case 'motion': return cleanMotion(o)
    case 'flow': return cleanFlow(o)
    case 'wave': return cleanWave(o)
    case 'circuit': return cleanCircuit(o)
    case 'reaction': return cleanReaction(o)
    case 'optics': return cleanOptics(o)
    case 'balance': return cleanBalance(o)
    case 'energy': return cleanEnergy(o)
    case 'thermo': return cleanThermo(o)
    case 'model': return cleanModel(o)
    case 'solid': { const s = cleanSolid(o); return s && withMeta({ op: 'solid' as const, ...s }, o) }
    case 'grammar': return cleanGrammar(o)
    case 'timeline': return cleanTimeline(o)
    case 'compare': return cleanCompare(o)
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
  return s.replace(/(很多|不少|有些|有的)(國中生|同學|學生)/g, '$1人').replace(/各位同學|同學們|各位/g, '你').replace(/大家/g, '你').replace(/你們/g, '你').replace(/你你/g, '你')
}

const opCost = (op: BoardOp) => {
  if (op.op === 'mark' || op.op === 'point' || op.op === 'clear') return 0
  if (op.op === 'eq' || op.op === 'card') return 2
  if (op.op === 'derive') return 3
  return isDiagramOp(op) ? 4 : 1
}

/** 旁白字數上限（不含時間錨點；語音一次最多 200 字） */
export const SAY_MAX = 160
/** 太長時停在最後一個句號，不要唸到一半斷掉 */
function clipSay(v: unknown): string {
  const s = str(v, 600)
  if (Array.from(stripCues(s)).length <= SAY_MAX) return s
  let out = ''
  for (const part of s.split(/(?<=[。！？])/)) {
    if (out && Array.from(stripCues(out + part)).length > SAY_MAX) break
    out += part
  }
  return Array.from(stripCues(out)).length > SAY_MAX ? clipMath(stripCues(out), SAY_MAX) : out
}

function cleanQuiz(raw: unknown): Quiz | null {
  const o = (raw ?? {}) as O
  const q = tex(o.q, 140), why = oneOnOne(tex(o.why, 140))
  const options = arr(o.options).map(x => tex(x, 60)).slice(0, 4)
  const a = typeof o.answer === 'string' ? 'ABCD'.indexOf(o.answer.trim().toUpperCase().replace(/[()（）]/g, '')) : num(o.answer) ?? -1
  if (!q || options.length < 2 || options.some(x => !x) || new Set(options).size !== options.length || !Number.isInteger(a) || a < 0 || a >= options.length) return null
  return { q, options, answer: a, why }
}

/**
 * 整理 AI 給的腳本：2–10 段，每段旁白 ≤160 字、每段內容板書 ≤4 個（含標註最多 8 個）；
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

  const beats: Beat[] = arr(o.beats).slice(0, 10).map(b => {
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
        // 答案一定要寫得上去，黑板滿了也不丟
        if (budget < cost && op.op !== 'answer') continue
        budget = Math.max(0, budget - cost)
        contentOps++
        if ('id' in op && op.id) idCosts.set(op.id, cost)
      }
      board.push(op)
    }
    const emo = EMOTIONS.includes(bo.emo as Emotion) ? (bo.emo as Emotion) : 'explain'
    const rawSay = oneOnOne(clipSay(bo.say))
    const say = stripCues(rawSay) ? rawSay : ''
    const part = PART_ORDER.find(p => p.id === bo.part)?.id
    const quiz = cleanQuiz(bo.quiz)
    return { say, emo, board, ...(part ? { part } : {}), ...(quiz ? { quiz } : {}) }
  }).filter(b => b.say)
  if (beats.length < 2) return null
  return { title: tex(o.title, 40) || '講解', strategy, beats, ...(o.kind === 'concept' || o.kind === 'solve' ? { kind: o.kind } : {}), ...(expectAnswer ? { answer: expectAnswer.answer } : {}) }
}

/** 給 AI 的板書規格 */
export const BOARD_SPEC = `board 動作（每段內容型 0–4 個，搭配標註最多 8 個；同畫面 ≤14 行，可用 clear 換幕）：
- 每個元素都可加 "id":"s1"（英數底線減號，≤24字）與 "zone":"left|main"（有圖時圖放 left、算式放 main）；旁白 say 裡在唸到對應詞前插 [[@s1]] 即可音畫同步。
- {"op":"title","id":"t1","text":"…"}　標題 ≤12 字（白粉筆）
- {"op":"line","id":"s1","text":"…","color":"white|yellow|sky|emerald|red"}　一行算式或關鍵字，數學用 $…$，分數請用 \\frac{a}{b} 直式分數（勿用橫式 a/b）；yellow＝重點
- {"op":"eq","id":"eq1","lhs":[{"tex":"2x^2"},{"tex":"+3x"},{"tex":"-5"}],"rhs":[{"tex":"x^2","color":"sky","moveTo":"left","flippedTex":"-x^2"},{"tex":"+4x","color":"yellow","moveTo":"left","flippedTex":"-4x"},{"tex":"+1","color":"red","moveTo":"left","flippedTex":"-1"}],"note":"移項變號","result":"$x^2 - x - 6 = 0$"}　動態移項變號動畫（解方程式、整理多項式一定要用！用不同 color 標記要移過去的項，會實際飛越等號並變號落位）；不等式加 "rel":">"（可用 < > ≤ ≥）
- {"op":"card","id":"d1","kind":"definition|theorem|formula|keypoint|mistake","head":"一次函數","lines":["形如 $y=ax+b$（$a\\ne 0$）的函數"]}　課本方框（定義、性質、公式、重點、易錯），每行 ≤30 字、最多 4 行；重要觀念一定要用
- {"op":"derive","id":"dv1","steps":[{"tex":"x^2-6x+5=0"},{"tex":"x^2-6x=-5","why":"常數移到右邊"},{"tex":"(x-3)^2=4","why":"兩邊加 9 配方"}]}　逐步推導，一行一步、右邊寫理由（2–6 步，tex 不加 $）；化簡、代入計算、證明用這個，不要拆成很多 line
- {"op":"note","id":"n1","text":"…"}　小字補充 ≤30 字
- {"op":"answer","id":"ans","text":"…"}　紅粉筆框起來的答案或結論 ≤20 字
- {"op":"tip","text":"…"}　右下角速解口訣 ≤20 字
- {"op":"mark","target":"s1","style":"highlight|underline|circle|cross-out","color":"yellow|red|sky|emerald"}　對既有 id 元素掃螢光、畫底線、圈選或交叉劃除（約分/移項消去）
- {"op":"point","target":"s1"}　移動光筆游標指向目標
- {"op":"clear","keep":["t1"]}　局部清場，只留 keep 內 id，騰出白板空間給下一幕
- {"op":"visual","zone":"left","visual":{…}}　圖解（格式同觀念卡 visual）
- {"op":"plot","id":"p1","zone":"left","xDomain":[-2,4],"yDomain":[-1,10],"showGrid":true,"funcs":[{"id":"f1","expr":"x^2","label":"y=x²","color":"sky"},{"id":"f2","expr":"2x+3","label":"y=2x+3","color":"yellow"}],"marks":[{"id":"ptA","x":-1,"y":1,"label":"A(-1,1)","color":"red","projectAxes":true}]}　精算函數與交點圖
- plot 加上 "param":{"name":"a","from":1,"to":-2,"label":"a"}，並在 expr 用這個字母（例 "expr":"a*x^2"）：圖形會跟著參數連續變化，學生還能自己拖；講「係數改變圖形怎麼變」一定要用。字母可用 a b c h k m n p r t，marks 只標參數等於 to 時的點
- {"op":"motion","id":"mo1","zone":"left","v0":2,"a":3,"duration":4,"label":"小車"}　直線運動模擬：小車跟 v–t 圖同步前進、面積就是位移（單位 m/s、m/s²、s；等速 a=0）；講速度、加速度、v–t 圖一定要用
- {"op":"vector","id":"v1","zone":"left","groundY":82,"zoomOut":true,"bodies":[{"id":"b1","x":24,"y":46,"shape":"ball","label":"氣體分子","color":"sky","toX":72,"toY":46,"bounce":true},{"id":"w1","x":78,"y":50,"shape":"wall","label":"器壁","color":"white"}],"arrows":[{"id":"f1","body":"w1","dx":16,"dy":0,"label":"推力 F","color":"red"}],"swarm":{"count":12,"fromX":14,"toX":56,"yRange":[20,80],"sumLabel":"總推力 ΣF"}}　物理受力、碰撞與軌跡向量圖（0..100 場景座標；shape 支援 ball/box/point/wall；加 toX/toY/bounce:true 可讓單顆物體飛過去碰撞反彈；巨觀多粒子連續撞擊可用 zoomOut:true + swarm 呈現無數小球碰撞與小箭頭彙整成大箭頭）
- {"op":"flow","id":"fl1","zone":"left","layout":"vertical|horizontal|cycle","nodes":[{"label":"強烈情緒","color":"yellow"},{"label":"交感神經興奮","badge":"自主神經","color":"sky"},{"label":"分泌腎上腺素","badge":"內分泌","color":"red"}],"effects":[{"label":"心跳加快","color":"red"},{"label":"血管收縮","color":"emerald"}]}　動態因果／機制／循環流程圖（生物生理、化學步驟、地科循環首選！節點依序亮起並有流動訊號線相連）
- {"op":"wave","id":"w1","zone":"left","mode":"transverse|longitudinal|standing","wavelength":"λ","amplitude":"A","speedLabel":"波速 v","color":"sky"}　動態波動模組（橫波前進＋質點原地上下振動、縱波疏密部傳播、駐波節點與腹點）
- {"op":"circuit","id":"c1","zone":"left","kind":"series|parallel","voltage":"6V","current":"2A","parts":[{"label":"R₁","value":"3Ω","color":"sky"},{"label":"R₂","value":"6Ω","color":"yellow"}]}　動態電路與電流流動圖（串聯／並聯皆有電子流沿導線循環流動）
- {"op":"reaction","id":"rx1","zone":"left","mode":"recombine|diffusion","left":[{"label":"H₂","count":2,"color":"sky"},{"label":"O₂","count":1,"color":"red"}],"right":[{"label":"H₂O","count":2,"color":"emerald"}],"note":"原子重新排列"}　微觀粒子碰撞重組（化學反應/質量守恆）或半透膜擴散滲透動畫
- {"op":"optics","id":"op1","zone":"left","kind":"convex|concave","objDist":90,"focal":45,"objLabel":"物體"}　透鏡成像光路圖（convex＝凸透鏡、concave＝凹透鏡；像的位置、大小與名稱由程式算，只要給對物距與焦距）
- {"op":"balance","id":"bl1","zone":"left","leftLabel":"2x + 3","rightLabel":"11","leftArm":"d₁","rightArm":"d₂","tilt":"level|left|right"}　等式天平／槓桿力矩平衡動態圖
- {"op":"energy","id":"en1","zone":"left","items":[{"label":"位能 U","from":90,"to":20,"color":"sky"},{"label":"動能 K","from":10,"to":80,"color":"yellow"}],"totalLabel":"總力學能守恆 E"}　能量消長轉換動態柱狀圖
- {"op":"solid","id":"so1","zone":"left","kind":"cuboid","size":[6,2,3],"labels":["E","F","G","H","A","B","C","D"],"segs":[{"id":"d1","from":"A","to":"G","label":"7","color":"yellow"}],"faces":[{"id":"fa1","of":["A","B","C","D"],"color":"emerald"}]}　可以自由轉的立體圖；題目有柱體、錐體、展開圖、三視圖、積木一定要用，尺寸照題目給：
  · kind 與尺寸：cuboid size=[寬,深,高]；prism n+side（正多邊形）或 base=[[x,y],…]（底面頂點，從左前方逆時針）、h；pyramid n+side，加 h、slant（斜高）或 edge（側稜）擇一；cylinder r、h；cone r，加 h 或 slant（母線）；cubes rows=[[2,1],[1,0]]（每格疊幾個，由後排到前排、每排由左到右）
  · labels 頂點名稱：底面從左前方逆時針（左前、右前、右後、左後），再來頂面同樣順序；角錐再來是錐頂，最後可以多寫一個底面中心（垂足）的名稱，沒寫就是 O（題目叫 H 就寫 H）。圓柱固定叫 O（底心）T（頂心）A（底圓周）B（頂圓周），圓錐叫 O、V（錐頂）A。對照題目附圖命名
  · segs 可以連任兩點（對角線、錐高、斜高），label 寫長度；要指邊的中點先加 "points":[{"id":"M","on":["A","B"],"at":0.5}]。faces 塗面。旁白 [[@d1]] 講到時那條線會自己變亮
  · "unfold":true 會攤成展開圖（側面積、展開圖題用）；"path":"around"（柱、圓錐側面繞一圈）或 "corner"（長方體左前下到右後上）畫表面最短路徑，要搭配 unfold，起點和終點用 "ends":["A","B"] 命名（圓錐繞一圈是 ["P","P'"]），不要另外用 labels 標這兩點；names=["甲","乙",…] 在面上寫字（側面從正面逆時針，再頂面、底面）；"hole":{"r":2} 或 {"side":4} 是上下挖空；"view":"front|right|top" 從三視圖角度開始
- {"op":"model","id":"md1","zone":"left","kind":"…","mode":"…","focus":["部位"]}　畫好的構造模型，會流動、可以點、可以拖。講到清單裡的主題一定要用（但要跟題目的情況相符，不符就不要用），不要用 flow 或 visual 代替。旁白用 [[@md1-部位]] 搭配 {"op":"mark","target":"md1-部位","style":"circle"} 圈出講到的部位（例 md1-lv）；focus 只在整段都講同一個部位時才填。kind 有：
<<MODELS>>
- {"op":"thermo","id":"th1","zone":"left","substance":"水","meltLabel":"熔點 0°C","boilLabel":"沸點 100°C","mode":"heating|cooling"}　相變化溫度-時間曲線（含潛熱平台）；講凝結、凝固放熱用 cooling
- {"op":"grammar","id":"gr1","zone":"left","tokens":[{"text":"何陋","role":"賓語(提前)","color":"yellow","moveTo":2},{"text":"之","role":"助詞","color":"white"},{"text":"有","role":"謂語","color":"sky"}],"note":"賓語提前倒裝","result":"有何陋？"}　國文文言倒裝移位／英文 S+V+O 句構拆解與修飾箭頭（modTarget 指向被修飾詞索引，moveTo 指向移位後索引）
- {"op":"timeline","id":"tl1","zone":"left","nowPos":68,"span":{"from":28,"to":68,"label":"have + p.p. 持續至今","color":"emerald"},"events":[{"label":"Past 過去","sub":"3 years ago","pos":28,"color":"sky"},{"label":"Now 現在","pos":68,"color":"yellow"}]}　英文時態時間軸（Past/Now/Future 區間延伸）或國文朝代／起承轉合脈絡軸
- {"op":"compare","id":"cp1","zone":"left","leftTitle":"古義（文言）","rightTitle":"今義（白話）","pairs":[{"left":"走（快跑）","right":"步行","note":"兩腳交替快奔","color":"sky"},{"left":"湯（熱水）","right":"菜湯","color":"yellow"}]}　國文古今異義／修辭對比／一詞多義，或英文易混淆字詞與字根拆解動態對照表
- {"op":"cross","left":["3x","x"],"right":["+5","-2"],"check":"3x\\cdot(-2)+x\\cdot 5=-x","result":"(3x+5)(x-2)"}　十字交乘圖（因式分解一定要畫）
能用動畫講的就不要只寫字（每份 2–3 個）：數學用 eq/derive/plot/cross/solid、理化用 motion/vector/wave/circuit/optics/balance/energy/thermo、生物、地科、地理先看 model 有沒有，沒有再用 flow/reaction、國文英文用 grammar/timeline/compare`

/** 各科用不到的模組先拿掉，AI 比較不會選錯圖 */
const SUBJECT_OPS: Record<string, string[]> = {
  數學: ['solid', 'visual', 'plot', 'cross', 'eq', 'derive', 'balance', 'compare'],
  理化: ['visual', 'plot', 'motion', 'vector', 'wave', 'circuit', 'reaction', 'optics', 'balance', 'energy', 'thermo', 'flow', 'derive', 'eq', 'compare'],
  生物: ['model', 'visual', 'flow', 'reaction', 'compare', 'timeline'],
  地科: ['model', 'visual', 'flow', 'wave', 'thermo', 'compare', 'timeline', 'plot'],
  英語: ['visual', 'grammar', 'timeline', 'compare', 'flow'],
  國文: ['visual', 'grammar', 'timeline', 'compare', 'flow'],
  地理: ['model', 'visual', 'flow', 'timeline', 'compare', 'plot'],
  社會: ['visual', 'flow', 'timeline', 'compare', 'plot'],
}
const ALIAS: Record<string, string> = { 英文: '英語', 自然: '理化', 地球科學: '地科', 歷史: '社會', 公民: '社會' }
const COMMON_OPS = ['title', 'line', 'note', 'answer', 'tip', 'mark', 'point', 'clear', 'card']

export function boardSpecFor(subject?: string): string {
  const key = subject ? (ALIAS[subject] ?? subject) : ''
  const allow = SUBJECT_OPS[key]
  if (!allow) return BOARD_SPEC.replace('<<MODELS>>', modelSpec())
  const ok = new Set([...COMMON_OPS, ...allow])
  return BOARD_SPEC.split('\n').filter(line => {
    if (line.startsWith('- plot ')) return ok.has('plot')
    if (/^ {2}· (kind 與尺寸|labels|segs|"unfold")/.test(line)) return ok.has('solid')
    const m = /^- \{"op":"(\w+)"/.exec(line)
    return (!m || ok.has(m[1])) && (line !== '<<MODELS>>' || ok.has('model'))
  }).join('\n').replace('<<MODELS>>', modelSpec(key)).replace(/：數學用 eq.*$/, `：這科可用 ${allow.join('、')}`)
}
