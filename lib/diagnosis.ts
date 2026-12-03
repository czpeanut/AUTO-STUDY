// 混合式入站診斷引擎（純函式）
//
// 理論基礎（CODEX 入站診斷藍圖）：
//   1. 三層知識抽象：題型太細不能逐一考，先聚成「診斷節點」（國中數學每單元 基礎／標準／進階 3 個節點），
//      找到弱點後再派發節點底下的題型練習。
//   2. MST 多階段：第 1 階段用固定的「標準」定錨題涵蓋範圍內各單元，決定學生落在保底／標準／進階哪一層。
//   3. CD-CAT（免校準 DINA）：每個節點只有「會／不會」兩種狀態，答題機率用失誤率 s、猜對率 g 描述，
//      每答一題用貝氏公式更新節點的精熟機率；下一題挑「答完後資訊量最大」的節點。沒有預試資料也能上線。
//   4. KST 知識空間：先備關係是偏序——會進階就該會基礎、會後面的單元就該會它的先備。
//      所以一題的證據會沿先備圖傳出去：答對把先備往上推、答錯把依賴它的節點往下拉。
//   5. 四象限信心度：答對＋確定＝真懂；答對＋猶豫＝可能猜對（證據打折）；
//      答錯＋確定＝頑固迷思（最優先）；答錯或跳過＋不確定＝知識空白。
//   6. 作答行為：3 秒內答錯＝秒猜，不拿來推論；答對但花超過預期 2.5 倍＝熟練度不足。
//   7. 時間軸路由（lib/exam-routing.ts）決定往前追幾層先備與題數。
// 結果的各節點精熟機率，之後直接當 BKT 的起始值（lib/grading.ts）。

export type Tier = 1 | 2 | 3
export type DNode = {
  id: string
  book: string
  unit: string
  unitTitle: string
  tier: Tier
  name: string
  items: string[]          // 這個節點底下的題型（能力 key）
  weight: number           // 對本次段考的重要度（範圍內：單元出題率分到各層；先備：0）
  depth: number            // 0＝範圍內；k＝往前第 k 層先備
}
export type DEdge = { from: string; to: string; w: number; reason?: string }   // from 是 to 的先備（節點 id）

export type Confidence = 'sure' | 'unsure' | 'skip'
export type Answer = {
  node: string
  qid: string
  skill: string
  correct: boolean | null  // null＝跳過（不會／還沒教）
  confidence: Confidence
  ms: number               // 作答時間
  expectedMs: number       // 預期時間
  misconception?: string   // 答錯＋確定時，學生選的「你是怎麼想的」
}
export type NodeState = 'mastered' | 'fragile' | 'misconception' | 'gap' | 'unsure' | 'untested'

export type Params = { slip: number; guess: number; useConfidence?: boolean }   // useConfidence=false：只看對錯（模擬比較用）
export const DEFAULT_PARAMS: Params = { slip: 0.1, guess: 0.25 }
export const RAPID_GUESS_MS = 3000
export const MASTERED = 0.75
export const NOT_MASTERED = 0.3

export type DiagModel = {
  nodes: DNode[]
  edges: DEdge[]
  p: Record<string, number>        // 各節點目前的精熟機率
  answers: Answer[]
  panel: Tier | null               // 第 1 階段後判定的層級
  anchorCount: number              // 第 1 階段定錨題數
  maxItems: number
  minItems: number
  backtrack: number                // 時間路由允許往前追幾層（更深的先備只推論、不出題）
  params: Params
}

const clamp = (x: number, a = 0.02, b = 0.98) => Math.min(b, Math.max(a, x))
const H = (p: number) => (p <= 0 || p >= 1 ? 0 : -(p * Math.log2(p) + (1 - p) * Math.log2(1 - p)))

/** 起始精熟機率：依上次段考成績區間（沒填＝0.5），基礎層高一點、進階層低一點 */
export function priorOf(tier: Tier, band: string | null | undefined): number {
  const base = ({ A: 0.7, B: 0.5, C: 0.3 } as Record<string, number>)[band ?? ''] ?? 0.5
  return clamp(base + (tier === 1 ? 0.1 : tier === 3 ? -0.12 : 0))
}

export function createModel(nodes: DNode[], edges: DEdge[], opts: { band?: string | null; maxItems: number; minItems: number; backtrack: number; anchorCount?: number; params?: Params }): DiagModel {
  const p: Record<string, number> = {}
  for (const n of nodes) p[n.id] = priorOf(n.tier, opts.band)
  const units = new Set(nodes.filter(n => n.depth === 0).map(n => `${n.book}:${n.unit}`))
  return {
    nodes, edges, p, answers: [], panel: null,
    anchorCount: Math.min(opts.anchorCount ?? 6, units.size, opts.maxItems),
    maxItems: opts.maxItems, minItems: Math.min(opts.minItems, opts.maxItems), backtrack: opts.backtrack, params: opts.params ?? DEFAULT_PARAMS,
  }
}

/** 一題的似然：依信心度調整失誤率與猜對率（四象限）。回傳 [P(觀察|會), P(觀察|不會)]；null＝不拿來推論（秒猜） */
export function likelihood(a: Pick<Answer, 'correct' | 'confidence' | 'ms'>, prm: Params = DEFAULT_PARAMS): [number, number] | null {
  if (a.correct === false && a.ms < RAPID_GUESS_MS && a.confidence !== 'sure') return null      // 秒猜
  if (prm.useConfidence === false) return a.correct ? [1 - prm.slip, prm.guess] : [prm.slip, 1 - prm.guess]
  if (a.correct === null || a.confidence === 'skip') return [0.08, 0.92]                       // 主動說不會：強烈表示沒學會
  if (a.correct) {
    const g = a.confidence === 'sure' ? prm.guess * 0.5 : Math.min(0.6, prm.guess * 2)          // 猶豫的答對多半是猜的
    return [1 - prm.slip, g]
  }
  const s = a.confidence === 'sure' ? prm.slip * 0.5 : prm.slip                                 // 確定卻答錯：很可能真的不會（迷思）
  return [s, 1 - prm.guess]
}

/** 沿先備圖傳遞證據（KST）：上升往先備推、下降往依賴它的節點拉，最多兩層，每層衰減一半 */
function propagate(m: DiagModel, id: string, delta: number, hop = 1, seen = new Set<string>([id])) {
  if (Math.abs(delta) < 0.005 || hop > 2) return
  const decay = hop === 1 ? 1 : 0.5
  if (delta > 0) {
    for (const e of m.edges) if (e.to === id && !seen.has(e.from)) {
      const old = m.p[e.from]; if (old == null) continue
      m.p[e.from] = clamp(old + e.w * decay * delta * (1 - old) / Math.max(0.05, 1 - (m.p[id] - delta)))
      seen.add(e.from); propagate(m, e.from, m.p[e.from] - old, hop + 1, seen)
    }
  } else {
    for (const e of m.edges) if (e.from === id && !seen.has(e.to)) {
      const old = m.p[e.to]; if (old == null) continue
      m.p[e.to] = clamp(old + e.w * decay * delta * old / Math.max(0.05, m.p[id] - delta))
      seen.add(e.to); propagate(m, e.to, m.p[e.to] - old, hop + 1, seen)
    }
  }
}

/** 記一題作答：更新節點機率並沿先備圖傳遞；回傳新模型（不改原物件） */
export function record(model: DiagModel, a: Answer): DiagModel {
  const m: DiagModel = { ...model, p: { ...model.p }, answers: [...model.answers, a] }
  const L = likelihood(a, m.params)
  if (L && m.p[a.node] != null) {
    const prior = m.p[a.node]
    const post = clamp((prior * L[0]) / (prior * L[0] + (1 - prior) * L[1]))
    m.p[a.node] = post
    propagate(m, a.node, post - prior)
  }
  if (m.panel == null && m.answers.length >= m.anchorCount) {
    const valid = m.answers.filter(x => likelihood(x, m.params))
    const rate = valid.length ? valid.filter(x => x.correct).length / valid.length : 0
    m.panel = rate >= 0.8 ? 3 : rate >= 0.4 ? 2 : 1
  }
  return m
}

/** 單題對節點的預期資訊量（熵減少），DINA 二元觀察 */
export function infoGain(p: number, prm: Params = DEFAULT_PARAMS): number {
  const pc = p * (1 - prm.slip) + (1 - p) * prm.guess
  const postC = (p * (1 - prm.slip)) / pc
  const postW = (p * prm.slip) / (1 - pc)
  return H(p) - (pc * H(postC) + (1 - pc) * H(postW))
}

export type NextPick = { node: string; stage: 1 | 2; reason: 'anchor' | 'scope' | 'prereq' } | null

/**
 * 下一題考哪個節點。
 * 第 1 階段（MST 定錨）：範圍內各單元依重要度輪流，考「標準」層。
 * 第 2 階段（CD-CAT）：範圍內＋「依賴它的範圍內節點看起來不會」的先備節點，挑 權重 × 資訊量 × 層級適配 × 先備連結 最大者。
 * @param available 這個節點還有沒有題目可出
 */
export function nextNode(m: DiagModel, available: (node: DNode) => boolean): NextPick {
  const n = m.answers.length
  if (n >= m.maxItems) return null
  const asked = new Map<string, number>()
  for (const a of m.answers) asked.set(a.node, (asked.get(a.node) ?? 0) + 1)

  if (n < m.anchorCount) {
    const askedUnits = new Set(m.answers.map(a => { const x = m.nodes.find(y => y.id === a.node); return x ? `${x.book}:${x.unit}` : '' }))
    const units = new Map<string, DNode[]>()
    for (const x of m.nodes) if (x.depth === 0) units.set(`${x.book}:${x.unit}`, [...(units.get(`${x.book}:${x.unit}`) ?? []), x])
    const order = [...units.entries()].filter(([k]) => !askedUnits.has(k))
      .sort((a, b) => b[1].reduce((s, x) => s + x.weight, 0) - a[1].reduce((s, x) => s + x.weight, 0))
    for (const [, ns] of order) {
      const pick = [...ns].sort((a, b) => Math.abs(a.tier - 2) - Math.abs(b.tier - 2)).find(available)
      if (pick) return { node: pick.id, stage: 1, reason: 'anchor' }
    }
  }

  // 停止規則：題數夠了、而且範圍內每個節點都已經很確定（會或不會）
  const scope = m.nodes.filter(x => x.depth === 0)
  if (n >= m.minItems && scope.every(x => m.p[x.id] >= MASTERED || m.p[x.id] <= NOT_MASTERED)) return null

  const maxW = Math.max(...scope.map(x => x.weight), 0.01)
  const weakDependents = (id: string) => m.edges.filter(e => e.from === id && m.p[e.to] != null && m.p[e.to] < 0.45 && (m.nodes.find(x => x.id === e.to)?.depth ?? 9) < (m.nodes.find(x => x.id === id)?.depth ?? 0))
  let best: { node: DNode; score: number } | null = null
  for (const x of m.nodes) {
    if ((asked.get(x.id) ?? 0) >= 2 || !available(x)) continue
    let w = x.weight
    if (x.depth > m.backtrack) continue                               // 超過時間路由的回溯深度：只推論、不出題
    if (x.depth > 0) {
      const deps = weakDependents(x.id)
      if (!deps.length) continue                                     // 先備只在「擋住範圍內節點」時才考
      w = 0.6 * maxW * Math.min(1, deps.length / 2 + 0.5)
    }
    const fit = m.panel == null ? 1 : [1, 0.75, 0.5][Math.abs(x.tier - m.panel)]
    const links = m.edges.filter(e => (e.from === x.id || e.to === x.id) && m.p[e.from === x.id ? e.to : e.from] != null).length
    const score = w * infoGain(m.p[x.id], m.params) * fit * (1 + 0.1 * Math.min(links, 4)) * ((asked.get(x.id) ?? 0) ? 0.6 : 1)
    if (score > 0.0005 && (!best || score > best.score)) best = { node: x, score }
  }
  return best ? { node: best.node.id, stage: 2, reason: best.node.depth > 0 ? 'prereq' : 'scope' } : null
}

// ── 結果 ──
export type NodeResult = DNode & { p: number; state: NodeState; asked: number; lowFluency: boolean; misconception?: string }
export type DiagResult = {
  readiness: number                   // 範圍內 Σ 權重 × 精熟機率
  band: 'A++' | 'A' | 'B++' | 'B' | 'C'
  items: number
  rapidGuess: number
  fluency: number                     // 預期時間 ÷ 實際時間 的平均（1＝剛好）
  nodes: NodeResult[]
  priorities: string[]                // 最該先補的節點 id（迷思優先，再依 權重 × 不會的機率）
  deferred: string[]                  // 看起來不會、但這次不追的先備節點（排到考後）
}

export function stateOf(p: number, answers: Answer[]): NodeState {
  if (!answers.length) return p >= MASTERED ? 'mastered' : p <= NOT_MASTERED ? 'gap' : 'untested'
  if (answers.some(a => a.correct === false && a.confidence === 'sure' && a.ms >= RAPID_GUESS_MS) && p < MASTERED) return 'misconception'
  if (p >= MASTERED) return 'mastered'
  if (answers.some(a => a.correct && a.confidence === 'unsure')) return 'fragile'
  if (p <= NOT_MASTERED) return 'gap'
  return 'unsure'
}

export function summarizeDiag(m: DiagModel): DiagResult {
  const backtrackDepth = m.backtrack
  const by = new Map<string, Answer[]>()
  for (const a of m.answers) by.set(a.node, [...(by.get(a.node) ?? []), a])
  const nodes: NodeResult[] = m.nodes.map(x => {
    const as = by.get(x.id) ?? []
    return {
      ...x, p: Math.round(m.p[x.id] * 100) / 100, state: stateOf(m.p[x.id], as), asked: as.length,
      lowFluency: as.some(a => a.correct && a.ms > 2.5 * a.expectedMs),
      misconception: as.find(a => a.misconception)?.misconception,
    }
  })
  const scope = nodes.filter(x => x.depth === 0)
  const W = scope.reduce((s, x) => s + x.weight, 0) || 1
  const readiness = Math.round((scope.reduce((s, x) => s + x.weight * x.p, 0) / W) * 100)
  const band = readiness >= 85 ? 'A++' : readiness >= 75 ? 'A' : readiness >= 60 ? 'B++' : readiness >= 45 ? 'B' : 'C'
  const rank = (x: NodeResult) => (x.state === 'misconception' ? 10 : 0) + x.weight * (1 - x.p)
  const priorities = scope.filter(x => x.state !== 'mastered').sort((a, b) => rank(b) - rank(a)).slice(0, 3).map(x => x.id)
  // 考後修復清單：擋住範圍內弱點的先備，這次沒追（超過回溯深度或沒考到）、也還沒證明會
  const deferred = nodes.filter(x => x.depth > 0 && x.p < MASTERED && (x.depth > backtrackDepth || x.asked === 0)
    && m.edges.some(e => e.from === x.id && (m.p[e.to] ?? 1) < 0.45)).map(x => x.id)
  const valid = m.answers.filter(a => a.correct !== null)
  return {
    readiness, band, items: m.answers.length,
    rapidGuess: m.answers.filter(a => likelihood(a, m.params) == null).length,
    fluency: valid.length ? Math.round((valid.reduce((s, a) => s + Math.min(1.5, a.expectedMs / Math.max(3000, a.ms)), 0) / valid.length) * 100) / 100 : 1,
    nodes, priorities, deferred,
  }
}

/** 預期作答時間：題幹與選項越長越久（國中生閱讀約每字 0.25 秒＋思考 20 秒） */
export const expectedMs = (stem: string, options: string[]) => Math.round(20000 + 250 * (stem.length + options.join('').length) * 0.6)
