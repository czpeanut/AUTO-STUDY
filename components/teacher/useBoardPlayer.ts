'use client'

// 共用時間軸板書播放器 Hook：以 requestAnimationFrame 驅動、支援音畫時間錨點對齊、
// 半途暫停／原處續畫、倍速播放、點擊步驟跳段重算板書（含 clear 局部清場），並相容 Gemini TTS / 瀏覽器語音 / 靜音嘴型模擬。
import { useCallback, useEffect, useRef, useState } from 'react'
import { scheduleBeatOps, speakable, type BoardOp, type ScheduledOp, type Script } from '@/lib/board'
import type { Placed } from '@/components/teacher/Chalkboard'
import type { TeacherHandle } from '@/components/teacher/Teacher'

export type AudioData = { audio: string; mime: string; rate: number } | null
export type VoiceMode = 'tts' | 'browser' | 'silent'
export type PlaybackRate = 0.75 | 1 | 1.25 | 1.5

type BeatCtrl = {
  runId: number
  script: Script
  beatIdx: number
  elapsedMs: number
  durationMs: number
  scheduled: ScheduledOp[]
  fired: Set<number>
  speechText: string
  hasAudioBuffer: boolean
  lastTs: number
  rafId: number
  paused: boolean
  /** 語音真的開始播了（onStart 來過） */
  started: boolean
  audioDone: boolean
  /** 目前這次瀏覽器語音 */
  speech?: object
  waitingNextTimer: ReturnType<typeof setTimeout> | null
}

function applyBoardOp(prev: Placed[], op: BoardOp, key: string, ms: number, beatIdx: number): Placed[] {
  if (op.op === 'clear') {
    const keep = new Set(op.keep ?? [])
    return prev.filter(o => {
      if ('id' in o && o.id && keep.has(o.id)) return true
      if ((o.op === 'mark' || o.op === 'point') && keep.has(o.target)) return true
      return false
    })
  }
  return [...prev, { ...op, key, ms, beat: beatIdx }]
}

function reconstructOpsBefore(script: Script, targetBeat: number, runId: number): Placed[] {
  let acc: Placed[] = []
  const limit = Math.min(targetBeat, script.beats.length)
  for (let b = 0; b < limit; b++) {
    script.beats[b].board.forEach((op, k) => {
      acc = applyBoardOp(acc, op, `${runId}-${b}-${k}`, 60, b)
    })
  }
  return acc
}

type SpeechEvents = { start: () => void; at: (char: number) => void; end: () => void }

function speakBrowser(text: string, rate: number, on: SpeechEvents) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text) return on.end()
  try {
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text)
    u.lang = 'zh-TW'
    u.rate = rate
    u.onstart = on.start
    u.onboundary = e => on.at(e.charIndex)
    u.onend = on.end
    u.onerror = on.end
    window.speechSynthesis.speak(u)
  } catch { on.end() }
}

function cancelBrowserSpeech() {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return
  try { window.speechSynthesis.cancel() } catch { /* ignore */ }
}

export function useBoardPlayer({
  script,
  teacherRef,
  voiceMode = 'tts',
  fetchTts,
}: {
  script: Script | null
  teacherRef: React.RefObject<TeacherHandle | null>
  voiceMode?: VoiceMode
  fetchTts?: (text: string) => Promise<AudioData>
}) {
  const [beat, setBeat] = useState(-1)
  const [ops, setOps] = useState<Placed[]>([])
  const [playing, setPlaying] = useState(false)
  const [paused, setPaused] = useState(false)
  const [ended, setEnded] = useState(false)
  /** 停下來等學生回答的隨堂小考所在段落 */
  const [quizBeat, setQuizBeat] = useState<number | null>(null)
  const [progress, setProgress] = useState(0)
  const [activeTargetId, setActiveTargetId] = useState<string | null>(null)
  const [rate, setRateState] = useState<PlaybackRate>(1)

  const runRef = useRef(0)
  const ctrlRef = useRef<BeatCtrl | null>(null)
  // 載入語音時按暫停：先記著，載好了停在這裡等「繼續」
  const holdRef = useRef<{ release?: () => void } | null>(null)
  const exitTimersRef = useRef<ReturnType<typeof setTimeout>[]>([])
  const rateRef = useRef<PlaybackRate>(1)
  const voiceModeRef = useRef<VoiceMode>(voiceMode)
  const fetchTtsRef = useRef(fetchTts)
  const ttsCacheRef = useRef(new Map<string, Promise<AudioData>>())

  rateRef.current = rate
  voiceModeRef.current = voiceMode
  fetchTtsRef.current = fetchTts

  const clearExitTimers = useCallback(() => {
    exitTimersRef.current.forEach(t => clearTimeout(t))
    exitTimersRef.current = []
  }, [])

  const setRate = useCallback((r: PlaybackRate) => {
    setRateState(r)
    rateRef.current = r
  }, [])

  const clearCtrlTimers = (ctrl: BeatCtrl | null) => {
    if (!ctrl) return
    if (ctrl.rafId) cancelAnimationFrame(ctrl.rafId)
    if (ctrl.waitingNextTimer) clearTimeout(ctrl.waitingNextTimer)
    ctrl.rafId = 0
    ctrl.waitingNextTimer = null
  }

  const stop = useCallback(() => {
    runRef.current++
    clearCtrlTimers(ctrlRef.current)
    clearExitTimers()
    ctrlRef.current = null
    holdRef.current = null
    setQuizBeat(null)
    cancelBrowserSpeech()
    teacherRef.current?.stop()
    setPlaying(false)
    setPaused(false)
  }, [clearExitTimers, teacherRef])

  const reset = useCallback(() => {
    stop()
    setBeat(-1)
    setOps([])
    setEnded(false)
    setProgress(0)
    setActiveTargetId(null)
    teacherRef.current?.setEmotion('smile')
  }, [stop, teacherRef])

  useEffect(() => () => {
    runRef.current++
    clearCtrlTimers(ctrlRef.current)
    clearExitTimers()
    ctrlRef.current = null
    cancelBrowserSpeech()
  }, [clearExitTimers])

  const loadAudio = useCallback((text: string): Promise<AudioData> => {
    const fn = fetchTtsRef.current
    if (!fn || !text || voiceModeRef.current !== 'tts') return Promise.resolve(null)
    const t = text.slice(0, 200)
    if (!ttsCacheRef.current.has(t)) {
      ttsCacheRef.current.set(t, fn(t).catch(() => null))
    }
    return ttsCacheRef.current.get(t)!
  }, [])

  const triggerBoardOp = useCallback((runId: number, op: BoardOp, key: string, drawMs: number, beatIdx: number) => {
    if (op.op === 'clear') {
      const keep = new Set(op.keep ?? [])
      const shouldKeep = (o: Placed) => {
        if ('id' in o && o.id && keep.has(o.id)) return true
        if ((o.op === 'mark' || o.op === 'point') && keep.has(o.target)) return true
        return false
      }
      setOps(prev => {
        const hasDoomed = prev.some(o => !shouldKeep(o) && !o.exiting)
        if (!hasDoomed) return prev
        return prev.map(o => (shouldKeep(o) ? o : { ...o, exiting: true }))
      })
      const t = setTimeout(() => {
        if (runRef.current !== runId) return
        setOps(prev => prev.filter(o => !o.exiting || shouldKeep(o)))
      }, 360)
      exitTimersRef.current.push(t)
      return
    }
    setOps(prev => [...prev, { ...op, key, ms: drawMs, beat: beatIdx }])
  }, [])

  const runLoop = useCallback((ctrl: BeatCtrl, onBeatComplete: () => void) => {
    const flushRemaining = () => {
      const effRate = ctrl.hasAudioBuffer ? 1 : rateRef.current
      ctrl.scheduled.forEach((item, k) => {
        if (ctrl.fired.has(k)) return
        ctrl.fired.add(k)
        const key = `${ctrl.runId}-${ctrl.beatIdx}-${k}`
        const drawMs = Math.max(120, Math.round(item.drawMs / effRate))
        triggerBoardOp(ctrl.runId, item.op, key, drawMs, ctrl.beatIdx)
      })
    }

    const tick = (now: number) => {
      if (runRef.current !== ctrl.runId || ctrl.paused) return
      const dt = Math.min(80, Math.max(0, now - ctrl.lastTs))
      ctrl.lastTs = now
      const effRate = ctrl.hasAudioBuffer ? 1 : rateRef.current
      // 有語音就看語音實際播到哪：畫面卡住、切走分頁再回來都不會落後
      const clock = ctrl.hasAudioBuffer ? teacherRef.current?.clock() ?? null : null
      if (clock != null) ctrl.elapsedMs = Math.max(ctrl.elapsedMs, clock)
      else if (ctrl.started) ctrl.elapsedMs = ctrl.audioDone ? ctrl.elapsedMs + dt * effRate : Math.min(ctrl.durationMs, ctrl.elapsedMs + dt * effRate)
      setProgress(Math.min(1, ctrl.elapsedMs / Math.max(1, ctrl.durationMs)))

      ctrl.scheduled.forEach((item, k) => {
        if (ctrl.fired.has(k) || ctrl.elapsedMs < item.atMs) return
        ctrl.fired.add(k)
        const key = `${ctrl.runId}-${ctrl.beatIdx}-${k}`
        const drawMs = Math.max(120, Math.round(item.drawMs / effRate))
        triggerBoardOp(ctrl.runId, item.op, key, drawMs, ctrl.beatIdx)
        if (item.op.op === 'point' || item.op.op === 'mark') {
          setActiveTargetId(item.op.target)
        } else if ('id' in item.op && item.op.id) {
          setActiveTargetId(item.op.id)
        } else if (item.op.op === 'clear') {
          setActiveTargetId(null)
        } else {
          setActiveTargetId(key)
        }
      })

      if (ctrl.elapsedMs >= ctrl.durationMs) {
        flushRemaining()
        setProgress(1)
        if (ctrl.audioDone) {
          ctrl.rafId = 0
          onBeatComplete()
          return
        }
      }
      ctrl.rafId = requestAnimationFrame(tick)
    }

    ctrl.lastTs = performance.now()
    ctrl.rafId = requestAnimationFrame(tick)
  }, [teacherRef, triggerBoardOp])

  /** 瀏覽器語音：開始、唸到第幾個字、唸完都跟著它走；它沒反應就照字數自己跑 */
  const followBrowser = useCallback((ctrl: BeatCtrl, from: number) => {
    const live = () => ctrlRef.current === ctrl && !ctrl.paused && ctrl.speech === token
    const token = ctrl.speech = {}
    ctrl.audioDone = false
    ctrl.started = false
    const giveUp = setTimeout(() => { if (live() && !ctrl.started) { ctrl.started = true; ctrl.audioDone = true } }, 1500)
    // 有的瀏覽器不會送 end：等太久就往下講
    const tooLong = setTimeout(() => { if (live()) ctrl.audioDone = true }, 4000 + (ctrl.durationMs - ctrl.elapsedMs) * 2.5 / rateRef.current)
    speakBrowser(ctrl.speechText.slice(from), rateRef.current, {
      start: () => { if (live()) ctrl.started = true },
      at: c => { if (live() && c > 0) ctrl.elapsedMs = Math.min(ctrl.durationMs, ((from + c) / Math.max(1, ctrl.speechText.length)) * ctrl.durationMs) },
      end: () => {
        clearTimeout(giveUp); clearTimeout(tooLong)
        if (live()) { ctrl.audioDone = true; if (ctrl.started) ctrl.elapsedMs = ctrl.durationMs; ctrl.started = true }
      },
    })
  }, [])

  /** 這段有隨堂小考就停下來等作答，回 true */
  const askQuiz = useCallback((ctrl: BeatCtrl): boolean => {
    if (!ctrl.script.beats[ctrl.beatIdx].quiz) return false
    ctrlRef.current = null
    setPlaying(false)
    setQuizBeat(ctrl.beatIdx)
    teacherRef.current?.setEmotion('think')
    return true
  }, [teacherRef])

  const startBeat = useCallback(async (runId: number, s: Script, idx: number) => {
    if (runRef.current !== runId) return
    if (idx >= s.beats.length) {
      ctrlRef.current = null
      setPlaying(false)
      setPaused(false)
      setEnded(true)
      setProgress(1)
      setActiveTargetId(null)
      teacherRef.current?.setEmotion('smile')
      return
    }

    const b = s.beats[idx]
    ctrlRef.current = null
    setBeat(idx)
    setProgress(0)
    teacherRef.current?.setEmotion(b.emo)

    const speechText = speakable(b.say)
    const audio = await loadAudio(speechText)
    if (runRef.current !== runId) return
    const hold = holdRef.current
    if (hold) {
      await new Promise<void>(res => { hold.release = res })
      if (runRef.current !== runId) return
    }
    if (s.beats[idx + 1]) void loadAudio(speakable(s.beats[idx + 1].say))

    const estMs = Math.max(2100, Array.from(speechText).length * 220)
    const ctrl: BeatCtrl = {
      runId,
      script: s,
      beatIdx: idx,
      elapsedMs: 0,
      durationMs: estMs,
      scheduled: scheduleBeatOps(b, estMs),
      fired: new Set(),
      speechText,
      hasAudioBuffer: Boolean(audio),
      lastTs: performance.now(),
      rafId: 0,
      paused: false,
      started: !audio,
      audioDone: !audio,
      waitingNextTimer: null,
    }
    ctrlRef.current = ctrl

    const advance = () => {
      if (runRef.current !== runId || ctrl.paused) return
      if (askQuiz(ctrl)) return
      const effRate = ctrl.hasAudioBuffer ? 1 : rateRef.current
      const hasClearNext = Boolean(s.beats[idx + 1]?.board.some(o => o.op === 'clear'))
      // 換幕前留更充裕的停頓讓學生消化畫面，一般段落之間也增加停頓節奏
      const pauseMs = Math.round((hasClearNext ? 1150 : 750) / effRate)
      ctrl.waitingNextTimer = setTimeout(() => {
        ctrl.waitingNextTimer = null
        if (runRef.current === runId && !ctrl.paused) void startBeat(runId, s, idx + 1)
      }, pauseMs)
    }

    if (audio && teacherRef.current) {
      const sayPromise = teacherRef.current.say(speechText, audio, (sec, anchors) => {
        if (runRef.current !== runId) return
        ctrl.durationMs = Math.max(800, sec * 1000)
        ctrl.scheduled = scheduleBeatOps(b, ctrl.durationMs, anchors)
        ctrl.started = true
        if (ctrl.paused) {
          teacherRef.current?.pauseAudio()
          return
        }
        runLoop(ctrl, advance)
      }, rateRef.current)
      void sayPromise.then(() => {
        ctrl.audioDone = true
        if (runRef.current === runId && !ctrl.paused && !ctrl.rafId && !ctrl.waitingNextTimer) {
          ctrl.scheduled.forEach((item, k) => {
            if (ctrl.fired.has(k)) return
            ctrl.fired.add(k)
            triggerBoardOp(runId, item.op, `${runId}-${idx}-${k}`, 220, idx)
          })
          advance()
        }
      })
      return
    }

    // 瀏覽器語音或靜音嘴型模擬
    if (voiceModeRef.current === 'browser') followBrowser(ctrl, 0)
    void teacherRef.current?.say(speechText, null)
    runLoop(ctrl, advance)
  }, [askQuiz, followBrowser, loadAudio, runLoop, teacherRef, triggerBoardOp])

  const play = useCallback(async (fromBeat = 0, customScript?: Script) => {
    const targetScript = customScript ?? script
    if (!targetScript || !targetScript.beats.length) return
    const id = ++runRef.current
    clearCtrlTimers(ctrlRef.current)
    clearExitTimers()
    ctrlRef.current = null
    holdRef.current = null
    setQuizBeat(null)
    cancelBrowserSpeech()
    teacherRef.current?.stop()
    teacherRef.current?.unlock()

    setPlaying(true)
    setPaused(false)
    setEnded(false)
    setActiveTargetId(null)

    const startIdx = Math.max(0, Math.min(fromBeat, targetScript.beats.length - 1))
    setOps(startIdx === 0 ? [] : reconstructOpsBefore(targetScript, startIdx, id))
    await startBeat(id, targetScript, startIdx)
  }, [clearExitTimers, script, startBeat, teacherRef])

  const pause = useCallback(() => {
    const ctrl = ctrlRef.current
    if (!ctrl) {
      holdRef.current ??= {}
      setPlaying(false)
      setPaused(true)
      return
    }
    if (ctrl.paused) return
    ctrl.paused = true
    if (ctrl.waitingNextTimer) {
      clearTimeout(ctrl.waitingNextTimer)
      ctrl.waitingNextTimer = null
      ctrl.elapsedMs = ctrl.durationMs
    }
    if (ctrl.rafId) {
      cancelAnimationFrame(ctrl.rafId)
      ctrl.rafId = 0
    }
    if (ctrl.hasAudioBuffer) {
      teacherRef.current?.pauseAudio()
    } else {
      cancelBrowserSpeech()
      teacherRef.current?.stop()
    }
    setPlaying(false)
    setPaused(true)
  }, [teacherRef])

  const resume = useCallback(() => {
    if (holdRef.current) {
      const { release } = holdRef.current
      holdRef.current = null
      setPlaying(true)
      setPaused(false)
      release?.()
      return
    }
    const ctrl = ctrlRef.current
    if (!ctrl || !ctrl.paused || runRef.current !== ctrl.runId) {
      if (script) void play(beat >= 0 ? beat : 0)
      return
    }
    ctrl.paused = false
    setPlaying(true)
    setPaused(false)

    // 語音還沒開始播：放開就好，onStart 會自己接著跑
    if (!ctrl.started && ctrl.hasAudioBuffer) { teacherRef.current?.resumeAudio(); return }

    const advance = () => {
      if (runRef.current !== ctrl.runId || ctrl.paused) return
      if (askQuiz(ctrl)) return
      ctrl.waitingNextTimer = setTimeout(() => {
        ctrl.waitingNextTimer = null
        if (runRef.current === ctrl.runId && !ctrl.paused) void startBeat(ctrl.runId, ctrl.script, ctrl.beatIdx + 1)
      }, 220)
    }

    if (ctrl.elapsedMs >= ctrl.durationMs && ctrl.audioDone) {
      if (askQuiz(ctrl)) return
      void startBeat(ctrl.runId, ctrl.script, ctrl.beatIdx + 1)
      return
    }

    if (ctrl.hasAudioBuffer) {
      teacherRef.current?.resumeAudio()
    } else {
      const chars = Array.from(ctrl.speechText)
      const frac = Math.min(0.95, Math.max(0, ctrl.elapsedMs / Math.max(1, ctrl.durationMs)))
      const rem = chars.slice(Math.floor(frac * chars.length)).join('')
      if (rem) {
        if (voiceModeRef.current === 'browser') followBrowser(ctrl, ctrl.speechText.length - rem.length)
        void teacherRef.current?.say(rem, null)
      }
    }
    runLoop(ctrl, advance)
  }, [askQuiz, beat, followBrowser, play, runLoop, script, startBeat, teacherRef])

  /** 小考答完，接著講下一段 */
  const continueQuiz = useCallback(() => {
    if (quizBeat == null || !script) return
    setQuizBeat(null)
    setPlaying(true)
    void startBeat(runRef.current, script, quizBeat + 1)
  }, [quizBeat, script, startBeat])

  const jumpToBeat = useCallback((idx: number) => {
    void play(idx)
  }, [play])

  return {
    beat,
    ops,
    playing,
    paused,
    ended,
    quizBeat,
    continueQuiz,
    progress,
    activeTargetId,
    rate,
    setRate,
    play,
    pause,
    resume,
    stop,
    jumpToBeat,
    reset,
  }
}
