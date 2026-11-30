'use client'

// 沂彥講解：一段一段播（表情 → 語音＋嘴型 → 板書跟著寫），隨時可以「我不懂這段」或打字問，
// 系統換教法重講（lib/tutor-policy.ts），最後問「懂了嗎」記到教法偏好。
import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { Play, Pause, RotateCcw, HelpCircle, Send, ThumbsUp, ThumbsDown, ChevronDown } from 'lucide-react'
import Teacher, { type TeacherHandle } from '@/components/teacher/Teacher'
import Chalkboard, { type Placed } from '@/components/teacher/Chalkboard'
import MathText from '@/components/MathText'
import { HudButton, HudPanel } from '@/components/hud'
import { STRATEGY_LABEL, speakable, type Script } from '@/lib/board'
import { autoMath } from '@/lib/mathify'
import type { LessonView } from '@/lib/tutor-server'

type Audio = { audio: string; mime: string; rate: number } | null
const LETTERS = ['A', 'B', 'C', 'D', 'E']

async function api<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? '失敗')
  return j as T
}

export default function LessonPlayer({ workbookId, no, mode }: { workbookId: string; no: number; mode: 'section' | 'prereq' }) {
  const teacher = useRef<TeacherHandle>(null)
  const [lesson, setLesson] = useState<LessonView | null>(null)
  const [script, setScript] = useState<Script | null>(null)
  const [err, setErr] = useState('')
  const [beat, setBeat] = useState(-1)
  const [ops, setOps] = useState<Placed[]>([])
  const [playing, setPlaying] = useState(false)
  const [ended, setEnded] = useState(false)
  const [busy, setBusy] = useState('')
  const [ask, setAsk] = useState('')
  const [showQ, setShowQ] = useState(true)
  const [feedback, setFeedback] = useState<'' | 'yes' | 'no'>('')
  const run = useRef(0)
  const tts = useRef(new Map<string, Promise<Audio>>())

  useEffect(() => {
    api<LessonView>('/api/tutor/lesson', { workbookId, no, mode })
      .then(l => { setLesson(l); setScript(l.script) })
      .catch(e => setErr(e.message))
  }, [workbookId, no, mode])

  const voice = (text: string): Promise<Audio> => {
    const t = speakable(text).slice(0, 200)
    if (!tts.current.has(t)) tts.current.set(t, api<NonNullable<Audio>>('/api/tutor/tts', { text: t }).catch(() => null))
    return tts.current.get(t)!
  }

  const play = useCallback(async (s: Script, from = 0) => {
    const id = ++run.current
    teacher.current?.unlock()
    setPlaying(true); setEnded(false); setFeedback('')
    if (from === 0) setOps([])
    for (let i = from; i < s.beats.length; i++) {
      if (run.current !== id) return
      const b = s.beats[i]
      setBeat(i)
      teacher.current?.setEmotion(b.emo)
      const audio = await voice(b.say)
      if (s.beats[i + 1]) void voice(s.beats[i + 1].say)          // 先準備下一段
      if (run.current !== id) return
      const timers: ReturnType<typeof setTimeout>[] = []
      await teacher.current?.say(speakable(b.say), audio, sec => {
        // 板書跟著旁白：這段的動作平均分配在說話時間的前 80%
        const n = b.board.length
        const slot = (sec * 1000 * 0.8) / Math.max(1, n)
        b.board.forEach((op, k) => timers.push(setTimeout(() => {
          if (run.current === id) setOps(prev => [...prev, { ...op, key: `${id}-${i}-${k}`, ms: Math.min(1400, Math.max(400, slot * 0.9)) }])
        }, k * slot)))
      })
      timers.forEach(clearTimeout)
      if (run.current !== id) return
      // 萬一語音比預期短，把這段剩下的板書補上
      setOps(prev => {
        const have = new Set(prev.map(p => p.key))
        return [...prev, ...b.board.map((op, k) => ({ ...op, key: `${id}-${i}-${k}`, ms: 300 })).filter(p => !have.has(p.key))]
      })
      await new Promise(r => setTimeout(r, 250))
    }
    if (run.current === id) { setPlaying(false); setEnded(true); teacher.current?.setEmotion('smile') }
  }, [])

  const stop = () => { run.current++; teacher.current?.stop(); setPlaying(false) }

  const reteach = async (input: { text?: string; beat?: number }) => {
    if (!lesson) return
    stop()
    setBusy(input.text ? '沂彥想一下怎麼回答…' : '換個方式講…')
    teacher.current?.setEmotion('think')
    try {
      const r = await api<{ script: Script }>('/api/tutor/ask', { sessionId: lesson.sessionId, ...input })
      setScript(r.script); setAsk('')
      setBusy('')
      void play(r.script, 0)
    } catch (e) { setBusy(''); setErr(e instanceof Error ? e.message : '失敗'); teacher.current?.setEmotion('sad') }
  }

  const sendFeedback = async (understood: boolean) => {
    if (!lesson) return
    setFeedback(understood ? 'yes' : 'no')
    await api('/api/tutor/feedback', { sessionId: lesson.sessionId, understood }).catch(() => null)
    if (understood) teacher.current?.setEmotion('happy')
    else void reteach({})
  }

  const cur = script && beat >= 0 ? script.beats[beat] : null

  return (
    <HudPanel
      index="06" title="LESSON" sub="沂彥講解"
      action={script && <span className="border border-violet-500/40 bg-violet-50 px-2.5 py-1 font-hud text-xs font-bold text-violet-700">{STRATEGY_LABEL[script.strategy]}</span>}
      footer={<><span>{lesson ? `${lesson.title}${lesson.skillLabel ? ` · ${lesson.skillLabel}` : ''}` : 'LOADING'}</span><span className="font-mono-num">{script ? `BEAT ${Math.max(0, beat + 1)}/${script.beats.length}` : ''}</span></>}
    >
      {err && <p className="mb-3 text-sm text-rose-700">{err}</p>}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(280px,360px)_1fr]">
        {/* 左：沂彥＋字幕 */}
        <div className="min-w-0 space-y-2">
          <div className="relative h-[380px] overflow-hidden border-2 border-sky-600/40 bg-[radial-gradient(115%_88%_at_50%_30%,#273245,#151c29_60%,#090c14)] lg:h-[460px]">
            {/* 依角色比例（560:670）置中；外框寬度由高度決定，水平置中後多出的部分被裁掉 */}
            <div className="absolute left-1/2 top-[2%] aspect-[560/670] h-[112%] -translate-x-1/2">
              <Teacher ref={teacher} className="h-full w-full" />
            </div>
            <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#090c14] to-transparent" />
            <span className="absolute left-2 top-2 bg-sky-600 px-2 py-0.5 font-hud text-[10px] font-bold tracking-widest text-white">YI YAN</span>
          </div>
          <div className="chamfer-card min-h-[84px] border border-l-4 border-slate-300 border-l-sky-600 bg-white px-3 py-2 text-sm leading-relaxed text-slate-900">
            <div className="mb-0.5 font-hud text-[11px] font-bold text-sky-700">沂彥</div>
            {busy || (cur ? <MathText>{cur.say}</MathText> : lesson ? '準備好了就按開始。' : '沂彥正在備課…')}
          </div>
        </div>

        {/* 右：題目＋黑板 */}
        <div className="flex min-w-0 flex-col gap-3">
          {lesson && (
            <div className="chamfer-card border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
              <button type="button" onClick={() => setShowQ(v => !v)} className="flex w-full items-center justify-between font-hud text-xs font-bold text-sky-700">
                <span>QUESTION // 題目 <span className="font-sans font-normal text-slate-400">{lesson.question.cite}</span></span>
                <ChevronDown className={`h-4 w-4 transition ${showQ ? 'rotate-180' : ''}`} />
              </button>
              {showQ && (
                <div className="mt-1 space-y-1 text-slate-900">
                  <MathText>{lesson.question.stem}</MathText>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {lesson.question.images.map(src => <img key={src} src={src} alt="附圖" className="max-h-40 border border-slate-200 bg-white" />)}
                  <div className="grid gap-x-4 sm:grid-cols-2">{lesson.question.options.map((o, i) => <span key={i}>({LETTERS[i]}) <MathText>{autoMath(o)}</MathText></span>)}</div>
                </div>
              )}
            </div>
          )}
          <div className="flex-1"><Chalkboard ops={ops} title={script?.title} /></div>
        </div>
      </div>

      {/* 控制列 */}
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {!playing
          ? <HudButton tone="sky" disabled={!script || Boolean(busy)} onClick={() => script && play(script, ended || beat < 0 ? 0 : beat)} className="flex items-center gap-1.5"><Play className="h-3.5 w-3.5" />{beat < 0 ? '開始上課' : ended ? '再聽一次' : '繼續'}</HudButton>
          : <HudButton tone="slate" onClick={stop} className="flex items-center gap-1.5"><Pause className="h-3.5 w-3.5" />暫停</HudButton>}
        <HudButton tone="orange" disabled={!lesson || beat < 0 || Boolean(busy)} onClick={() => reteach({ beat: Math.max(0, beat) })} className="flex items-center gap-1.5"><HelpCircle className="h-3.5 w-3.5" />這段我不懂</HudButton>
        {script && beat >= 0 && <button type="button" onClick={() => { stop(); void play(script, 0) }} className="flex items-center gap-1 px-2 text-xs font-bold text-slate-500 hover:text-sky-700"><RotateCcw className="h-3.5 w-3.5" />從頭</button>}
        <form onSubmit={e => { e.preventDefault(); if (ask.trim()) void reteach({ text: ask.trim(), beat: Math.max(0, beat) }) }} className="ml-auto flex min-w-[240px] flex-1 items-center gap-2 border border-slate-300 bg-white px-3 py-1.5 focus-within:border-violet-500">
          <input value={ask} onChange={e => setAsk(e.target.value)} placeholder="哪裡不懂？直接問沂彥" maxLength={300} className="w-full bg-transparent text-sm outline-none" aria-label="發問" />
          <button type="submit" disabled={!ask.trim() || Boolean(busy) || !lesson} className="text-violet-700 disabled:opacity-30" aria-label="送出問題"><Send className="h-4 w-4" /></button>
        </form>
      </div>

      {ended && !busy && (
        <div className="animate-hud mt-3 flex flex-wrap items-center gap-2 border-t border-dashed border-slate-300 pt-3">
          {feedback === 'yes'
            ? <><span className="text-sm font-bold text-emerald-700">太好了！</span><Link href={`/workbook/${workbookId}`}><HudButton tone="emerald">回到教材</HudButton></Link></>
            : <>
              <span className="text-sm font-bold text-slate-700">這樣懂了嗎？</span>
              <HudButton tone="emerald" onClick={() => sendFeedback(true)} className="flex items-center gap-1.5"><ThumbsUp className="h-3.5 w-3.5" />懂了</HudButton>
              <HudButton tone="rose" onClick={() => sendFeedback(false)} className="flex items-center gap-1.5"><ThumbsDown className="h-3.5 w-3.5" />還是不懂</HudButton>
            </>}
        </div>
      )}
    </HudPanel>
  )
}
