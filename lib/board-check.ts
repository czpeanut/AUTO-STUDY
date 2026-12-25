// 板書內容的機械檢查（純函式）：AI 寫的數學式能算的就算一遍，算錯、圖和點對不上、缺章節都列出來，交給 AI 重寫。
import { modelParts, partId } from './board-models'
import { dist3, namedPoints } from './solid'
import { bindParam, evalMathExpr } from './board-plot'
import { isDiagramOp, PART_ORDER, type Beat, type BoardOp, type LessonKind, type Script } from './board'

/** 簡單 LaTeX → 可以算的算式；看不懂的（文字、單位、幾何符號）回 null */
export function texToExpr(raw: string): string | null {
  let s = raw.replace(/\\overline\s*\{([^{}]*)\}/g, '$1').replace(/\\left|\\right|\\[,;!: ]|\$/g, '').replace(/\\(times|cdot)/g, '*').replace(/\\div/g, '/').replace(/\\pi/g, 'pi')
  for (let i = 0; i < 6; i++) {
    const n = s
      .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '(($1)/($2))')
      .replace(/\\[dt]?frac\s*(\d)\s*(\d)/g, '(($1)/($2))')
      .replace(/\\sqrt\s*\{([^{}]*)\}/g, 'sqrt($1)')
      .replace(/\^\s*\{([^{}]*)\}/g, '^($1)')
    if (n === s) break
    s = n
  }
  s = s.replace(/\|([^|]+)\|/g, 'abs($1)').replace(/\s+/g, '')
  return s && !/[\\{}_|,，:：%°]/.test(s) && !/[^\x20-\x7e²³]/.test(s) ? s : null
}

/** 純數字的等式（可以連等）兩邊要相等；有未知數、算不出來的不判斷 */
export function wrongEquality(tex: string): boolean {
  if (/\\(approx|neq|ne|le|ge|leq|geq|Rightarrow|rightarrow|to|pm|equiv|sim|bmod|pmod)\b|[<>≈≠≤≥⇒→±]|\.\.\.|\\cdots|\\dots/.test(tex)) return false
  const sides = tex.split('=')
  if (sides.length < 2) return false
  const vals: number[] = []
  for (const side of sides) {
    const e = texToExpr(side)
    if (!e || /[a-zA-Z]/.test(e.replace(/sqrt|abs|pi/g, ''))) return false
    const v = evalMathExpr(e, 0)
    if (!Number.isFinite(v)) return false
    vals.push(v)
  }
  return vals.some(v => Math.abs(v - vals[0]) > 1e-6 * Math.max(1, Math.abs(vals[0])))
}

const mathRuns = (s: string) => [...s.matchAll(/\$([^$]+)\$/g)].map(m => m[1])

/** 變號後要正好是原來的相反數（代兩個 x 進去算） */
function badFlip(tex: string, flipped: string): boolean {
  const a = texToExpr(tex.replace(/^\+/, '')), b = texToExpr(flipped.replace(/^\+/, ''))
  if (!a || !b) return false
  // 只處理單一未知數：把字母都換成 x
  const letters = new Set((a + b).replace(/sqrt|abs|pi/g, '').match(/[a-zA-Z]/g) ?? [])
  if (letters.size > 1) return false
  const sub = (e: string) => (letters.size ? e.replace(/sqrt|abs|pi|[a-zA-Z]/g, w => (w.length > 1 ? w : 'x')) : e)
  return [1.7, 3.1].some(x => {
    const p = evalMathExpr(sub(a), x), q = evalMathExpr(sub(b), x)
    return Number.isFinite(p) && Number.isFinite(q) && Math.abs(p + q) > 1e-6
  })
}

function opProblems(op: BoardOp): string[] {
  const out: string[] = []
  const texts: string[] = []
  if ('text' in op && typeof op.text === 'string') texts.push(...mathRuns(op.text))
  if (op.op === 'card') texts.push(...op.lines.flatMap(mathRuns))
  if (op.op === 'derive') texts.push(...op.steps.map(s => s.tex))
  if (op.op === 'eq') {
    for (const t of [...op.lhs, ...op.rhs]) if (t.moveTo && t.flippedTex && badFlip(t.tex, t.flippedTex)) out.push(`移項變號錯了：${t.tex} 移過去不是 ${t.flippedTex}`)
    if (op.result) texts.push(...mathRuns(op.result))
  }
  if (op.op === 'cross' && op.check) texts.push(op.check.replace(/\$/g, ''))
  for (const t of texts) if (wrongEquality(t)) out.push(`算式兩邊不相等：${t}`)
  if (op.op === 'solid') {
    // 標在線上的長度要跟照尺寸畫出來的一樣
    const at = namedPoints(op)
    for (const s of op.segs ?? []) {
      const expr = s.label && texToExpr(s.label.replace(/\$/g, '').replace(/√(\d+)/g, '\\sqrt{$1}').split('=').pop()!.replace(/公分|cm/g, ''))
      const v = expr && !/[a-z]/i.test(expr.replace(/sqrt|pi/g, '')) ? evalMathExpr(expr, 0) : NaN
      const real = dist3(at[s.from], at[s.to])
      if (Number.isFinite(v) && Math.abs(v - real) > real * 0.01) out.push(`立體圖的 ${s.from}${s.to} 標 ${s.label}，但照給的尺寸是 ${Math.round(real * 100) / 100}（檢查尺寸或頂點順序）`)
    }
  }
  if (op.op === 'plot' && op.funcs.length && op.funcs.every(f => f.expr)) {
    for (const m of op.marks ?? []) {
      const tol = (op.yDomain[1] - op.yDomain[0]) * 0.02
      const on = op.funcs.some(f => Math.abs(evalMathExpr(op.param ? bindParam(f.expr!, op.param.name, op.param.to) : f.expr!, m.x) - m.y) <= tol)
      const onAxis = Math.abs(m.x) < 1e-9 || Math.abs(m.y) < 1e-9
      if (!on && !onAxis) out.push(`函數圖上標的點 (${m.x}, ${m.y}) 不在任何一條圖形上`)
    }
  }
  return out
}

const ids = (op: BoardOp): string[] => {
  const o = op as unknown as Record<string, unknown>
  const own = typeof o.id === 'string' ? [o.id] : []
  const inner = ['funcs', 'marks', 'bodies', 'arrows', 'trajectories', ...(op.op === 'solid' ? ['segs', 'faces'] : [])].flatMap(k => (Array.isArray(o[k]) ? (o[k] as { id?: string }[]).map(x => x.id).filter((x): x is string => !!x) : []))
  const parts = op.op === 'model' && op.id ? modelParts(op.kind, op.mode).map(p => partId(op.id!, p.id)) : []
  return [...own, ...inner, ...parts]
}
const MOVING = new Set<BoardOp['op']>(['eq', 'derive', 'cross', 'visual', 'plot', 'motion', 'vector', 'flow', 'wave', 'circuit', 'reaction', 'optics', 'balance', 'energy', 'thermo', 'model', 'solid', 'grammar', 'timeline', 'compare'])

/** 只留能對到板書元素的時間錨點，拿掉指向不存在元素的 mark／point */
const CUE = /\[\[@([\w-]+)\]\]/g
export function dropDangling(script: Script): Script {
  const all = script.beats.flatMap(b => b.board)
  const known = new Set(all.flatMap(ids))
  const models = new Set(all.flatMap(o => (o.op === 'model' || o.op === 'solid' ? ids(o).filter(i => i !== o.id) : [])))
  // 旁白提到模型的某個部位、卻沒寫標註動作：補一個光筆指過去
  const points = (b: Beat): BoardOp[] => [...new Set([...b.say.matchAll(CUE)].map(m => m[1]))]
    .filter(id => models.has(id) && !b.board.some(o => (o.op === 'mark' || o.op === 'point') && o.target === id))
    .map(target => ({ op: 'point', target }))
  return {
    ...script,
    beats: script.beats.map((b): Beat => ({
      ...b,
      say: b.say.replace(/\[\[@([\w-]+)\]\]/g, (m, id: string) => (known.has(id) ? m : '')),
      board: [...b.board.filter(o => (o.op !== 'mark' && o.op !== 'point') || known.has(o.target)), ...points(b)],
    })),
  }
}

/** 標記前面是「叫做、是…」、後面直接接標點：標記不會唸出來，句子會缺字 */
const HOLE = /(叫做|稱為|就是|是|這張|這個|看|被)((?:\[\[@[\w-]+\]\])+)\s*(?=[，。、；：！？,]|$)/g
/** 缺字的地方補上黑板那個東西的字（標題、一行字、方框的名稱） */
export function fillCues(script: Script): Script {
  const text = new Map(script.beats.flatMap(b => b.board.flatMap((o): [string, string][] => {
    const t = o.op === 'card' ? o.head : o.op === 'line' || o.op === 'note' || o.op === 'answer' ? o.text : ''
    return 'id' in o && o.id && t && t.length <= 24 ? [[o.id, t]] : []
  })))
  return { ...script, beats: script.beats.map((b): Beat => ({
    ...b, say: b.say.replace(HOLE, (m, _w, cues: string) => m + (text.get(cues.match(/@([\w-]+)\]\]$/)?.[1] ?? '') ?? '')),
  })) }
}

const REQUIRED: Record<LessonKind, string[]> = {
  concept: ['hook', 'concept', 'example', 'mistake', 'summary'],
  solve: ['analyze', 'solve', 'verify', 'summary'],
}
const LABEL: Record<string, string> = Object.fromEntries(PART_ORDER.map(p => [p.id, p.label]))

/** 列出要請 AI 改的地方；math 是一定要改的錯，form 是章節或畫面不夠完整 */
export function reviewScript(script: Script, kind: LessonKind): { math: string[]; form: string[] } {
  // 「常見錯誤」會故意寫錯的算式，不檢查
  const math = script.beats.flatMap((b, i) => b.part === 'mistake' ? [] : [
    ...b.board.filter(o => !(o.op === 'card' && o.kind === 'mistake')).flatMap(opProblems),
    ...mathRuns(b.say).filter(wrongEquality).map(t => `算式兩邊不相等：${t}`),
  ].map(m => `第 ${i + 1} 段：${m}`))
  const form: string[] = []
  script.beats.forEach((b, i) => { if (b.say.search(HOLE) >= 0) form.push(`第 ${i + 1} 段旁白有缺字：[[@id]] 不會唸出來，後面要接完整的詞`) })
  const parts = new Set(script.beats.map(b => b.part))
  const missing = REQUIRED[kind].filter(p => !parts.has(p as Beat['part']))
  if (missing.length) form.push(`缺少章節：${missing.map(p => `${LABEL[p]}（part: ${p}）`).join('、')}`)
  const all = script.beats.flatMap(b => b.board)
  if (!all.some(o => MOVING.has(o.op))) form.push('整份沒有任何動畫圖解，至少要有一個')
  if (kind === 'concept' && !all.some(isDiagramOp)) form.push('觀念課至少要有一個會動的圖（不是只有算式）')
  if (kind === 'concept' && !all.some(o => o.op === 'card' && (o.kind === 'definition' || o.kind === 'theorem' || o.kind === 'formula'))) form.push('觀念課要有定義、性質或公式的 card')
  if (!all.some(o => o.op === 'answer' || o.op === 'card')) form.push('沒有把結論寫在黑板上')
  const empty = script.beats.filter(b => !b.board.length).length
  if (empty > 1) form.push(`有 ${empty} 段只有旁白、黑板沒有動作`)
  return { math, form }
}

/** AI 寫了、但格式不對沒畫出來的圖（清理時被丟掉） */
export function droppedOps(raw: unknown, script: Script): string[] {
  const rawBeats = (raw as { beats?: { board?: { op?: string }[] }[] } | null)?.beats
  if (!Array.isArray(rawBeats)) return []
  const count = (list: (string | undefined)[]) => list.reduce<Record<string, number>>((m, o) => (o ? { ...m, [o]: (m[o] ?? 0) + 1 } : m), {})
  const want = count(rawBeats.flatMap(b => (Array.isArray(b?.board) ? b.board.map(o => o?.op) : [])))
  const got = count(script.beats.flatMap(b => b.board.map(o => o.op)))
  return Object.entries(want)
    .filter(([op, n]) => (MOVING.has(op as BoardOp['op']) || op === 'card') && (got[op] ?? 0) < n)
    .map(([op]) => `${op} 動作沒有畫出來：格式不對，或同一個畫面東西太多（先用 clear 換幕）`)
}

/** 只留指定段落的隨堂小考 */
export function keepQuizzes(script: Script, beats: number[]): Script {
  return { ...script, beats: script.beats.map((b, i): Beat => {
    if (!b.quiz || beats.includes(i)) return b
    const { quiz: _drop, ...rest } = b
    void _drop
    return rest
  }) }
}
