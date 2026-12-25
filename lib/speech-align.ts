// 語音對齊（純函式）：從語音波形找出真正的停頓，跟旁白的標點對起來，算出「唸到第幾個字是第幾毫秒」。
// 參數用 24 段真實語音校準（語音辨識標出每字時間）：誤差中位 0.1 秒、九成在 0.3 秒內；只照字數估是 0.36／0.96 秒。
// 位置一律用「去掉空白後的第幾個字」。

/** 對好的錨點：pos 唸完時是 end、下一個字從 start 開始（中間是停頓） */
export type Anchor = { pos: number; end: number; start: number }

const STRONG = /[。！？!?…]/, MID = /[，；：,;:—]/, WEAK = /[、.「」『』（）()]/
export const squeeze = (s: string) => s.replace(/\s/g, '')

/** 每個字大約佔多少時間：國字 1、英文單字每個字母 0.5、標點 0 */
export function charWeights(text: string): number[] {
  const cs = Array.from(text), latin = (c?: string) => Boolean(c && /[A-Za-z]/.test(c))
  return cs.map((c, i) => (/\d/.test(c) ? 1.2 : latin(c) ? (latin(cs[i - 1]) || latin(cs[i + 1]) ? 0.5 : 1.2)
    : c === '.' && /\d/.test(cs[i + 1] ?? '') ? 1 : /[\p{P}\p{S}]/u.test(c) ? 0 : 1))
}

/** 語音裡安靜的地方（毫秒），第一段是開頭、最後一段是結尾的空白 */
export function findPauses(pcm: Float32Array, rate: number, minMs = 90): { from: number; to: number; pauses: { a: number; b: number }[] } {
  const hop = Math.max(1, Math.round(rate / 100)), n = Math.floor(pcm.length / hop), rms = new Float32Array(n)
  for (let i = 0; i < n; i++) { let s = 0; for (let j = i * hop; j < (i + 1) * hop; j += 2) s += pcm[j] * pcm[j]; rms[i] = Math.sqrt(s / (hop / 2)) }
  const loud = [...rms].sort((x, y) => x - y)[Math.floor(n * 0.9)] ?? 0
  const quiet = (i: number) => rms[i] < loud * 0.1
  let from = 0, to = n
  while (from < n && quiet(from)) from++
  while (to > from && quiet(to - 1)) to--
  const pauses: { a: number; b: number }[] = []
  for (let i = from; i < to; i++) {
    if (!quiet(i)) continue
    let j = i
    while (j < to && quiet(j)) j++
    if ((j - i) * 10 >= minMs) pauses.push({ a: i * 10, b: j * 10 })
    i = j
  }
  return { from: from * 10, to: to * 10, pauses }
}

/** 標點和停頓配對：語速要平均，句號比逗號更該配到停頓 */
export function alignSpeech(text: string, pcm: Float32Array, rate: number): Anchor[] {
  const cs = Array.from(squeeze(text)), w = charWeights(squeeze(text)), cum = [0]
  for (const x of w) cum.push(cum[cum.length - 1] + x)
  const total = cum[cs.length], { from, to, pauses } = findPauses(pcm, rate)
  const whole = [{ pos: 0, end: from, start: from }, { pos: cs.length, end: to, start: to }]
  if (total < 4 || to - from < 400) return whole
  // 連在一起的標點算同一個斷點，取最強的
  const cuts: { pos: number; w: number; miss: number }[] = []
  cs.forEach((c, i) => {
    if (w[i] > 0) return
    const miss = STRONG.test(c) ? 2.5 : MID.test(c) ? 1.2 : WEAK.test(c) ? 0.3 : 0
    const last = cuts[cuts.length - 1]
    if (last && last.w === cum[i]) { last.pos = i + 1; last.miss = Math.max(last.miss, miss) } else cuts.push({ pos: i + 1, w: cum[i], miss })
  })
  const K = cuts.filter(c => c.w > 0 && c.w < total)
  const silent = [0]
  for (const p of pauses) silent.push(silent[silent.length - 1] + p.b - p.a)
  const unit = (to - from - silent[pauses.length] * 0.9) / total
  const extra = pauses.map(p => Math.min(2, (p.b - p.a) / 250)), extraCum = [0]
  for (const e of extra) extraCum.push(extraCum[extraCum.length - 1] + e)
  const missCum = [0]
  for (const k of K) missCum.push(missCum[missCum.length - 1] + k.miss)
  // best[i][p]：第 i 個斷點配第 p 個停頓的最低成本
  const m = K.length, n = pauses.length
  const link = (i: number, p: number, j: number, q: number) => {
    const w0 = i < 0 ? 0 : K[i].w, w1 = j >= m ? total : K[j].w, t0 = p < 0 ? from : pauses[p].b, t1 = q >= n ? to : pauses[q].a
    const want = (w1 - w0) * unit, got = t1 - t0 - (silent[q >= n ? n : q] - silent[p + 1])
    if (got <= 0) return Infinity
    const d = (got - want) / 1000
    return (d * d) / (0.35 * (want / 1000) + 0.1) + (missCum[j >= m ? m : j] - missCum[i + 1]) + (extraCum[q >= n ? n : q] - extraCum[p + 1])
  }
  const best = K.map(() => new Array<number>(n).fill(Infinity)), prev = K.map(() => new Array<[number, number]>(n).fill([-1, -1]))
  for (let j = 0; j < m; j++) for (let q = 0; q < n; q++) {
    best[j][q] = link(-1, -1, j, q)
    for (let i = 0; i < j; i++) for (let p = 0; p < q; p++) {
      const c = best[i][p] + link(i, p, j, q)
      if (c < best[j][q]) { best[j][q] = c; prev[j][q] = [i, p] }
    }
  }
  let end: [number, number] = [-1, -1], cost = link(-1, -1, m, n)
  for (let i = 0; i < m; i++) for (let p = 0; p < n; p++) { const c = best[i][p] + link(i, p, m, n); if (c < cost) { cost = c; end = [i, p] } }
  const mid: Anchor[] = []
  while (end[0] >= 0) { const [i, p] = end; mid.unshift({ pos: K[i].pos, end: pauses[p].a, start: pauses[p].b }); end = prev[i][p] }
  return [whole[0], ...mid, whole[1]]
}

/** 唸到第 pos 個字的時間（毫秒） */
export function timeAt(text: string, anchors: Anchor[], pos: number): number {
  const w = charWeights(squeeze(text)), sum = (a: number, b: number) => w.slice(a, b).reduce((x, y) => x + y, 0)
  const i = Math.max(0, anchors.findLastIndex(a => a.pos <= pos)), a = anchors[i], b = anchors[i + 1]
  if (!b) return a.start
  return a.start + (b.end - a.start) * (sum(a.pos, pos) / (sum(a.pos, b.pos) || 1))
}
