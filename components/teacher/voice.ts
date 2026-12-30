// 老師的聲音：播放 TTS、即時分析頻段（給嘴型用）。分析方法同 yiyan-engine（自動增益：用相對高低決定開合）。
const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)

export class Voice {
  ctx: AudioContext | null = null
  private an: AnalyserNode | null = null
  private src: AudioBufferSourceNode | null = null
  private bins = new Uint8Array(256)
  private peak = 0
  private floor: number | null = null

  ensure(): AudioContext | null {
    if (!this.ctx) { if (!window.AudioContext) return null; this.ctx = new AudioContext() }
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
    return this.ctx
  }

  async decode(b64: string, mime: string, rate: number): Promise<AudioBuffer> {
    const ctx = this.ensure()
    if (!ctx) throw new Error('沒有音訊')
    const bin = atob(b64), bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
    if (/wav|mpeg|mp3|ogg/i.test(mime || '')) return ctx.decodeAudioData(bytes.buffer)
    const n = bytes.length >> 1, buf = ctx.createBuffer(1, n, rate || 24000), ch = buf.getChannelData(0), v = new DataView(bytes.buffer)
    for (let i = 0; i < n; i++) ch[i] = v.getInt16(i * 2, true) / 32768
    return buf
  }

  play(buffer: AudioBuffer, onStart?: (sec: number) => void): Promise<void> {
    return new Promise(res => {
      const ctx = this.ensure()
      if (!ctx) { res(); return }
      const an = ctx.createAnalyser(), src = ctx.createBufferSource()
      an.fftSize = 512; an.smoothingTimeConstant = 0.45
      src.buffer = buffer; src.connect(an); an.connect(ctx.destination)
      this.an = an; this.src = src; this.peak = 0; this.floor = null
      src.onended = () => { if (this.src === src) { this.src = null; this.an = null } res() }
      src.start(); onStart?.(buffer.duration)
    })
  }

  /** level 0–1 音節強弱；wide −1（ㄨ、ㄛ，低頻多）…1（ㄧ、ㄝ，高頻多） */
  read(): { level: number; wide: number } | null {
    if (!this.an) return null
    this.an.getByteFrequencyData(this.bins)
    const hzPer = (this.ctx?.sampleRate ?? 24000) / 512, avg = (a: number, b: number) => {
      let s = 0, n = 0
      for (let i = Math.max(1, Math.ceil(a / hzPer)); i * hzPer < b && i < this.bins.length; i++) { s += this.bins[i] / 255; n++ }
      return n ? s / n : 0
    }
    const low = avg(180, 700), mid = avg(700, 2200), high = avg(2200, 5200), raw = low * 0.35 + mid * 0.5 + high * 0.15
    this.peak = Math.max(raw, (this.peak || 0.05) * 0.993)
    this.floor = Math.min(raw, (this.floor ?? raw) + 0.006)
    const level = raw < 0.015 ? 0 : clamp((raw - this.floor) / Math.max(0.06, this.peak - this.floor), 0, 1) ** 1.7
    return { level, wide: clamp(((high * 1.5 + mid * 0.5) / (low + 0.05) - 0.75) * 1.6, -1, 1) }
  }

  stop() {
    try { this.src?.stop() } catch { /* 已經停了 */ }
    this.src = null; this.an = null
    if (typeof speechSynthesis !== 'undefined') speechSynthesis.cancel()
  }
  close() { this.stop(); void this.ctx?.close().catch(() => {}) }
}
