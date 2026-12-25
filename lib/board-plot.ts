// 純函式數學式求值與函數圖取樣（零 eval / new Function）
// 確保黑板上的函數曲線與交點由數學式精確計算，而非 AI 盲猜像素座標。

type Token =
  | { type: 'num'; val: number }
  | { type: 'var' }
  | { type: 'const'; val: number }
  | { type: 'func'; name: string }
  | { type: 'op'; val: '+' | '-' | '*' | '/' | '^' }
  | { type: 'lp' }
  | { type: 'rp' }

const FUNCS = new Set(['sin', 'cos', 'tan', 'sqrt', 'abs', 'ln', 'log', 'exp'])

function normalizeExpr(raw: string): string {
  return raw
    .replace(/[\u2212\u2013]/g, '-')
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/²/g, '^2')
    .replace(/³/g, '^3')
    .replace(/π/g, 'pi')
    .trim()
}

function tokenize(expr: string): Token[] | null {
  const s = normalizeExpr(expr)
  if (!s || s.length > 200) return null
  const out: Token[] = []
  let i = 0
  while (i < s.length) {
    const ch = s[i]
    if (/\s/.test(ch)) { i++; continue }
    if (ch === '(') { out.push({ type: 'lp' }); i++; continue }
    if (ch === ')') { out.push({ type: 'rp' }); i++; continue }
    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      out.push({ type: 'op', val: ch }); i++; continue
    }
    if (/\d|\./.test(ch)) {
      const m = /^\d*(?:\.\d+)?/.exec(s.slice(i))
      if (!m || !m[0] || m[0] === '.') return null
      const val = Number(m[0])
      if (!Number.isFinite(val)) return null
      out.push({ type: 'num', val })
      i += m[0].length
      continue
    }
    if (/[a-zA-Z]/.test(ch)) {
      const m = /^[a-zA-Z]+/.exec(s.slice(i))!
      const rawWord = m[0].toLowerCase()
      // 支援像 xpi 或 ax 被切分，但常見的是函數名 / pi / e / x
      if (FUNCS.has(rawWord)) {
        out.push({ type: 'func', name: rawWord })
        i += rawWord.length
        continue
      }
      if (rawWord === 'pi') {
        out.push({ type: 'const', val: Math.PI })
        i += 2
        continue
      }
      if (rawWord === 'x') {
        out.push({ type: 'var' })
        i += 1
        continue
      }
      if (rawWord === 'e') {
        out.push({ type: 'const', val: Math.E })
        i += 1
        continue
      }
      // 處理單字元變數與常數連寫，例如 "xe" 或 "pix"（僅當前面開頭符合已知符號時逐字掃描）
      if (rawWord.startsWith('pi')) {
        out.push({ type: 'const', val: Math.PI })
        i += 2
        continue
      }
      if (rawWord[0] === 'x') {
        out.push({ type: 'var' })
        i += 1
        continue
      }
      if (rawWord[0] === 'e') {
        out.push({ type: 'const', val: Math.E })
        i += 1
        continue
      }
      return null
    }
    return null
  }
  return out
}

function canStartImplicitMul(t: Token | undefined): boolean {
  if (!t) return false
  return t.type === 'num' || t.type === 'var' || t.type === 'const' || t.type === 'func' || t.type === 'lp'
}

function applyFunc(name: string, v: number): number {
  if (!Number.isFinite(v)) return NaN
  switch (name) {
    case 'sin': return Math.sin(v)
    case 'cos': return Math.cos(v)
    case 'tan': return Math.tan(v)
    case 'sqrt': return v < 0 ? NaN : Math.sqrt(v)
    case 'abs': return Math.abs(v)
    case 'ln': return v <= 0 ? NaN : Math.log(v)
    case 'log': return v <= 0 ? NaN : Math.log10(v)
    case 'exp': return Math.exp(v)
    default: return NaN
  }
}

/**
 * 安全計算單變數數學表達式 f(x)；語法錯誤、除以 0 或無實數解回傳 NaN。
 * 支援 +, -, *, /, ^, (), 隱式乘法 (2x, 3(x-1), (x+1)(x-2)), pi, e, sin/cos/tan/sqrt/abs/ln/log/exp
 */
export function evalMathExpr(expr: string, x: number): number {
  if (!Number.isFinite(x)) return NaN
  const tokens = tokenize(expr)
  if (!tokens || !tokens.length) return NaN
  let pos = 0

  const peek = () => tokens[pos]
  const consume = () => tokens[pos++]

  function parseExpr(): number {
    let val = parseTerm()
    while (true) {
      const t = peek()
      if (t?.type === 'op' && (t.val === '+' || t.val === '-')) {
        consume()
        const rhs = parseTerm()
        val = t.val === '+' ? val + rhs : val - rhs
      } else break
    }
    return val
  }

  function parseTerm(): number {
    let val = parseUnary()
    while (true) {
      const t = peek()
      if (t?.type === 'op' && (t.val === '*' || t.val === '/')) {
        consume()
        const rhs = parseUnary()
        if (t.val === '/') {
          val = rhs === 0 ? NaN : val / rhs
        } else {
          val = val * rhs
        }
      } else if (canStartImplicitMul(t)) {
        const rhs = parsePower()
        val = val * rhs
      } else break
    }
    return val
  }

  function parseUnary(): number {
    const t = peek()
    if (t?.type === 'op' && (t.val === '+' || t.val === '-')) {
      consume()
      const v = parseUnary()
      return t.val === '-' ? -v : v
    }
    return parsePower()
  }

  function parsePower(): number {
    const base = parseAtom()
    const t = peek()
    if (t?.type === 'op' && t.val === '^') {
      consume()
      const exp = parseUnary()
      if (!Number.isFinite(base) || !Number.isFinite(exp)) return NaN
      const res = Math.pow(base, exp)
      return Number.isFinite(res) ? res : NaN
    }
    return base
  }

  function parseAtom(): number {
    const t = peek()
    if (!t) return NaN
    if (t.type === 'num') { consume(); return t.val }
    if (t.type === 'const') { consume(); return t.val }
    if (t.type === 'var') { consume(); return x }
    if (t.type === 'func') {
      consume()
      if (peek()?.type === 'lp') {
        consume()
        const arg = parseExpr()
        if (peek()?.type !== 'rp') return NaN
        consume()
        return applyFunc(t.name, arg)
      }
      // 允許 sin x 這類省略括號寫法
      return applyFunc(t.name, parseUnary())
    }
    if (t.type === 'lp') {
      consume()
      const inner = parseExpr()
      if (peek()?.type !== 'rp') return NaN
      consume()
      return inner
    }
    return NaN
  }

  const res = parseExpr()
  if (pos !== tokens.length || !Number.isFinite(res)) return NaN
  return res
}

const r2 = (n: number) => Math.round(n * 100) / 100

/**
 * 依數學表達式或折線點位取樣並轉換為 SVG Path，自動對超出範圍或漸近線斷點分段。
 */
export function sampleFunctionPath(opts: {
  expr?: string
  points?: [number, number][]
  xDomain: [number, number]
  yDomain: [number, number]
  width: number
  height: number
  pad: number
  samples?: number
}): { d: string; endPoint: [number, number] | null } {
  const [xMin, xMax] = opts.xDomain
  const [yMin, yMax] = opts.yDomain
  if (!(xMax > xMin) || !(yMax > yMin)) return { d: '', endPoint: null }

  const plotW = Math.max(1, opts.width - opts.pad * 2)
  const plotH = Math.max(1, opts.height - opts.pad * 2)
  const sx = (x: number) => r2(opts.pad + ((x - xMin) / (xMax - xMin)) * plotW)
  const sy = (y: number) => r2(opts.pad + ((yMax - y) / (yMax - yMin)) * plotH)

  const ySpan = yMax - yMin
  const yLow = yMin - ySpan * 0.18
  const yHigh = yMax + ySpan * 0.18
  const maxJump = ySpan * 1.4

  const segs: string[] = []
  let endPoint: [number, number] | null = null
  let open = false
  let prevY: number | null = null

  const pushPt = (x: number, y: number) => {
    const px = sx(x), py = sy(y)
    if (!open) {
      segs.push(`M${px},${py}`)
      open = true
    } else {
      segs.push(`L${px},${py}`)
    }
    if (x >= xMin && x <= xMax && y >= yMin - ySpan * 0.04 && y <= yMax + ySpan * 0.04) {
      endPoint = [px, py]
    }
  }

  if (opts.points && opts.points.length >= 2) {
    for (const [x, y] of opts.points) {
      if (!Number.isFinite(x) || !Number.isFinite(y) || y < yLow || y > yHigh) {
        open = false
        prevY = null
        continue
      }
      if (prevY !== null && Math.abs(y - prevY) > maxJump) open = false
      pushPt(x, y)
      prevY = y
    }
    return { d: segs.join(' '), endPoint }
  }

  if (!opts.expr) return { d: '', endPoint: null }
  const n = Math.max(24, Math.min(320, opts.samples ?? 160))
  for (let i = 0; i <= n; i++) {
    const x = xMin + ((xMax - xMin) * i) / n
    const y = evalMathExpr(opts.expr, x)
    if (!Number.isFinite(y) || y < yLow || y > yHigh) {
      open = false
      prevY = null
      continue
    }
    if (prevY !== null && Math.abs(y - prevY) > maxJump) {
      open = false
    }
    pushPt(x, y)
    prevY = y
  }

  return { d: segs.join(' '), endPoint }
}

const RESERVED = new Set([...FUNCS, 'pi'])
/** 可以當「可拖動參數」的字母（避開變數 x、y 與常數 e） */
export const PARAM_RE = /^[abchkmnprt]$/

/** 把式子裡的參數字母換成數值：bindParam('ax^2+k', 'a', -2) → '(-2)x^2+k'；函數名與 pi 不動 */
export function bindParam(expr: string, name: string, value: number): string {
  return expr.replace(/[a-zA-Z]+/g, word => {
    if (RESERVED.has(word.toLowerCase())) return word
    return Array.from(word, c => (c === name ? `(${value})` : c)).join('')
  })
}

/** 等加速度直線運動：t 秒時的速度與位移 */
export function motionAt(v0: number, a: number, t: number): { v: number; x: number } {
  return { v: v0 + a * t, x: v0 * t + 0.5 * a * t * t }
}
