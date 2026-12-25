// 語音變速不變調（WSOLA，純函式）：1.25x、1.5x 時只縮短時間，沂彥的聲音高低不變。

/** rate > 1 變快。取 30ms 視窗、重疊一半，每段在附近找波形最接得上的位置 */
export function timeStretch(input: Float32Array, sampleRate: number, rate: number): Float32Array {
  if (!(rate > 0) || Math.abs(rate - 1) < 0.01) return input
  const win = Math.max(64, Math.round(sampleRate * 0.03) & ~1), hop = win / 2
  if (input.length < win * 3) return input
  const seek = Math.round(sampleRate * 0.008), step = Math.max(1, Math.round(sampleRate / 6000))
  const outLen = Math.round(input.length / rate)
  const out = new Float32Array(outLen + win)
  const fade = Float32Array.from({ length: win }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win))
  let prev = 0
  for (let o = 0; o < outLen; o += hop) {
    let at = Math.round(o * rate)
    if (o > 0) {
      const want = prev + hop   // 上一段自然往下接的位置
      let best = -Infinity, bestAt = at
      for (let c = Math.max(0, at - seek); c <= at + seek; c += step) {
        if (c + win > input.length || want + hop > input.length) break
        let dot = 0, e = 1e-9
        for (let i = 0; i < hop; i += step) { dot += input[want + i] * input[c + i]; e += input[c + i] * input[c + i] }
        const score = dot / Math.sqrt(e)
        if (score > best) { best = score; bestAt = c }
      }
      at = bestAt
    }
    for (let i = 0; i < win; i++) {
      const v = input[at + i] ?? 0
      out[o + i] += v * (o === 0 && i < hop ? 1 : fade[i])
    }
    prev = at
  }
  return out.subarray(0, outLen)
}
