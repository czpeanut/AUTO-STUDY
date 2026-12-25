// 線段記號（純函式）：課本寫線段（長度）要加上橫線 \overline{AB}，AI 常漏掉，由程式補。
// 只用在數學的幾何內容；三角形 ABC、∠ABC、四邊形 ABCD、直線／射線／弧 AB 都不動。

const GEOMETRY = /\\(triangle|angle|overline|perp|parallel|odot|cong|sim)|[△∠⊥]|[三四五六多]邊形|三角形|梯形|矩形|菱形|線段|邊長|稜|對角線|圓心|半徑|斜邊|底邊|全等|相似形|角柱|角錐|圓錐|圓柱|長方體|正方體|正方形|長方形|中點|重心|外心|內心/
/** 兩個大寫字母但不是線段：HL 全等、AI、OK… */
const NOT_SEGMENT = new Set(['HL', 'AI', 'OK', 'ID', 'NG'])
/** 前面寫明是直線、射線、弧、向量（含「直線 AB、AC」連著列的）→ 不是線段 */
const OTHER_LINE = /(直線|射線|弧|向量)[\s${}]*([A-Z]{2}[\s${}、和與跟及]*)*$/

const POINT = "[A-Z](?:_\\d|_\\{\\d+\\})?['′]*"
const PAIR = new RegExp(`^(${POINT})(${POINT})$`)
// 依序：帶大括號的指令（弧、直線、文字…；只有分數、根號、外框要看裡面）、上下標、三角形與角、其他指令、一串字母
const TOKEN = new RegExp([
  '\\\\(?:overset|stackrel)\\s*\\{[^{}]*\\}\\s*\\{[^{}]*\\}',
  '\\\\(?!(?:[dt]?frac|sqrt|boxed)(?![a-zA-Z]))[a-zA-Z]+\\s*\\{(?:[^{}]|\\{[^{}]*\\})*\\}',
  '[_^]\\s*\\{[^{}]*\\}',
  "\\\\(?:triangle|angle|square|odot)\\s*(?:[A-Z](?:_\\d|_\\{\\d+\\})?['′]*)+",
  '\\\\[a-zA-Z]+\\s*',
  "(?:[A-Za-z](?:_\\d|_\\{\\d+\\})?['′]*)+",
].join('|'), 'g')

const isSegment = (run: string, before: string) => {
  const m = run.match(PAIR)
  return Boolean(m && m[1] !== m[2] && !NOT_SEGMENT.has(run) && !OTHER_LINE.test(before))
}

/** 一段 LaTeX（不含 $）。before＝前面的文字，用來看是不是「直線 AB」 */
export function segmentTex(tex: string, before = ''): string {
  return tex.replace(/\\overline\s+([A-Z]{2})(?![A-Za-z])/g, '\\overline{$1}')
    .replace(TOKEN, (run: string, i: number, all: string) => (isSegment(run, before + all.slice(0, i)) ? `\\overline{${run}}` : run))
}

const BARE = /(?<![A-Za-z0-9@\\{_'′-])[A-Z]['′]?[A-Z]['′]?(?![A-Za-z0-9_'′-])/g

/** 一般文字：$…$ 裡面照 LaTeX 補；bare＝沒寫在 $ 裡的 AB 也補 */
export function segmentText(s: string, bare = true): string {
  let out = ''
  s.split(/(?<!\\)(\$[^$]*\$)/).forEach((part, i) => {
    if (i % 2) out += `$${segmentTex(part.slice(1, -1), out)}$`
    else if (!bare || part.includes('$')) out += part
    else {
      const before = out
      out += part.replace(BARE, (run: string, j: number) => (isSegment(run, before + part.slice(0, j)) ? `$\\overline{${run}}$` : run))
    }
  })
  return out
}

const TEX_KEYS = new Set(['tex', 'flippedTex', 'formula', 'expr'])
const TEXT_KEYS = new Set(['say', 'text', 'why', 'head', 'lines', 'q', 'options', 'note', 'points', 'pitfalls'])

/** 整份講解或教材內容：是幾何才補；補過的再跑一次不會變 */
export function markSegments<T>(content: T, context = ''): T {
  if (!GEOMETRY.test(context + JSON.stringify(content))) return content
  const walk = (v: unknown, key: string): unknown => {
    if (key === 'figure') return v   // 幾何圖的標籤是 SVG 文字，不能放 LaTeX
    if (typeof v === 'string') return TEX_KEYS.has(key) ? segmentTex(v) : segmentText(v, TEXT_KEYS.has(key))
    if (Array.isArray(v)) return v.map(x => walk(x, key))
    if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x, k)]))
    return v
  }
  return walk(content, '') as T
}
