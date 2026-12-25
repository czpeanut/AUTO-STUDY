'use client'

// 沂彥（2.5D 角色）：WebGL 畫布＋引擎（components/teacher/yiyan-engine.js，移植自 suit_dialogue）
import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import type { Emotion } from '@/lib/board'
import { timeStretch } from '@/lib/time-stretch'

export type TeacherHandle = {
  ready: boolean
  setEmotion: (e: Emotion) => void
  /** 唸一句：audio＝TTS 音訊（base64）；沒有就依字數模擬嘴型。onStart(秒) 在開始播放時呼叫；speed 變速不變調 */
  say: (text: string, audio: { audio: string; mime: string; rate: number } | null, onStart?: (sec: number) => void, speed?: number) => Promise<void>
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

const Teacher = forwardRef<TeacherHandle, { className?: string }>(function Teacher({ className }, ref) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const eng = useRef<Engine | null>(null)
  const audioCtx = useRef<AudioContext | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')

  useEffect(() => {
    let alive = true
    import('./yiyan-engine.js').then(m => m.createYiyan(canvas.current!, '/teacher')).then((e: Engine) => {
      if (!alive) { e.destroy(); return }
      eng.current = e; setState('ready')
      ;(canvas.current as unknown as { __yiyan?: Engine }).__yiyan = e   // 測試用：讀嘴型
    }).catch(err => { console.error(err); if (alive) setState('error') })
    return () => { alive = false; eng.current?.destroy(); eng.current = null; audioCtx.current = null }
  }, [])

  useImperativeHandle(ref, () => ({
    ready: state === 'ready',
    setEmotion: e => eng.current?.setEmotion(e),
    async say(text, audio, onStart, speed = 1) {
      const e = eng.current
      if (!e) { onStart?.(Math.max(1.5, text.length * 0.2)); await new Promise(r => setTimeout(r, Math.max(1500, text.length * 200))); return }
      let buf: AudioBuffer | null = null
      if (audio) buf = await e.decode(audio.audio, audio.mime, audio.rate).catch(() => null)
      if (buf && speed !== 1) {
        const pcm = timeStretch(buf.getChannelData(0), buf.sampleRate, speed)
        const fast = new AudioBuffer({ length: pcm.length, numberOfChannels: 1, sampleRate: buf.sampleRate })
        fast.getChannelData(0).set(pcm)
        buf = fast
      }
      await e.say(text, buf, onStart)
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
