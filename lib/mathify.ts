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
  if (n % 2 === 1) t = t.slice(0, t.lastIndexOf('$')).trimEnd()
  return t
}
