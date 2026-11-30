'use client'

// 黑板：Teacher-manage 的三色粉筆（白＝一般、黃＝重點、紅框＝答案），寫上去時由左到右「描出來」
import MathText from '@/components/MathText'
import ConceptCard from '@/components/ConceptCard'
import type { BoardOp } from '@/lib/board'

export type Placed = BoardOp & { key: string; ms: number }   // ms＝寫這一筆要多久

export default function Chalkboard({ ops, title }: { ops: Placed[]; title?: string }) {
  const tips = ops.filter(o => o.op === 'tip')
  const main = ops.filter(o => o.op !== 'tip')
  return (
    <div className="chalkboard relative flex h-full min-h-[320px] flex-col overflow-hidden border-2 border-sky-600/40 p-5 text-[#f2f2ea]">
      <style>{`
        .chalkboard { background: radial-gradient(120% 90% at 30% 20%, #23413a, #17302b 60%, #10231f); box-shadow: inset 0 0 40px rgba(0,0,0,.45) }
        .chalkboard::before { content: ''; position: absolute; inset: 0; pointer-events: none; opacity: .07;
          background-image: linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px); background-size: 28px 28px }
        .chalk { animation: chalk-in var(--ms) steps(24, end) both; text-shadow: 0 0 1px rgba(255,255,255,.35) }
        @keyframes chalk-in { from { clip-path: inset(0 100% 0 0) } to { clip-path: inset(0 0 0 0) } }
        .chalk-fade { animation: chalk-fade var(--ms) ease-out both }
        @keyframes chalk-fade { from { opacity: 0; transform: translateY(4px) } to { opacity: 1; transform: none } }
        .chalkboard .katex { color: inherit }
        .chalk-line { stroke-dasharray: 140; stroke-dashoffset: 140; animation: chalk-line var(--ms) ease-out forwards }
        @keyframes chalk-line { to { stroke-dashoffset: 0 } }
        @media (prefers-reduced-motion: reduce) { .chalk, .chalk-fade, .chalk-line { animation: none; stroke-dashoffset: 0 } }
      `}</style>
      {title && !main.some(o => o.op === 'title') && <div className="mb-2 font-hud text-xs font-bold tracking-widest text-sky-200/70">{title}</div>}
      <div className="relative flex-1 space-y-2 overflow-y-auto pr-1">
        {main.map(o => {
          const style = { ['--ms' as string]: `${o.ms}ms` } as React.CSSProperties
          if (o.op === 'title') return <div key={o.key} style={style} className="chalk w-fit border-b-2 border-[#f2f2ea]/70 pb-1 text-xl font-bold"># {o.text}</div>
          if (o.op === 'line') return <div key={o.key} style={style} className={`chalk w-fit text-lg leading-relaxed ${o.color === 'yellow' ? 'text-[#f7d774]' : ''}`}><MathText>{o.text}</MathText></div>
          if (o.op === 'note') return <div key={o.key} style={style} className="chalk w-fit text-sm text-[#cfd8d3]"><MathText>{o.text}</MathText></div>
          if (o.op === 'answer') return <div key={o.key} style={style} className="chalk w-fit border-[3px] border-[#ff7b7b] px-3 py-1 text-lg font-bold text-[#ffb3b3]"><MathText>{o.text}</MathText></div>
          if (o.op === 'cross') return <Cross key={o.key} op={o} ms={o.ms} />
          if (o.op === 'visual') return <div key={o.key} style={style} className="chalk-fade max-w-full overflow-x-auto bg-[#fafafa] p-1 text-slate-900"><ConceptCard card={{ title: '圖解', points: [], visual: o.visual }} /></div>
          return null
        })}
      </div>
      {tips.map(o => (
        <div key={o.key} style={{ ['--ms' as string]: `${o.ms}ms` } as React.CSSProperties} className="chalk mt-2 w-fit self-end border-t border-dashed border-[#f2f2ea]/50 pt-1 text-sm text-[#f7d774]">
          ＊速解：<MathText>{o.text}</MathText>
        </div>
      ))}
    </div>
  )
}

/** 十字交乘圖：左欄首項的兩個因式、右欄常數項的兩個因式，兩條交叉線描出來，下面寫交叉相乘的和與結果 */
function Cross({ op, ms }: { op: Extract<BoardOp, { op: 'cross' }>; ms: number }) {
  const m = (t: string) => <MathText>{t.includes('$') ? t : `$${t}$`}</MathText>
  const dur = Math.max(600, ms)
  const line = { ['--ms' as string]: `${dur}ms` } as React.CSSProperties
  return (
    <div className="chalk-fade w-fit" style={{ ['--ms' as string]: '300ms' } as React.CSSProperties}>
      <div className="grid grid-cols-[auto_96px_auto] grid-rows-2 items-center gap-x-2 text-xl">
        <div className="text-right">{m(op.left[0])}</div>
        <svg className="row-span-2 h-[88px] w-[96px]" viewBox="0 0 96 88" aria-hidden>
          <line x1="6" y1="16" x2="90" y2="72" stroke="#f2f2ea" strokeWidth="2.5" strokeLinecap="round" className="chalk-line" style={line} />
          <line x1="6" y1="72" x2="90" y2="16" stroke="#f2f2ea" strokeWidth="2.5" strokeLinecap="round" className="chalk-line" style={{ ...line, animationDelay: `${dur * 0.5}ms` }} />
        </svg>
        <div>{m(op.right[0])}</div>
        <div className="text-right">{m(op.left[1])}</div>
        <div>{m(op.right[1])}</div>
      </div>
      {op.check && <div className="mt-1 text-lg text-[#f7d774]">{m(op.check)}</div>}
      {op.result && <div className="mt-1 w-fit border-[3px] border-[#ff7b7b] px-3 py-0.5 text-lg font-bold text-[#ffb3b3]">{m(op.result)}</div>}
    </div>
  )
}
