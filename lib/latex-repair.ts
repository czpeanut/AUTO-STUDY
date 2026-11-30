// 快照：czpeanut/student-app lib/latex-repair.ts（2026-11-29），MathText 用；不要單邊改
/**
 * LaTeX 反斜線被 JSON 跳脫吃掉的修補。
 *
 * AI 在 JSON 字串裡寫 LaTeX 時常只給一個反斜線（"\neq"、"\triangle"、"\frac"）。
 * 這幾個剛好是合法的 JSON 跳脫（\n \t \f \b \r），JSON.parse 不會報錯，
 * 而是默默變成換行／tab 等控制字元：`\neq` 存成「換行 + eq」、`\triangle` 存成「tab + riangle」，
 * 公式就再也渲染不出來。`\underline` 這類以 \u 開頭的則會讓整包 JSON 解析失敗。
 *
 * 只認得下面這份 LaTeX 指令清單，避免誤傷真正的換行（例如英文題目換行後以字母開頭）。
 */

const LATEX_WORDS = new Set([
  // \b
  'beta', 'bar', 'because', 'bot', 'bigcirc', 'binom', 'boxed', 'bf', 'bmod', 'big', 'bigg', 'bigl', 'bigr',
  'biggl', 'biggr', 'bullet', 'backslash', 'bmatrix', 'begin', 'bigcup', 'bigcap', 'boldsymbol', 'bowtie', 'blacktriangle',
  // \f
  'frac', 'forall', 'flat', 'frown', 'fbox', 'footnotesize',
  // \n
  'neq', 'ne', 'nabla', 'not', 'notin', 'nu', 'neg', 'nexists', 'nleq', 'ngeq', 'nmid', 'nparallel',
  'newline', 'nsubseteq', 'nless', 'ngtr', 'nolimits', 'normalsize', 'nsim', 'ncong',
  // \r
  'right', 'rho', 'rightarrow', 'rangle', 'rm', 'rceil', 'rfloor', 'rbrace', 'rvert', 'rVert',
  'rightleftharpoons', 'root', 'rbrack',
  // \t
  'times', 'tan', 'tanh', 'theta', 'triangle', 'text', 'textbf', 'textit', 'textrm', 'tau', 'therefore',
  'to', 'top', 'tfrac', 'tilde', 'tiny', 'textstyle', 'triangleq', 'triangleleft', 'triangleright',
  'textcircled', 'textcolor', 'tbinom',
  // \u（\u 後面不是 4 位十六進位數字時，JSON.parse 會整包失敗）
  'underline', 'underbrace', 'uparrow', 'upsilon', 'updownarrow', 'unit',
])

const ESCAPE_LETTERS = 'bfnrtu'

/**
 * JSON 文字 → 把字串內「看起來是 LaTeX 指令」的單一反斜線加倍，再交給 JSON.parse。
 * 已經正確加倍的 \\frac 不動；真正的跳脫（\n 換行後接中文、\" 等）不動。
 */
export function protectLatexEscapes(raw: string): string {
  let out = ''
  let inStr = false
  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (!inStr) {
      out += ch
      if (ch === '"') inStr = true
      continue
    }
    if (ch === '"') { out += ch; inStr = false; continue }
    if (ch !== '\\') { out += ch; continue }
    const next = raw[i + 1] ?? ''
    if (ESCAPE_LETTERS.includes(next)) {
      const word = /^[A-Za-z]+/.exec(raw.slice(i + 1))?.[0] ?? ''
      if (LATEX_WORDS.has(word)) { out += '\\\\'; continue }
    }
    // 其他跳脫（含 \\、\"）：原樣保留這兩個字元
    out += ch + next
    i++
  }
  return out
}

const CONTROL_TO_LETTER: Record<string, string> = { '\b': 'b', '\f': 'f', '\n': 'n', '\r': 'r', '\t': 't' }

/**
 * 已經存進資料庫的壞資料：把「控制字元 + 指令剩下的字母」還原成 LaTeX 指令。
 * 例：「換行 + eq」→ `\neq`、「tab + riangle」→ `\triangle`。重複呼叫結果不變。
 */
export function repairLatexControlChars(text: string): string {
  if (!/[\b\f\n\r\t]/.test(text)) return text
  return text.replace(/[\b\f\n\r\t]([A-Za-z]+)/g, (m, rest: string) => {
    const word = CONTROL_TO_LETTER[m[0]] + rest
    return LATEX_WORDS.has(word) ? '\\' + word : m
  })
}
