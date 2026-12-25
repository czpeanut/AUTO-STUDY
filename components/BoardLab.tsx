'use client'

// 測試站（免登入）：上傳題目或直接問，沂彥當場畫板書講解；示範模組收在選單裡。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Camera, Download, ImagePlus, LayoutGrid, LoaderCircle, MessageCircleQuestion, Pause, Play, RotateCcw, Send, X } from 'lucide-react'
import Teacher, { type TeacherHandle } from '@/components/teacher/Teacher'
import Chalkboard from '@/components/teacher/Chalkboard'
import { useBoardPlayer, type AudioData, type PlaybackRate, type VoiceMode } from '@/components/teacher/useBoardPlayer'
import { exportBoardPng } from '@/components/teacher/exportBoardPng'
import MathText from '@/components/Tex'
import { LessonNotes, PartBar, QuizCard } from '@/components/LessonExtras'
import { HudButton, HudCard, HudPanel, Meter } from '@/components/hud'
import { cleanScript, stripCues, type LessonKind, type Script } from '@/lib/board'
import { getAllLabScripts } from '@/lib/board-presets'

const RATES: PlaybackRate[] = [0.75, 1, 1.25, 1.5]
const LAB_SUBJECTS = ['自動判斷', '數學', '理化', '國文', '英文', '生物', '地科', '歷史', '地理', '公民']
const KINDS: { id: LessonKind | 'auto'; label: string }[] = [{ id: 'auto', label: '自動' }, { id: 'concept', label: '觀念課' }, { id: 'solve', label: '解題' }]
const ASK_EXAMPLES = ['為什麼負負得正？', '心臟怎麼打血？', '圓錐怎麼展開？']
const FILTER_TABS = ['精選', '數學', '理化', '生物', '地科', '英文', '國文', '全部'] as const

type UploadedImage = {
  data: string
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp'
  previewUrl: string
  name: string
}

export default function BoardLab() {
  const presets = useMemo(() => getAllLabScripts(), [])
  const teacher = useRef<TeacherHandle>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const demoRef = useRef<HTMLDialogElement>(null)
  const stageRef = useRef<HTMLDivElement>(null)
  const userPickedVoice = useRef(false)

  const [filterTab, setFilterTab] = useState<(typeof FILTER_TABS)[number]>('精選')
  const [presetId, setPresetId] = useState(presets[0].id)
  const [script, setScript] = useState<Script>(presets[0].script)
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('browser')
  const [jsonText, setJsonText] = useState(() => JSON.stringify(presets[0].raw, null, 2))
  const [jsonErr, setJsonErr] = useState('')
  const [aiSubject, setAiSubject] = useState('自動判斷')
  const [aiKind, setAiKind] = useState<LessonKind | 'auto'>('auto')
  const [aiTopic, setAiTopic] = useState('')
  const [uploadedImg, setUploadedImg] = useState<UploadedImage | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [imgNote, setImgNote] = useState('')
  const [followText, setFollowText] = useState('')
  const [started, setStarted] = useState(false)   // 還沒選內容時只顯示兩個入口
  const [aiBusy, setAiBusy] = useState(false)
  const [aiErr, setAiErr] = useState('')
  const [errAt, setErrAt] = useState<'ask' | 'follow'>('ask')
  const [apiStatus, setApiStatus] = useState<{ checked: boolean; configured: boolean; model?: string }>({ checked: false, configured: false })
  const [exportMsg, setExportMsg] = useState('')

  useEffect(() => {
    fetch('/api/tutor/lab')
      .then(r => r.json())
      .then((j: { configured?: boolean; model?: string }) => {
        const configured = Boolean(j.configured)
        setApiStatus({ checked: true, configured, model: j.model })
        if (configured && !userPickedVoice.current) setVoiceMode('tts')
      })
      .catch(() => setApiStatus({ checked: true, configured: false }))
  }, [])

  const fetchTts = useCallback(async (text: string): Promise<AudioData> => {
    const r = await fetch('/api/tutor/lab/tts', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    })
    if (!r.ok) return null
    return (await r.json().catch(() => null)) as AudioData
  }, [])

  const player = useBoardPlayer({ script, teacherRef: teacher, voiceMode, fetchTts })

  const activePreset = presets.find(p => p.id === presetId) ?? null
  const curBeat = player.beat >= 0 ? script.beats[player.beat] ?? null : null
  const overallPct = player.beat < 0
    ? 0
    : Math.round(((player.beat + player.progress) / Math.max(1, script.beats.length)) * 100)

  const showStage = () => requestAnimationFrame(() => stageRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }))
  const lessonText = () => `${script.title}\n${script.beats.map(b => stripCues(b.say)).join('\n')}`.slice(0, 900)

  const selectPreset = (id: string) => {
    const found = presets.find(p => p.id === id)
    if (!found) return
    demoRef.current?.close()
    setStarted(true)
    setPresetId(found.id)
    setScript(found.script)
    setJsonText(JSON.stringify(found.raw, null, 2))
    setJsonErr('')
    setAiErr('')
    showStage()
    void player.play(0, found.script)
  }

  const applyJson = () => {
    setJsonErr('')
    try {
      const parsed = JSON.parse(jsonText)
      const cleaned = cleanScript(parsed, 'standard')
      if (!cleaned) {
        setJsonErr('腳本格式無效（至少需 2 段含旁白 say 的 beats）')
        return
      }
      demoRef.current?.close()
      setStarted(true)
      setPresetId('custom')
      showStage()
      setScript(cleaned)
      void player.play(0, cleaned)
    } catch (e) {
      setJsonErr(e instanceof Error ? `JSON 語法錯誤：${e.message}` : 'JSON 解析失敗')
    }
  }

  const loadQuestionImage = (file: File) => {
    setErrAt('ask')
    if (!file.type.startsWith('image/')) {
      setAiErr('僅支援上傳圖片檔案（PNG / JPG / WebP）')
      return
    }
    setAiErr('')
    const reader = new FileReader()
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : ''
      if (!dataUrl) return
      const img = new Image()
      img.onload = () => {
        const maxSide = 1600
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
        const w = Math.max(1, Math.round(img.width * scale))
        const h = Math.max(1, Math.round(img.height * scale))
        const canvas = document.createElement('canvas')
        canvas.width = w
        canvas.height = h
        const ctx = canvas.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0, w, h)
        const outUrl = canvas.toDataURL('image/jpeg', 0.86)
        const base64 = outUrl.split(',')[1] ?? ''
        setUploadedImg({
          data: base64,
          mimeType: 'image/jpeg',
          previewUrl: outUrl,
          name: file.name || '題目圖片.jpg',
        })
      }
      img.onerror = () => setAiErr('無法讀取這張圖片，請換一張試試')
      img.src = dataUrl
    }
    reader.readAsDataURL(file)
  }

  // 整頁都能貼上截圖
  const loadRef = useRef(loadQuestionImage)
  loadRef.current = loadQuestionImage
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.items ?? []).find(i => i.type.startsWith('image/'))?.getAsFile()
      if (file) { e.preventDefault(); loadRef.current(file) }
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  const runAiQuery = async ({ text, image, previous }: { text: string; image?: UploadedImage; previous?: string }) => {
    const topic = text.trim()
    if ((topic.length < 2 && !image) || aiBusy) return
    setErrAt(previous ? 'follow' : 'ask')
    player.stop()
    setAiBusy(true)
    setAiErr('')
    teacher.current?.setEmotion('think')
    showStage()
    try {
      const r = await fetch('/api/tutor/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: aiSubject,
          ...(aiKind !== 'auto' && !previous ? { kind: aiKind } : {}),
          ...(topic ? { topic } : {}),
          ...(previous ? { previous } : {}),
          ...(image ? { image: { data: image.data, mimeType: image.mimeType } } : {}),
        }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.script) throw new Error(j.error ?? 'AI 產生失敗')
      const next = j.script as Script
      setPresetId('custom-ai')
      setScript(next)
      setJsonText(JSON.stringify(next, null, 2))
      setStarted(true)
      if (previous) setFollowText('')
      else if (image) { setUploadedImg(null); setImgNote('') }
      else setAiTopic('')
      void player.play(0, next)
    } catch (err) {
      setAiErr(err instanceof Error ? err.message : 'AI 產生失敗')
      teacher.current?.setEmotion('sad')
    } finally {
      setAiBusy(false)
    }
  }

  const handleAskBlock = async (ctx: { beat?: number; opId: string; text?: string; prompt: string }) => {
    const beatSay = ctx.beat != null && script.beats[ctx.beat] ? stripCues(script.beats[ctx.beat].say) : ''
    const blockContext = [
      ctx.text ? `區塊內容：${ctx.text}` : '',
      beatSay ? `對應口語講解：${beatSay}` : '',
    ].filter(Boolean).join('\n')
    const prev = `${script.title}\n${blockContext}`.slice(0, 900)
    const targetLabel = ctx.text ? `「${ctx.text.slice(0, 60)}」` : '這個步驟'
    await runAiQuery({ text: `針對黑板上的${targetLabel}，請${ctx.prompt}`, previous: prev })
  }

  const handleExport = async () => {
    if (!boardRef.current) return
    setExportMsg('匯出中…')
    try {
      await exportBoardPng(boardRef.current, `${presetId || 'board'}-snapshot.png`)
      setExportMsg('已下載 PNG')
      setTimeout(() => setExportMsg(''), 2000)
    } catch {
      setExportMsg('匯出失敗')
    }
  }

  const quiz = player.quizBeat != null ? script.beats[player.quizBeat]?.quiz : undefined
  const demos = presets.filter(p => (filterTab === '全部' ? true : filterTab === '精選' ? !p.isPool : p.subject === filterTab))
  const pickFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) loadQuestionImage(file)
    e.target.value = ''
  }

  return (
    <div className="space-y-4">
      <HudPanel
        index="07"
        title="ASK YIYAN"
        sub="問沂彥"
        action={
          <button
            type="button"
            onClick={() => demoRef.current?.showModal()}
            aria-haspopup="dialog"
            className="chamfer-btn flex items-center gap-1.5 border border-slate-300 bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-800 hover:bg-sky-50"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-sky-600" />示範模組
          </button>
        }
        footer={
          <>
            <span>ASK YIYAN // {started ? (activePreset ? `${activePreset.subject} · ${activePreset.label}` : script.title) : 'READY'}</span>
            {started && <span className="font-mono-num">BEAT {Math.max(0, player.beat + 1)}/{script.beats.length}</span>}
          </>
        }
      >
        {/* 兩個主要入口：上傳題目、直接問 */}
        <div className="grid gap-3 lg:grid-cols-2">
          <section
            aria-label="上傳題目"
            onDragOver={e => {
              if (e.dataTransfer.types.includes('Files')) {
                e.preventDefault()
                setDragOver(true)
              }
            }}
            onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false) }}
            onDrop={e => {
              e.preventDefault()
              setDragOver(false)
              const file = e.dataTransfer.files?.[0]
              if (file) loadQuestionImage(file)
            }}
            className={`flex flex-col border-2 p-3 transition sm:p-4 ${dragOver ? 'border-dashed border-sky-600 bg-sky-100' : 'border-sky-600 bg-sky-50'}`}
          >
            <h3 className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900">
              <Camera className="h-5 w-5 text-sky-600" />上傳題目
            </h3>
            <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={pickFile} aria-label="選擇題目圖片" />
            {uploadedImg ? (
              <form className="flex flex-1 flex-col gap-2" onSubmit={e => { e.preventDefault(); void runAiQuery({ text: imgNote, image: uploadedImg }) }}>
                <div className="relative flex flex-1 items-center justify-center border border-sky-300 bg-white p-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={uploadedImg.previewUrl} alt="已上傳的題目" className="max-h-40 w-auto max-w-full object-contain" />
                  <button
                    type="button" disabled={aiBusy} onClick={() => setUploadedImg(null)} aria-label="移除圖片"
                    className="absolute right-0 top-0 bg-slate-900 p-2 text-white hover:bg-rose-600 disabled:opacity-40"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    value={imgNote} onChange={e => setImgNote(e.target.value)} maxLength={400} aria-label="補充說明"
                    placeholder="哪裡不懂？（可不填）"
                    className="min-w-0 flex-1 border border-slate-300 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-sky-600"
                  />
                  <HudButton tone="sky" type="submit" disabled={aiBusy} className="flex items-center justify-center gap-1.5 whitespace-nowrap !px-6 !py-2.5 !text-base">
                    <Play className="h-4 w-4" />{aiBusy ? '準備中…' : '開始講解'}
                  </HudButton>
                </div>
              </form>
            ) : (
              <button
                type="button" disabled={aiBusy} onClick={() => fileInputRef.current?.click()}
                className="flex flex-1 flex-col items-center justify-center gap-1.5 border-2 border-dashed border-sky-400 bg-white px-3 py-5 text-sky-800 transition hover:border-sky-600 hover:bg-sky-100/60 disabled:opacity-50 lg:min-h-[132px]"
              >
                <ImagePlus className="h-9 w-9 text-sky-600" />
                <span className="text-base font-bold">拍照或選圖片</span>
                <span className="hidden text-xs text-slate-600 lg:block">也可以拖進來，或按 Ctrl+V 貼上</span>
              </button>
            )}
          </section>

          <form
            aria-label="直接問問題"
            onSubmit={e => { e.preventDefault(); void runAiQuery({ text: aiTopic }) }}
            className="flex flex-col border-2 border-violet-600 bg-violet-50 p-3 sm:p-4"
          >
            <h3 className="mb-3 flex items-center gap-2 text-lg font-bold text-slate-900">
              <MessageCircleQuestion className="h-5 w-5 text-violet-600" />直接問問題
            </h3>
            <textarea
              value={aiTopic}
              onChange={e => setAiTopic(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void runAiQuery({ text: aiTopic }) } }}
              maxLength={400}
              rows={3}
              placeholder="例：為什麼負負得正？"
              aria-label="輸入問題"
              className="min-h-[84px] w-full flex-1 resize-none border border-violet-300 bg-white px-3 py-2.5 text-base text-slate-900 outline-none focus:border-violet-600"
            />
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-1.5">
                {ASK_EXAMPLES.map(x => (
                  <button key={x} type="button" disabled={aiBusy} onClick={() => setAiTopic(x)} className="border border-violet-300 bg-white px-2 py-1 text-xs font-bold text-violet-800 hover:border-violet-600">{x}</button>
                ))}
              </div>
              <HudButton tone="violet" type="submit" disabled={aiBusy || aiTopic.trim().length < 2} className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap !px-6 !py-2.5 !text-base sm:ml-auto sm:w-auto">
                <Send className="h-4 w-4" />{aiBusy ? '準備中…' : '問沂彥'}
              </HudButton>
            </div>
          </form>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs font-bold text-slate-700">
          <label className="flex items-center gap-1.5">
            科目
            <select value={aiSubject} onChange={e => setAiSubject(e.target.value)} className="border border-slate-300 bg-white px-2 py-1.5 text-sm font-bold text-slate-900">
              {LAB_SUBJECTS.map(s => <option key={s}>{s}</option>)}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            講法
            <select value={aiKind} onChange={e => setAiKind(e.target.value as LessonKind | 'auto')} className="border border-slate-300 bg-white px-2 py-1.5 text-sm font-bold text-slate-900">
              {KINDS.map(k => <option key={k.id} value={k.id}>{k.label}</option>)}
            </select>
          </label>
          {apiStatus.checked && !apiStatus.configured && <span className="text-orange-700">AI 尚未設定，先看示範模組</span>}
        </div>
        {aiErr && !aiBusy && errAt === 'ask' && <p role="alert" className="mt-2 text-sm font-bold text-rose-700">{aiErr}</p>}

        {/* 舞台：左沂彥＋字幕，右動態板書 */}
        <div ref={stageRef} className="mt-4 grid scroll-mt-28 grid-cols-1 gap-4 border-t border-slate-200 pt-4 lg:grid-cols-[minmax(270px,340px)_1fr]">
          <div className="min-w-0 space-y-2.5">
            <div className="relative h-[240px] overflow-hidden border-2 border-sky-600/40 bg-[radial-gradient(115%_88%_at_50%_30%,#273245,#151c29_60%,#090c14)] lg:h-[420px]">
              <div className="absolute left-1/2 top-[2%] aspect-[560/670] h-[150%] -translate-x-1/2 lg:h-[112%]">
                <Teacher ref={teacher} className="h-full w-full" />
              </div>
              <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#090c14] to-transparent" />
              <span className="absolute left-2 top-2 bg-sky-600 px-2 py-0.5 font-hud text-[10px] font-bold tracking-widest text-white">YI YAN</span>
              {player.paused && (
                <span className="absolute right-2 top-2 bg-amber-500 px-2 py-0.5 font-hud text-[10px] font-bold tracking-widest text-white">PAUSED</span>
              )}
            </div>

            <HudCard tone={player.paused ? 'orange' : 'sky'} className="min-h-[84px]">
              {started && !aiBusy && <div className="mb-2"><Meter pct={overallPct} tone={player.paused ? 'orange' : 'sky'} /></div>}
              <div className="text-sm leading-relaxed text-slate-900" aria-live="polite">
                {aiBusy
                  ? <span className="flex items-center gap-2 font-bold"><LoaderCircle className="h-4 w-4 animate-spin text-sky-600" />我想一下怎麼講，大約一分鐘。</span>
                  : aiErr && !player.playing ? <span className="font-bold text-rose-700">{aiErr}</span>
                  : curBeat
                    ? <MathText>{stripCues(curBeat.say)}</MathText>
                    : started ? '準備好就按播放。' : '哪一題不會？拍給我看，或直接問我。'}
              </div>
            </HudCard>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex-1">
              <Chalkboard
                boardRef={boardRef}
                ops={player.ops}
                title={started ? script.title : undefined}
                paused={player.paused}
                activeBeat={player.beat}
                activeTargetId={player.activeTargetId}
                onSelectBeat={b => player.jumpToBeat(b)}
                onAskBlock={handleAskBlock}
                askingBlock={aiBusy}
              />
            </div>
            {quiz && <QuizCard key={player.quizBeat} quiz={quiz} onContinue={player.continueQuiz} />}
            {started && <PartBar script={script} beat={player.beat} onJump={player.jumpToBeat} />}
          </div>
        </div>

        {started && (
          <>
            {/* 控制列 */}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              {player.playing ? (
                <HudButton tone="orange" onClick={player.pause} className="flex items-center gap-1.5 !px-5 !py-2 !text-sm"><Pause className="h-4 w-4" />暫停</HudButton>
              ) : quiz ? null : player.paused ? (
                <HudButton tone="sky" onClick={player.resume} className="flex items-center gap-1.5 !px-5 !py-2 !text-sm"><Play className="h-4 w-4" />繼續</HudButton>
              ) : (
                <HudButton tone="sky" disabled={aiBusy} onClick={() => void player.play(0)} className="flex items-center gap-1.5 !px-5 !py-2 !text-sm"><Play className="h-4 w-4" />{player.beat < 0 ? '播放' : '重播'}</HudButton>
              )}
              {player.beat >= 0 && (player.playing || player.paused) && (
                <button type="button" onClick={() => void player.play(0)} className="flex items-center gap-1 border border-slate-300 bg-white px-2.5 py-2 text-xs font-bold text-slate-700 hover:border-sky-500">
                  <RotateCcw className="h-3.5 w-3.5" />從頭
                </button>
              )}
              <div className="flex flex-wrap gap-1" aria-label="段落">
                {script.beats.map((b, i) => (
                  <button
                    key={i} type="button" onClick={() => player.jumpToBeat(i)} title={stripCues(b.say)} aria-label={`第 ${i + 1} 段`}
                    className={`min-w-8 px-2 py-1.5 font-mono-num text-xs font-bold transition ${player.beat === i ? 'bg-sky-600 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:border-sky-500'}`}
                  >
                    {i + 1}
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
                <select aria-label="語速" value={player.rate} onChange={e => player.setRate(Number(e.target.value) as PlaybackRate)} className="border border-slate-300 bg-white px-2 py-1.5 text-xs font-bold text-slate-900">
                  {RATES.map(r => <option key={r} value={r}>{r}x</option>)}
                </select>
                <select
                  aria-label="聲音" value={voiceMode}
                  onChange={e => { userPickedVoice.current = true; setVoiceMode(e.target.value as VoiceMode) }}
                  className="border border-slate-300 bg-white px-2 py-1.5 text-xs font-bold text-slate-900"
                >
                  <option value="tts">沂彥語音</option>
                  <option value="browser">瀏覽器語音</option>
                  <option value="silent">靜音</option>
                </select>
                <button type="button" onClick={handleExport} className="flex items-center gap-1 border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-sky-500">
                  <Download className="h-3.5 w-3.5" />{exportMsg || '存圖'}
                </button>
              </div>
            </div>

            {/* 接著目前這堂課追問 */}
            <form
              onSubmit={e => { e.preventDefault(); void runAiQuery({ text: followText, previous: lessonText() }) }}
              className="mt-3 flex flex-col gap-2 border border-l-4 border-violet-300 border-l-violet-600 bg-white p-2.5 sm:flex-row"
            >
              <input
                value={followText} onChange={e => setFollowText(e.target.value)} maxLength={400} aria-label="追問這堂課" placeholder="這堂課哪裡不懂？"
                className="min-w-0 flex-1 border border-slate-300 bg-white px-3 py-2 text-base text-slate-900 outline-none focus:border-violet-600"
              />
              <HudButton tone="violet" type="submit" disabled={aiBusy || followText.trim().length < 2} className="flex items-center justify-center gap-1.5 whitespace-nowrap !px-5 !py-2 !text-sm">
                <Send className="h-4 w-4" />追問
              </HudButton>
            </form>
            {aiErr && errAt === 'follow' && <p role="alert" className="mt-2 text-sm font-bold text-rose-700">{aiErr}</p>}

            <LessonNotes key={presetId + script.title} script={script} />
          </>
        )}
      </HudPanel>

      {/* 示範模組：點了才出現 */}
      <dialog
        ref={demoRef}
        aria-labelledby="demo-title"
        onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close() }}
        className="!m-auto max-h-[86dvh] w-[min(920px,calc(100vw-24px))] overflow-hidden border-2 border-sky-600 bg-white p-0 text-slate-900 shadow-2xl backdrop:bg-slate-900/60"
      >
        <div className="flex max-h-[calc(86dvh-4px)] flex-col">
          <div className="flex items-center justify-between border-b-2 border-sky-600/30 px-4 py-2.5">
            <h2 id="demo-title" className="font-hud text-base font-bold">DEMO <span className="text-slate-500">{'// 示範模組'}</span></h2>
            <button type="button" onClick={() => demoRef.current?.close()} aria-label="關閉" className="p-2 text-slate-600 hover:bg-slate-100"><X className="h-5 w-5" /></button>
          </div>
          <div className="flex shrink-0 flex-wrap gap-1.5 border-b border-slate-200 px-4 py-2.5">
            {FILTER_TABS.map(tab => (
              <button
                key={tab} type="button" onClick={() => setFilterTab(tab)} aria-pressed={filterTab === tab}
                className={`px-3 py-1.5 text-xs font-bold ${filterTab === tab ? 'bg-slate-900 text-sky-300' : 'border border-slate-300 bg-white text-slate-700 hover:border-sky-500'}`}
              >
                {tab}
              </button>
            ))}
          </div>
          <div className="scrollbar-hud grid min-h-0 grid-cols-1 gap-2 overflow-y-auto p-4 sm:grid-cols-2 lg:grid-cols-3">
            {demos.map(p => (
              <button
                key={p.id} type="button" onClick={() => selectPreset(p.id)}
                className={`flex items-center gap-2.5 border border-l-4 p-3 text-left ${started && presetId === p.id ? 'border-sky-600 bg-sky-50' : 'border-slate-300 border-l-slate-400 bg-white hover:border-sky-500'}`}
              >
                <span className="shrink-0 bg-slate-900 px-1.5 py-0.5 text-[11px] font-bold text-sky-300">{p.subject}</span>
                <span className="text-sm font-bold">{p.label}</span>
              </button>
            ))}
          </div>
          <details className="shrink-0 border-t border-slate-200">
            <summary className="cursor-pointer px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50">進階：編輯腳本</summary>
            <div className="space-y-2 px-4 pb-4">
              <textarea
                value={jsonText} onChange={e => setJsonText(e.target.value)} rows={7} spellCheck={false} aria-label="腳本 JSON"
                className="scrollbar-hud w-full border border-slate-300 bg-slate-900 p-2.5 font-mono-num text-xs text-sky-100 outline-none focus:border-sky-500"
              />
              {jsonErr && <p className="text-xs font-bold text-rose-700">{jsonErr}</p>}
              <HudButton tone="sky" type="button" onClick={applyJson}>套用並播放</HudButton>
            </div>
          </details>
        </div>
      </dialog>
    </div>
  )
}
