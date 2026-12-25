// 板書沒標時間點時，依內容找旁白唸到哪裡（純函式）。位置＝去掉空白的唸稿第幾個字。

const DIGIT = '零一二三四五六七八九'

/** 12.5 → 十二點五、144 → 一百四十四（四位數以內；更長的逐字唸） */
export function zhNumber(s: string): string {
  const [a, b] = s.split('.')
  let out = ''
  if (a.length > 4) out = Array.from(a, c => DIGIT[+c]).join('')
  else {
    let zero = false
    Array.from(a).forEach((c, i) => {
      const unit = ['', '十', '百', '千'][a.length - 1 - i]
      if (c === '0') { zero = out !== ''; return }
      out += (zero ? '零' : '') + (c === '1' && unit === '十' && !out ? '' : DIGIT[+c]) + unit
      zero = false
    })
    out ||= '零'
  }
  return b ? `${out}點${Array.from(b, c => DIGIT[+c]).join('')}` : out
}

export type Norm = { chars: string[]; at: number[] }
const QUOTE = /[「」『』（）()【】《》"'′*]/

/** 數字都變中文、括號引號拿掉；at 記得每個字原本在第幾個 */
export function normalize(text: string): Norm {
  const chars: string[] = [], at: number[] = []
  let i = 0
  for (const m of text.replace(/\s/g, '').matchAll(/\d+(?:\.\d+)?|[\s\S]/gu)) {
    const raw = m[0]
    const read = /^\d/.test(raw) ? zhNumber(raw) : QUOTE.test(raw) ? '' : raw.toLowerCase().replace('兩', '二')
    for (const c of read) { chars.push(c); at.push(i) }
    i += Array.from(raw).length
  }
  return { chars, at }
}

/** 最長的相同片段，太短就當沒提到；回傳原文位置 */
export function spokenAt(spoken: Norm, text: string, from: number, min: number): { pos: number; end: number } | null {
  const a = spoken.chars, t = normalize(text).chars
  let start = -1, len = 0
  for (let i = 0; i < a.length; i++) {
    if (spoken.at[i] < from) continue
    for (let j = 0; j < t.length; j++) {
      let k = 0
      while (i + k < a.length && j + k < t.length && a[i + k] === t[j + k]) k++
      if (k > len) { start = i; len = k }
    }
  }
  return len >= min ? { pos: spoken.at[start], end: spoken.at[start + len - 1] + 1 } : null
}

const COMMON = new Set(['我們', '題目', '這題', '這個', '所以', '因為', '就是', '等於', '可以', '一個'])
const EDGE = /[，。！？；：、,!?;:]/

/** 這行板書講的是旁白哪一個子句：比相同的二字詞，取最像的那句 */
export function clauseOf(spoken: Norm, text: string, from: number): number | null {
  const t = normalize(text).chars.filter(c => !EDGE.test(c)), want = new Set<string>()
  for (let i = 0; i + 1 < t.length; i++) if (!COMMON.has(t[i] + t[i + 1])) want.add(t[i] + t[i + 1])
  const a = spoken.chars
  let pos = -1, most = 0
  for (let i = 0; i < a.length;) {
    let j = i
    while (j < a.length && !EDGE.test(a[j])) j++
    if (j > i && spoken.at[i] >= from) {
      const got = new Set<string>()
      let first = -1
      for (let k = i; k + 1 < j; k++) if (want.has(a[k] + a[k + 1])) { got.add(a[k] + a[k + 1]); if (first < 0) first = k }
      if (got.size > most) { most = got.size; pos = spoken.at[first] }
    }
    i = j + 1
  }
  return most >= 2 || (most && most / want.size >= 0.3) ? pos : null
}

/** 答案什麼時候寫：最後一次講「答案」「選」的地方，沒有就最後一句 */
export function answerAt(spoken: Norm): number {
  const a = spoken.chars
  const said = a.findLastIndex((c, i) => c === '選' || (c === '答' && a[i + 1] === '案') || (c === '正' && a[i + 1] === '確'))
  if (said >= 0) return spoken.at[said]
  const edge = a.slice(0, -1).findLastIndex(c => EDGE.test(c))
  return spoken.at[edge + 1] ?? 0
}
