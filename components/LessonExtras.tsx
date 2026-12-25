'use client'

// 講解周邊：章節列、隨堂小考、課本版筆記。正式講解（LessonPlayer）和 /board-lab 共用。
import { useState } from 'react'
import { BookOpen, Check, X } from 'lucide-react'
import MathText from '@/components/Tex'
import { HudButton } from '@/components/hud'
import BoardDiagram from '@/components/teacher/BoardDiagram'
import { PART_LABEL, stripCues, type Beat, type Part, type Quiz, type Script } from '@/lib/board'

const LETTERS = ['A', 'B', 'C', 'D']

/** 連續同一章節的段落併成一組 */
export function partGroups(script: Script): { part?: Part; from: number; beats: Beat[] }[] {
  const out: { part?: Part; from: number; beats: Beat[] }[] = []
  script.beats.forEach((b, i) => {
    const last = out[out.length - 1]
    if (last && last.part === b.part) last.beats.push(b)
    else out.push({ part: b.part, from: i, beats: [b] })
  })
  return out
}

/** 章節列：現在講到哪一節，點了就跳過去 */
export function PartBar({ script, beat, onJump }: { script: Script; beat: number; onJump: (beat: number) => void }) {
  const groups = partGroups(script).filter(g => g.part)
  if (groups.length < 2) return null
  return (
    <div className="flex flex-wrap gap-1">
      {groups.map((g, i) => {
        const on = beat >= g.from && beat < g.from + g.beats.length
        return (
          <button
            key={g.from} type="button" onClick={() => onJump(g.from)} aria-current={on ? 'step' : undefined}
            className={`border px-2 py-1 text-xs font-bold ${on ? 'border-sky-700 bg-sky-600 text-white' : beat >= g.from ? 'border-sky-300 bg-sky-50 text-sky-800' : 'border-slate-300 bg-white text-slate-600 hover:border-sky-400'}`}
          >
            <span className="mr-1 font-mono-num opacity-70">{i + 1}</span>{PART_LABEL[g.part!]}
          </button>
        )
      })}
    </div>
  )
}

/** 隨堂小考：答完看解釋再繼續 */
export function QuizCard({ quiz, onContinue, onConfused }: { quiz: Quiz; onContinue: () => void; onConfused?: () => void }) {
  const [picked, setPicked] = useState<number | null>(null)
  const right = picked === quiz.answer
  return (
    <div className="chamfer-card animate-hud border border-l-4 border-slate-300 border-l-orange-500 bg-white px-3 py-2.5 text-sm text-slate-900">
      <div className="mb-1 font-hud text-xs font-bold text-orange-700">QUICK CHECK // 換你試試</div>
      <div className="mb-2 font-bold"><MathText>{quiz.q}</MathText></div>
      <div className="grid gap-1.5 sm:grid-cols-2">
        {quiz.options.map((o, i) => {
          const tone = picked === null ? 'border-slate-300 bg-white hover:border-sky-500'
            : i === quiz.answer ? 'border-emerald-600 bg-emerald-50 text-emerald-900'
              : i === picked ? 'border-rose-600 bg-rose-50 text-rose-900' : 'border-slate-200 bg-white text-slate-500'
          return (
            <button key={i} type="button" disabled={picked !== null} onClick={() => setPicked(i)} className={`flex items-center gap-2 border px-2.5 py-2 text-left ${tone}`}>
              <span className="font-mono-num font-bold">{LETTERS[i]}</span>
              <span className="min-w-0 flex-1"><MathText>{o}</MathText></span>
              {picked !== null && i === quiz.answer && <Check className="h-4 w-4 shrink-0 text-emerald-700" />}
              {picked === i && !right && <X className="h-4 w-4 shrink-0 text-rose-700" />}
            </button>
          )
        })}
      </div>
      {picked !== null && (
        <div className="mt-2 flex flex-wrap items-center gap-2" role="status">
          <div className="min-w-0 flex-1 basis-60">
            <b className={right ? 'text-emerald-700' : 'text-rose-700'}>{right ? '答對了！' : `答案是 ${LETTERS[quiz.answer]}。`}</b>
            <MathText>{quiz.why}</MathText>
          </div>
          {!right && onConfused && <HudButton tone="orange" onClick={onConfused}>我不懂</HudButton>}
          <HudButton tone="sky" onClick={onContinue}>繼續</HudButton>
        </div>
      )}
    </div>
  )
}

const TEXT_CLS = {
  line: 'text-base font-bold text-slate-900',
  note: 'text-sm text-slate-600',
  tip: 'text-sm font-bold text-orange-700',
  answer: 'w-fit border-2 border-rose-600 bg-rose-50 px-3 py-1 text-base font-bold text-rose-800',
} as const

/** 課本版筆記：同一份講解排成可以往下讀的一節課文 */
export function LessonNotes({ script }: { script: Script }) {
  const [open, setOpen] = useState(false)
  return (
    <section className="mt-4 border border-slate-300 bg-white">
      <button type="button" onClick={() => setOpen(v => !v)} aria-expanded={open} className="flex w-full items-center gap-2 px-3 py-2.5 text-left font-hud text-sm font-bold text-sky-700 hover:bg-slate-50">
        <BookOpen className="h-4 w-4" />NOTES // 課本筆記
        <span className="ml-auto font-sans text-xs text-slate-500">{open ? '收起' : '打開'}</span>
      </button>
      {open && (
        <article className="mx-auto max-w-3xl space-y-6 border-t border-slate-200 px-3 py-4 sm:px-6">
          <h2 className="text-xl font-bold text-slate-900"><MathText>{script.title}</MathText></h2>
          {partGroups(script).map(g => (
            <section key={g.from} className="space-y-3">
              {g.part && <h3 className="border-l-4 border-sky-600 pl-2 text-base font-bold text-sky-800">{PART_LABEL[g.part]}</h3>}
              {g.beats.map((b, i) => (
                <div key={i} className="space-y-2.5">
                  <p className="text-base leading-relaxed text-slate-800"><MathText>{stripCues(b.say)}</MathText></p>
                  {b.board.map((o, k) => {
                    if (o.op === 'title' || o.op === 'mark' || o.op === 'point' || o.op === 'clear') return null
                    if (o.op === 'line' || o.op === 'note' || o.op === 'tip' || o.op === 'answer') return <div key={k} className={TEXT_CLS[o.op]}><MathText>{o.text}</MathText></div>
                    return <div key={k} className="chalkboard relative overflow-x-auto p-3 text-[#f1f5f9]"><BoardDiagram op={o} ms={600} /></div>
                  })}
                  {b.quiz && (
                    <div className="border-l-4 border-orange-500 bg-orange-50 px-3 py-2 text-sm text-slate-800">
                      <b><MathText>{b.quiz.q}</MathText></b>
                      <div className="mt-1 flex flex-wrap gap-x-4">{b.quiz.options.map((x, j) => <span key={j}>({LETTERS[j]}) <MathText>{x}</MathText></span>)}</div>
                      <details className="mt-1"><summary className="cursor-pointer font-bold text-orange-800">看答案</summary>({LETTERS[b.quiz.answer]}) <MathText>{b.quiz.why}</MathText></details>
                    </div>
                  )}
                </div>
              ))}
            </section>
          ))}
        </article>
      )}
    </section>
  )
}
