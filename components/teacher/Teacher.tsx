'use client'

// 沂彥：WebGL 畫布＋引擎。自製動態立繪 puppet-engine.ts（docs/PUPPET.md）；live={false} 用舊的 yiyan-engine.js（移植自 suit_dialogue，比較用）
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Emotion } from '@/lib/board'
import { alignSpeech, type Anchor } from '@/lib/speech-align'
import { timeStretch } from '@/lib/time-stretch'

export type TeacherHandle = {
  ready: boolean
  setEmotion: (e: Emotion) => void
  /** 唸一句：audio＝TTS 音訊（base64）；沒有就依字數模擬嘴型。onStart(秒, 對齊錨點) 在開始播放時呼叫；speed 變速不變調 */
  say: (text: string, audio: { audio: string; mime: string; rate: number } | null, onStart?: (sec: number, anchors?: Anchor[]) => void, speed?: number) => Promise<void>
  /** 這句語音實際播到第幾毫秒（暫停會停住）；沒有音訊回 null */
  clock: () => number | null
  unlock: () => void
  pauseAudio: () => void
  resumeAudio: () => void
  stop: () => void
}

type Engine = {
  setEmotion: (e: string) => void
  decode: (b64: string, mime: string, rate: number) => Promise<AudioBuffer>
  say: (text: string, buffer: AudioBuffer | null, onStart?: (d: number) => void) => Promise<void>
  unlock: () => AudioContext | null | undefined
  stop: () => void
  destroy: () => void
  mouth?: () => { vis: string; level: number; speaking: boolean; bands: { total: number } | null }
}

const Teacher = forwardRef<TeacherHandle, { className?: string; live?: boolean }>(function Teacher({ className, live = true }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const eng = useRef<Engine | null>(null)
  const audioCtx = useRef<AudioContext | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let alive = true
    const load: Promise<Engine> = live
      ? import('./puppet-engine').then(m => m.createPuppet(canvas.current!))
      : import('./yiyan-engine.js').then(m => m.createYiyan(canvas.current!, '/teacher'))
    load.then(e => {
      if (!alive) { e.destroy(); return }
      eng.current = e; setState('ready')
      ;(canvas.current as unknown as { __yiyan?: Engine }).__yiyan = e   // 測試用：讀嘴型
    }).catch(err => { console.error(err); if (alive) setState('error') })
    return () => { alive = false; eng.current?.destroy(); eng.current = null; audioCtx.current = null }
  }, [live])

  const startedAt = useRef<number | null>(null)   // 這句語音在音訊時鐘上的開始時間

  useImperativeHandle(ref, () => ({
    ready: state === 'ready',
    setEmotion: e => eng.current?.setEmotion(e),
    async say(text, audio, onStart, speed = 1) {
      const e = eng.current
      if (!e) { onStart?.(Math.max(1.5, text.length * 0.2)); await new Promise(r => setTimeout(r, Math.max(1500, text.length * 200))); return }
      startedAt.current = null
      let buf: AudioBuffer | null = null
      if (audio) buf = await e.decode(audio.audio, audio.mime, audio.rate).catch(() => null)
      if (buf && speed !== 1) {
        const pcm = timeStretch(buf.getChannelData(0), buf.sampleRate, speed)
        const fast = new AudioBuffer({ length: pcm.length, numberOfChannels: 1, sampleRate: buf.sampleRate })
        fast.getChannelData(0).set(pcm)
        buf = fast
      }
      let anchors: Anchor[] | undefined
      if (buf) try { anchors = alignSpeech(text, buf.getChannelData(0), buf.sampleRate) } catch { /* 對不起來就照字數估 */ }
      await e.say(text, buf, sec => { if (buf) startedAt.current = audioCtx.current?.currentTime ?? null; onStart?.(sec, anchors) })
    },
    clock: () => {
      const c = audioCtx.current
      return c && startedAt.current != null ? (c.currentTime - startedAt.current - (c.outputLatency || c.baseLatency || 0)) * 1000 : null
    },
    unlock: () => { audioCtx.current = eng.current?.unlock() ?? audioCtx.current },
    pauseAudio: () => { if (audioCtx.current && audioCtx.current.state === 'running') void audioCtx.current.suspend().catch(() => {}) },
    resumeAudio: () => { if (audioCtx.current && audioCtx.current.state === 'suspended') void audioCtx.current.resume().catch(() => {}) },
    stop: () => eng.current?.stop(),
  }), [state])

  return (
    <div className={`relative ${className ?? ''}`}>
      <canvas ref={canvas} className="h-full w-full" aria-label="沂彥老師" />
      {state !== 'ready' && (
        <div className="absolute inset-0 flex items-center justify-center font-hud text-xs font-bold tracking-wider text-sky-200">
          {state === 'loading' ? 'LOADING TEACHER…' : 'WEBGL 無法使用'}
        </div>
      )}
    </div>
  )
})
export default Teacher
