'use client'

// 動態板書實測專頁：免登入、免金鑰即可開箱實測沂彥 WebGL 角色 ＋ 俐落向量動態板書、
// 語音錨點同步、半途暫停凍結、多幕清場、精算函數圖、受力向量與 PNG 匯出；
// 若已設定 GEMINI_API_KEY，可直接使用常駐輸入框出題或對目前板書追問即時畫圖講解。
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Play, Pause, RotateCcw, Download, Sparkles, Code2, ChevronDown, Volume2, VolumeX, Radio, Send, ImagePlus, X } from 'lucide-react'
import Teacher, { type TeacherHandle } from '@/components/teacher/Teacher'
import Chalkboard from '@/components/teacher/Chalkboard'
import { useBoardPlayer, type AudioData, type PlaybackRate, type VoiceMode } from '@/components/teacher/useBoardPlayer'
import { exportBoardPng } from '@/components/teacher/exportBoardPng'
import MathText from '@/components/Tex'
import { LessonNotes, PartBar, QuizCard } from '@/components/LessonExtras'
import { HudButton, HudCard, HudLabel, HudPanel, Meter } from '@/components/hud'
import { cleanScript, stripCues, type LessonKind, type Script } from '@/lib/board'
import { getAllLabScripts } from '@/lib/board-presets'

const RATES: PlaybackRate[] = [0.75, 1, 1.25, 1.5]
const LAB_SUBJECTS = ['自動判斷', '數學', '理化', '國文', '英文', '生物', '地科', '歷史', '地理', '公民']
const KINDS: { id: LessonKind | 'auto'; label: string }[] = [{ id: 'auto', label: '自動' }, { id: 'concept', label: '觀念課' }, { id: 'solve', label: '解題' }]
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
  const userPickedVoice = useRef(false)

  const [filterTab, setFilterTab] = useState<(typeof FILTER_TABS)[number]>('精選')
  const [presetId, setPresetId] = useState(presets[0].id)
  const [script, setScript] = useState<Script>(presets[0].script)
  const [voiceMode, setVoiceMode] = useState<VoiceMode>('browser')
  const [showJsonEditor, setShowJsonEditor] = useState(false)
  const [jsonText, setJsonText] = useState(() => JSON.stringify(presets[0].raw, null, 2))
  const [jsonErr, setJsonErr] = useState('')
  const [aiSubject, setAiSubject] = useState('自動判斷')
  const [aiKind, setAiKind] = useState<LessonKind | 'auto'>('auto')
  const [aiTopic, setAiTopic] = useState('')
  const [uploadedImg, setUploadedImg] = useState<UploadedImage | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [followUp, setFollowUp] = useState(false)
  const [aiBusy, setAiBusy] = useState(false)
  const [aiErr, setAiErr] = useState('')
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

  const selectPreset = (id: string) => {
    const found = presets.find(p => p.id === id)
    if (!found) return
    player.reset()
    setPresetId(found.id)
    setScript(found.script)
    setJsonText(JSON.stringify(found.raw, null, 2))
    setJsonErr('')
    setAiErr('')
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
      setPresetId('custom')
      setScript(cleaned)
      void player.play(0, cleaned)
    } catch (e) {
      setJsonErr(e instanceof Error ? `JSON 語法錯誤：${e.message}` : 'JSON 解析失敗')
    }
  }

  const loadQuestionImage = (file: File) => {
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

  const runAiQuery = async (topicText: string, prevOverride?: string) => {
    const cleanTopic = topicText.trim()
    const imgToSend = prevOverride === undefined ? uploadedImg : null
    if ((!cleanTopic && !imgToSend) || aiBusy) return
    player.stop()
    setAiBusy(true)
    setAiErr('')
    teacher.current?.setEmotion('think')
    try {
      const previous = prevOverride !== undefined
        ? prevOverride
        : followUp
          ? `${script.title}\n${script.beats.map(b => stripCues(b.say)).join('\n')}`.slice(0, 900)
          : undefined
      const r = await fetch('/api/tutor/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject: aiSubject,
          ...(aiKind !== 'auto' && !previous ? { kind: aiKind } : {}),
          ...(cleanTopic ? { topic: cleanTopic } : {}),
          ...(previous ? { previous } : {}),
          ...(imgToSend ? { image: { data: imgToSend.data, mimeType: imgToSend.mimeType } } : {}),
        }),
      })
      const j = await r.json().catch(() => ({}))
      if (!r.ok || !j.script) throw new Error(j.error ?? 'AI 產生失敗')
      const next = j.script as Script
      setPresetId('custom-ai')
      setScript(next)
      setJsonText(JSON.stringify(next, null, 2))
      setAiTopic('')
      if (imgToSend) setUploadedImg(null)
      void player.play(0, next)
    } catch (err) {
      setAiErr(err instanceof Error ? err.message : 'AI 產生失敗')
      teacher.current?.setEmotion('sad')
    } finally {
      setAiBusy(false)
    }
  }

  const generateAi = async (e: React.FormEvent) => {
    e.preventDefault()
    await runAiQuery(aiTopic)
  }

  const handleAskBlock = async (ctx: { beat?: number; opId: string; text?: string; prompt: string }) => {
    const beatSay = ctx.beat != null && script.beats[ctx.beat] ? stripCues(script.beats[ctx.beat].say) : ''
    const blockContext = [
      ctx.text ? `區塊內容：${ctx.text}` : '',
      beatSay ? `對應口語講解：${beatSay}` : '',
    ].filter(Boolean).join('\n')
    const prev = `${script.title}\n${blockContext}`.slice(0, 900)
    const targetLabel = ctx.text ? `「${ctx.text.slice(0, 60)}」` : '這個步驟'
    await runAiQuery(`針對黑板上的${targetLabel}，請${ctx.prompt}`, prev)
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

  return (
    <div className="space-y-4">
      <HudPanel
        index="07"
        title="BOARD LAB"
        sub="俐落動態板書實測"
        action={
          <div className="flex flex-wrap items-center gap-2">
            {apiStatus.checked && (
              <span
                className={`border px-2.5 py-1 font-hud text-xs font-bold ${
                  apiStatus.configured
                    ? 'border-emerald-600/40 bg-emerald-50 text-emerald-700'
                    : 'border-orange-500/40 bg-orange-50 text-orange-700'
                }`}
              >
                {apiStatus.configured ? 'GEMINI API // ONLINE' : 'GEMINI API // 未設定金鑰（預設腳本模式）'}
              </span>
            )}
            <button
              type="button"
              onClick={handleExport}
              className="chamfer-btn flex items-center gap-1.5 border border-slate-300 bg-white px-3 py-1 font-hud text-xs font-bold text-slate-800 hover:bg-slate-100"
            >
              <Download className="h-3.5 w-3.5 text-sky-600" />
              {exportMsg || '匯出板書 PNG'}
            </button>
          </div>
        }
        footer={
          <>
            <span>BOARD LAB // {activePreset ? `${activePreset.subject} · ${activePreset.label}` : script.title}</span>
            <span className="font-mono-num">
              BEAT {Math.max(0, player.beat + 1)}/{script.beats.length} · OPS {player.ops.length}
            </span>
          </>
        }
      >
        {/* 範例與預產動畫庫切換列 */}
        <div className="mb-2.5 flex flex-wrap items-center gap-1.5">
          <span className="mr-1 font-hud text-[11px] font-bold text-slate-500">LIBRARY //</span>
          {FILTER_TABS.map(tab => {
            const on = filterTab === tab
            const count = tab === '全部' ? presets.length : tab === '精選' ? presets.filter(p => !p.isPool).length : presets.filter(p => p.subject === tab).length
            return (
              <button
                key={tab}
                type="button"
                onClick={() => setFilterTab(tab)}
                className={`px-2.5 py-1 text-xs font-bold transition ${
                  on ? 'bg-slate-900 text-sky-300' : 'border border-slate-300 bg-white text-slate-700 hover:border-sky-500'
                }`}
              >
                {tab} <span className="font-mono-num opacity-75">({count})</span>
              </button>
            )
          })}
        </div>
        <div className="mb-4 grid max-h-[240px] grid-cols-1 gap-2 overflow-y-auto pr-1 sm:grid-cols-2 lg:grid-cols-4">
          {presets
            .filter(p => (filterTab === '全部' ? true : filterTab === '精選' ? !p.isPool : p.subject === filterTab))
            .map(p => {
            const on = presetId === p.id
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => selectPreset(p.id)}
                className={`chamfer-card border p-2.5 text-left transition ${
                  on
                    ? 'border-sky-600 border-l-4 bg-sky-50/90 shadow-sm'
                    : 'border-slate-300 border-l-4 border-l-slate-400 bg-white hover:border-sky-400'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="bg-slate-900 px-1.5 py-0.5 font-hud text-[10px] font-bold text-sky-300">{p.subject}</span>
                  {on ? (
                    <span className="font-hud text-[10px] font-bold text-sky-700">ACTIVE</span>
                  ) : p.isPool ? (
                    <span className="font-hud text-[10px] font-bold text-emerald-700">POOL</span>
                  ) : null}
                </div>
                <div className="mt-1 text-sm font-bold text-slate-900">{p.label}</div>
                <div className="mt-0.5 text-xs text-slate-500">{p.summary}</div>
              </button>
            )
          })}
        </div>

        {/* 主實測舞台：左沂彥＋字幕，右動態板書 */}
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(270px,340px)_1fr]">
          <div className="min-w-0 space-y-2.5">
            <div className="relative h-[340px] overflow-hidden border-2 border-sky-600/40 bg-[radial-gradient(115%_88%_at_50%_30%,#273245,#151c29_60%,#090c14)] lg:h-[420px]">
              <div className="absolute left-1/2 top-[2%] aspect-[560/670] h-[112%] -translate-x-1/2">
                <Teacher ref={teacher} className="h-full w-full" />
              </div>
              <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-[#090c14] to-transparent" />
              <span className="absolute left-2 top-2 bg-sky-600 px-2 py-0.5 font-hud text-[10px] font-bold tracking-widest text-white">
                YI YAN
              </span>
              {player.paused && (
                <span className="absolute right-2 top-2 bg-amber-500 px-2 py-0.5 font-hud text-[10px] font-bold tracking-widest text-white">
                  PAUSED
                </span>
              )}
            </div>

            <HudCard tone={player.paused ? 'orange' : 'sky'} className="min-h-[96px]">
              <div className="mb-1 flex items-center justify-between">
                <span className="font-hud text-[11px] font-bold text-sky-700">NARRATION // 沂彥旁白</span>
                <span className="font-mono-num text-[11px] text-slate-500">{overallPct}%</span>
              </div>
              <div className="mb-2"><Meter pct={overallPct} tone={player.paused ? 'orange' : 'sky'} /></div>
              <div className="text-sm leading-relaxed text-slate-900">
                {aiBusy
                  ? '沂彥正在思考怎麼在黑板上畫出這題…'
                  : curBeat
                    ? <MathText>{stripCues(curBeat.say)}</MathText>
                    : '點下方「開始播放」實測同步動畫。'}
              </div>
            </HudCard>
          </div>

          <div className="flex min-w-0 flex-col gap-3">
            <div className="flex-1">
              <Chalkboard
                boardRef={boardRef}
                ops={player.ops}
                title={script.title}
                paused={player.paused}
                activeBeat={player.beat}
                activeTargetId={player.activeTargetId}
                onSelectBeat={b => player.jumpToBeat(b)}
                onAskBlock={handleAskBlock}
                askingBlock={aiBusy}
              />
            </div>

            {quiz && <QuizCard key={player.quizBeat} quiz={quiz} onContinue={player.continueQuiz} />}

            {/* 分段跳轉列 */}
            <PartBar script={script} beat={player.beat} onJump={player.jumpToBeat} />
            <div className="flex flex-wrap items-center gap-1.5 border border-slate-300 bg-slate-50 px-3 py-2">
              <span className="mr-1 font-hud text-[11px] font-bold text-slate-500">BEATS //</span>
              {script.beats.map((b, i) => {
                const isCur = player.beat === i
                return (
                  <button
                    key={i}
                    type="button"
                    onClick={() => player.jumpToBeat(i)}
                    className={`px-2.5 py-1 font-mono-num text-xs font-bold transition ${
                      isCur ? 'bg-sky-600 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:border-sky-500'
                    }`}
                    title={stripCues(b.say)}
                  >
                    {i + 1}
                  </button>
                )
              })}
              <span className="ml-auto text-xs text-slate-500">點擊黑板算式或數字可跳段重播</span>
            </div>
          </div>
        </div>

        {/* 控制列 */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
          {player.playing ? (
            <HudButton tone="orange" onClick={player.pause} className="flex items-center gap-1.5">
              <Pause className="h-3.5 w-3.5" />半途暫停（凍結筆畫）
            </HudButton>
          ) : quiz ? null : player.paused ? (
            <HudButton tone="sky" onClick={player.resume} className="flex items-center gap-1.5">
              <Play className="h-3.5 w-3.5" />繼續播放
            </HudButton>
          ) : (
            <HudButton tone="sky" disabled={aiBusy} onClick={() => void player.play(0)} className="flex items-center gap-1.5">
              <Play className="h-3.5 w-3.5" />{player.beat < 0 ? '開始播放' : '重新播放'}
            </HudButton>
          )}

          {player.beat >= 0 && (
            <button
              type="button"
              onClick={() => void player.play(0)}
              className="flex items-center gap-1 border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-bold text-slate-700 hover:border-sky-500"
            >
              <RotateCcw className="h-3.5 w-3.5" />從頭
            </button>
          )}

          {/* 倍速 */}
          <div className="inline-flex border border-slate-300 bg-slate-100 p-0.5">
            {RATES.map(r => (
              <button
                key={r}
                type="button"
                onClick={() => player.setRate(r)}
                className={`px-2 py-1 font-mono-num text-xs font-bold ${player.rate === r ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-white'}`}
              >
                {r}x
              </button>
            ))}
          </div>

          {/* 語音模式 */}
          <div className="ml-auto inline-flex flex-wrap border border-slate-300 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => { userPickedVoice.current = true; setVoiceMode('browser') }}
              className={`flex items-center gap-1 px-2.5 py-1 text-xs font-bold ${voiceMode === 'browser' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'}`}
            >
              <Volume2 className="h-3.5 w-3.5" />瀏覽器語音
            </button>
            <button
              type="button"
              onClick={() => { userPickedVoice.current = true; setVoiceMode('silent') }}
              className={`flex items-center gap-1 px-2.5 py-1 text-xs font-bold ${voiceMode === 'silent' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-white'}`}
            >
              <VolumeX className="h-3.5 w-3.5" />靜音嘴型模擬
            </button>
            <button
              type="button"
              onClick={() => { userPickedVoice.current = true; setVoiceMode('tts') }}
              className={`flex items-center gap-1 px-2.5 py-1 text-xs font-bold ${voiceMode === 'tts' ? 'bg-violet-600 text-white' : 'text-slate-600 hover:bg-white'}`}
              title="使用伺服器 Gemini TTS 語音（沂彥聲線）"
            >
              <Radio className="h-3.5 w-3.5" />Gemini TTS
            </button>
          </div>
        </div>

        <LessonNotes key={presetId + script.title} script={script} />

        {/* 常駐 AI 題目輸入、上傳圖片與追問列 */}
        <form
          onSubmit={generateAi}
          onDragOver={e => {
            if (e.dataTransfer.types.includes('Files')) {
              e.preventDefault()
              setDragOver(true)
            }
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={e => {
            e.preventDefault()
            setDragOver(false)
            const file = e.dataTransfer.files?.[0]
            if (file) loadQuestionImage(file)
          }}
          className={`mt-3 space-y-2 border p-3 transition ${
            dragOver ? 'border-dashed border-violet-600 bg-violet-100/70' : 'border-violet-500/40 bg-violet-50/45'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 font-hud text-xs font-bold text-violet-700">
              <Sparkles className="h-3.5 w-3.5" />
              AI LIVE TUTOR // 輸入題目、上傳題目圖片（支援拖曳或 Ctrl+V 貼上）或追問
            </span>
            <label className="flex cursor-pointer items-center gap-1.5 text-xs font-bold text-slate-700">
              <input
                type="checkbox"
                checked={followUp}
                onChange={e => setFollowUp(e.target.checked)}
                className="accent-violet-600"
              />
              帶入目前板書追問
            </label>
          </div>

          <div className="flex flex-wrap gap-1">
            {KINDS.map(k => (
              <button
                key={k.id}
                type="button"
                onClick={() => setAiKind(k.id)}
                className={`px-2 py-0.5 text-xs font-bold transition ${aiKind === k.id ? 'bg-slate-900 text-sky-300' : 'border border-slate-300 bg-white text-slate-700 hover:border-violet-400'}`}
              >
                {k.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap gap-1">
            {LAB_SUBJECTS.map(s => (
              <button
                key={s}
                type="button"
                onClick={() => setAiSubject(s)}
                className={`px-2 py-0.5 text-xs font-bold transition ${
                  aiSubject === s ? 'bg-violet-600 text-white' : 'border border-slate-300 bg-white text-slate-700 hover:border-violet-400'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {uploadedImg && (
            <div className="flex items-center gap-2.5 border border-violet-300 bg-white/90 p-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={uploadedImg.previewUrl}
                alt="已上傳題目預覽"
                className="h-14 w-14 shrink-0 border border-slate-200 object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-bold text-slate-800">{uploadedImg.name}</div>
                <div className="text-[11px] text-slate-500">已壓縮待解析，可直接按「AI 解析解題」或補充想問的重點</div>
              </div>
              <button
                type="button"
                onClick={() => setUploadedImg(null)}
                aria-label="移除上傳圖片"
                className="rounded p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={e => {
                const file = e.target.files?.[0]
                if (file) loadQuestionImage(file)
                e.target.value = ''
              }}
            />
            <button
              type="button"
              disabled={aiBusy}
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-1.5 whitespace-nowrap border border-violet-400 bg-white px-3 py-2 text-xs font-bold text-violet-700 transition hover:bg-violet-50 disabled:opacity-50"
              title="上傳題目照片或截圖（亦可直接拖曳或 Ctrl+V 貼上）"
            >
              <ImagePlus className="h-4 w-4" />
              上傳題目圖片
            </button>
            <input
              value={aiTopic}
              onChange={e => setAiTopic(e.target.value)}
              onPaste={e => {
                const item = Array.from(e.clipboardData.items).find(i => i.type.startsWith('image/'))
                const file = item?.getAsFile()
                if (file) {
                  e.preventDefault()
                  loadQuestionImage(file)
                }
              }}
              maxLength={400}
              placeholder={uploadedImg ? '可補充說明想問哪一題或哪一步（可留空直接解析）…' : '輸入題目、貼上截圖，或點左側「上傳題目圖片」…'}
              className="flex-1 border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-violet-500"
              aria-label="AI 題目或追問"
            />
            <HudButton tone="violet" type="submit" disabled={aiBusy || (!aiTopic.trim() && !uploadedImg)} className="flex items-center justify-center gap-1.5 whitespace-nowrap">
              <Send className="h-3.5 w-3.5" />
              {aiBusy ? 'AI 解析中…' : uploadedImg ? 'AI 解析解題' : 'AI 生成講解'}
            </HudButton>
          </div>

          {aiErr && <p className="text-xs font-bold text-rose-700">{aiErr}</p>}
          {apiStatus.checked && !apiStatus.configured && (
            <p className="text-xs text-slate-600">
              目前伺服器尚未設定 <code className="bg-slate-200 px-1 py-0.5 font-mono-num">GEMINI_API_KEY</code>，AI 生成會暫時無法呼叫；您仍可使用上方 4 套跨科腳本與下方 JSON 編輯器實測全部動畫效果。
            </p>
          )}
        </form>
      </HudPanel>

      {/* 折疊區：SCRIPT JSON 原始腳本檢視與手動編輯套用 */}
      <section className="border-2 border-sky-600/30 bg-white/95 shadow-sm">
        <button
          type="button"
          onClick={() => setShowJsonEditor(v => !v)}
          className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-slate-50"
        >
          <HudLabel code="SCRIPT JSON" tone="sky">原始腳本檢視與手動編輯套用</HudLabel>
          <ChevronDown className={`h-4 w-4 text-slate-600 transition ${showJsonEditor ? 'rotate-180' : ''}`} />
        </button>

        {showJsonEditor && (
          <div className="space-y-2 border-t border-slate-200 p-4">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 font-hud text-xs font-bold text-sky-700">
                <Code2 className="h-4 w-4" />EDITABLE BOARD JSON // 修改後按套用即時驗證
              </span>
              <HudButton tone="sky" type="button" onClick={applyJson}>套用並播放</HudButton>
            </div>
            <textarea
              value={jsonText}
              onChange={e => setJsonText(e.target.value)}
              rows={11}
              spellCheck={false}
              className="scrollbar-hud w-full border border-slate-300 bg-slate-900 p-2.5 font-mono-num text-xs text-sky-100 outline-none focus:border-sky-500"
            />
            {jsonErr && <p className="text-xs font-bold text-rose-700">{jsonErr}</p>}
          </div>
        )}
      </section>
    </div>
  )
}
