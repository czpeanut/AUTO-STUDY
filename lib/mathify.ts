// 數學式顯示的小修補（純函式）：題庫或 AI 文字裡漏了 $ 的 LaTeX、被截斷後 $ 不成對。

const CJK = /[㐀-鿿＀-￯]/
const LATEXISH = /\\[a-zA-Z]+|\^|_\{|\{[^}]*\}/

/** 整段沒有 $、也沒有中文，但看起來是 LaTeX（例：2x^{2}+4x-16、\sqrt{12}）→ 包成 $…$ */
export function autoMath(s: string): string {
  const t = s.trim()
  if (!t || t.includes('$') || CJK.test(t) || !LATEXISH.test(t)) return s
  return `$${t}$`
}

/**
 * AI 回的 JSON 裡沒跳脫的 LaTeX：`\neq`、`\times`、`\frac` 會被 JSON 當成 \n、\t、\f 控制字元。
 * 解析前把「單一反斜線＋兩個以上英文字母」改成雙反斜線（真的換行 \n 後面接英文字的情況極少）。
 */
export function protectLatexInJson(raw: string): string {
  raw = firstJson(raw)
  return raw.replace(/(?<!\\)\\(?=[a-zA-Z]{2,})/g, '\\\\')
}

/** AI 多跳脫一次的 LaTeX（字串裡是 \\sqrt）還原成 \sqrt；KaTeX 會把 \\ 當成換行 */
export function unescapeLatex(s: string): string {
  return s.replace(/\\\\(?=[a-zA-Z])/g, '\\')
}

/** 文字裡完全沒有 $，但夾著 LaTeX 指令 → 把含指令的非中文片段包成 $…$（也會先還原多跳脫的反斜線） */
export function wrapLatexRuns(raw: string): string {
  const s = unescapeLatex(raw)
  if (s.includes('$') || !/\\[a-zA-Z]+/.test(s)) return s
  return s.replace(/[^㐀-鿿＀-￯]+/g, run => {
    if (!/\\[a-zA-Z]+/.test(run)) return run
    const lead = run.match(/^\s*/)![0], tail = run.match(/\s*$/)![0]
    return `${lead}$${run.trim()}$${tail}`
  })
}

/** 截斷到 max 字，且不留下落單的 $（從最後一個 $ 之前切掉） */
export function clipMath(s: string, max: number): string {
  let t = s.trim().slice(0, max)
  const n = (t.match(/(?<!\\)\$/g) ?? []).length
  const last = t.lastIndexOf('$')
  // 落單的 $ 後面接數字是金額（cost me $500），留著
  if (n % 2 === 1 && !/^\d[\d,.]*(?![\d,.=+\-^\\])/.test(t.slice(last + 1))) t = t.slice(0, last).trimEnd()
  return t
}

const balanced = (s: string) => {
  let b = 0, p = 0
  for (const c of s) {
    if (c === '{') b++; else if (c === '}') b--; else if (c === '(') p++; else if (c === ')') p--
    if (b < 0 || p < 0) return false
  }
  return b === 0 && p === 0 && !s.endsWith('\\')
}

/**
 * 步驟流程的式子（不含 $）塞進 max 字：先拿掉 \left \right、多餘空白；還太長就以「=」分段只留前面幾段。
 * 已經被截斷的（括號不成對）→ 去掉最後一段。整段救不回來回空字串。
 */
/** 縮短 LaTeX（不改意思）：拿掉 \\left \\right、運算符旁的空白，\\frac{1}{2} → \\frac12 */
export function compactTex(m: string): string {
  return m.replace(/\\left\s*|\\right\s*/g, '').replace(/\\[dt]?frac\{(\w)\}\{(\w)\}/g, '\\frac$1$2')
    .replace(/\s*([=+\-<>])\s*/g, '$1').replace(/\s+/g, ' ').trim()
}

export function fitExpr(raw: string, max = 60): string {
  const t = compactTex(unescapeLatex(raw).replace(/\$/g, ''))
  if (t.length <= max && balanced(t)) return t
  const parts = t.split('=')
  let out = ''
  for (const part of parts) {
    const next = out ? `${out}=${part}` : part
    if (next.length > max || !balanced(part)) break
    out = next
  }
  return out
}

/**
 * 短格子（比較表等）的文字塞進 max 字：數學式先縮短；還太長就只留每個式子「=」前面那段；
 * 再不行就截斷並去掉落單的 $。括號不成對的式子（之前被截斷的）整段拿掉。
 */
export function fitMathText(raw: string, max: number): string {
  let s = autoMath(wrapLatexRuns(raw))
  if ((s.match(/(?<!\\)\$/g) ?? []).length % 2) s = clipMath(s, s.length).replace(/[\s(（:：=,，]+$/, '')   // 之前被截斷、$ 落單
  s = s.replace(/\$([^$]*)\$/g, (_, m: string) => { const c = compactTex(m); return c && balanced(c) ? `$${c}$` : '' })
  if (s.length <= max) return s.trim()
  const first = s.replace(/\$([^$]*)\$/g, (_, m: string) => `$${m.split('=')[0]}$`)
  if (first.length <= max) return first.trim()
  return clipMath(s, max).replace(/[\s(（:：=,，]+$/, '')
}

/**
 * MathText（快照）把「英文字母＋$＋數字」當成貨幣（US$10），所以 `$\rightarrow$ 2為質數`、`$x$ 2個`
 * 的收尾 $ 會被當成錢字號，整個式子不渲染。收尾 $ 前面是英文字母、後面接數字時，在 $ 前補 {}（不影響顯示）。
 * $ 總數是單數（可能真的是貨幣）時不動。
 */
export function guardMathDollars(s: string): string {
  const pos: number[] = []
  for (let i = 0; i < s.length; i++) {
    if (s[i] !== '$' || s[i - 1] === '\\') continue
    if (s[i + 1] === '$') { i++; continue }            // $$ 區塊公式不管
    pos.push(i)
  }
  if (!pos.length || pos.length % 2) return s
  let out = '', last = 0
  for (let k = 1; k < pos.length; k += 2) {
    const i = pos[k]
    if (/[A-Za-z]/.test(s[i - 1] ?? '') && /^\s?\d/.test(s.slice(i + 1))) { out += s.slice(last, i) + '{}'; last = i }
  }
  return out + s.slice(last)
}

const PLAIN: Record<string, string> = {
  times: '×', cdot: '·', div: '÷', pm: '±', le: '≤', leq: '≤', ge: '≥', geq: '≥', ne: '≠', neq: '≠', approx: '≈', rightarrow: '→', to: '→', Rightarrow: '⇒',
  theta: 'θ', lambda: 'λ', alpha: 'α', beta: 'β', Delta: 'Δ', pi: 'π', Omega: 'Ω', rho: 'ρ', degree: '°', circ: '°',
}
const SUB = '₀₁₂₃₄₅₆₇₈₉', SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹'

/** SVG 文字裡不能放 KaTeX：把簡單 LaTeX 換成一般字元（60\text{gw} → 60gw、x^2 → x²） */
export function texToPlain(raw: string): string {
  const digits = (d: string, set: string) => Array.from(d, c => set[Number(c)]).join('')
  return unescapeLatex(raw).replace(/\$/g, '')
    .replace(/\\(?:text|mathrm|mathbf)\s*\{([^{}]*)\}/g, '$1')
    .replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, '$1/$2')
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, '√$1')
    .replace(/\\([a-zA-Z]+)\s?/g, (_, w: string) => PLAIN[w] ?? '')
    .replace(/_\{?(\d+)\}?/g, (_, d: string) => digits(d, SUB)).replace(/\^\{?(\d+)\}?/g, (_, d: string) => digits(d, SUP))
    .replace(/\\[,;!: ]/g, ' ').replace(/[{}]/g, '').trim()
}

/** 取出 JSON 並修好括號：AI 有時會多吐或漏掉一個 ] 或 }，整份就解析不了。括號都對的不會改到 */
export function firstJson(raw: string): string {
  const start = raw.search(/[{[]/)
  if (start < 0) return raw
  const stack: string[] = []
  let out = '', inStr = false
  for (let i = start; i < raw.length; i++) {
    const ch = raw[i]
    if (inStr) {
      out += ch
      if (ch === '\\') out += raw[++i] ?? ''
      else if (ch === '"') inStr = false
      continue
    }
    if (ch === '}' || ch === ']') {
      if (stack[stack.length - 1] !== ch) {
        // 後面還有內容：這個括號是多的；已經到結尾：前面漏了，補到對得上為止
        if (!stack.includes(ch) || !/^[\]}\s`]*$/.test(raw.slice(i))) continue
        while (stack[stack.length - 1] !== ch) out += stack.pop()
      }
      stack.pop()
      out += ch
      if (!stack.length) return out
      continue
    }
    if (ch === '"') inStr = true
    else if (ch === '{') stack.push('}')
    else if (ch === '[') stack.push(']')
    out += ch
  }
  return inStr ? raw : out + stack.reverse().join('')
}
