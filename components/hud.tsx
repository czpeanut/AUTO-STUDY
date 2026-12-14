// Light Crysis HUD 共用元件（樣式類別在 app/globals.css，規則見 docs/DESIGN.md）
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import Link from 'next/link'
import { BRAND } from '@/lib/brand'
import MeLink from '@/components/MeLink'
import BoardLabLink from '@/components/BoardLabLink'

export type Tone = 'sky' | 'emerald' | 'orange' | 'violet' | 'rose' | 'slate'

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ')

// Tailwind 要看得到完整類別名稱，所以逐一列出
const BAR: Record<Tone, string> = { sky: 'bg-sky-600', emerald: 'bg-emerald-600', orange: 'bg-orange-600', violet: 'bg-violet-600', rose: 'bg-rose-600', slate: 'bg-slate-500' }
const EDGE: Record<Tone, string> = { sky: 'border-l-sky-600', emerald: 'border-l-emerald-600', orange: 'border-l-orange-600', violet: 'border-l-violet-600', rose: 'border-l-rose-600', slate: 'border-l-slate-400' }
const BTN: Record<Tone, string> = {
  sky: 'bg-sky-600 text-white', emerald: 'bg-emerald-600 text-white', orange: 'bg-orange-600 text-white',
  violet: 'bg-violet-600 text-white', rose: 'bg-rose-600 text-white', slate: 'bg-slate-900 text-white',
}

/** 熟練度 → 顏色（同設計稿：≥85 綠、≥70 藍、≥50 橘、其他紅） */
export const toneOf = (pct: number): Tone => (pct >= 85 ? 'emerald' : pct >= 70 ? 'sky' : pct >= 50 ? 'orange' : 'rose')

/** 雷達旋轉品牌標誌 */
export function BrandMark({ sub }: { sub?: string }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="relative flex h-9 w-9 items-center justify-center">
        <svg className="radar-spin h-9 w-9" viewBox="0 0 36 36" aria-hidden>
          <circle cx="18" cy="18" r="15" fill="none" stroke="#0284C7" strokeWidth="2" strokeDasharray="16 6 5 6" />
        </svg>
        <span className="absolute text-xs font-bold text-slate-900">{BRAND.mark}</span>
      </div>
      <div>
        <div className="text-lg font-bold leading-none tracking-wider text-slate-900">
          {BRAND.name} <span className="text-sky-600">{BRAND.accent}</span>
        </div>
        {sub && <div className="text-[10px] font-medium text-slate-500">{sub}</div>}
      </div>
    </div>
  )
}

/** 頂部：遙測條＋品牌列 */
export function HudHeader({ status = 'ONLINE', right, children }: { status?: string; right?: ReactNode; children?: ReactNode }) {
  return (
    <header className="sticky top-0 z-40 border-b-2 border-sky-600/40 bg-white/95 shadow-sm backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-slate-300 bg-slate-100 px-4 py-1 font-hud text-[11px]">
        <div className="flex items-center gap-2">
          <span className="chamfer-btn bg-sky-600 px-3 py-0.5 font-bold text-white">{BRAND.system}</span>
          <span className="font-bold tracking-widest text-sky-600">&gt;&gt;</span>
          <span className="hidden text-slate-600 sm:inline">{BRAND.tagline}</span>
        </div>
        <span className="flex items-center gap-1.5 font-bold text-emerald-700">
          <span className="h-1.5 w-1.5 animate-pulse bg-emerald-500" />
          {status}
        </span>
      </div>
      <div className="mx-auto flex max-w-[1480px] flex-wrap items-center justify-between gap-3 px-4 py-2">
        <Link href="/" aria-label="回首頁"><BrandMark /></Link>
        {children}
        {right ?? <div className="flex flex-wrap items-center gap-2"><BoardLabLink /><MeLink /></div>}
      </div>
    </header>
  )
}

/** 主面板：左上「SELECT 01」標籤＋標題列＋斜紋頁尾 */
export function HudPanel({ index, title, sub, action, footer, children, className }: {
  index: string; title: string; sub?: string; action?: ReactNode; footer?: ReactNode; children: ReactNode; className?: string
}) {
  return (
    <section className={cx('animate-hud flex flex-col overflow-hidden border-2 border-sky-600/35 bg-white/95 shadow-xl shadow-sky-900/10', className)}>
      <div className="flex items-stretch border-b-2 border-sky-600/30">
        <div className="select-badge flex w-16 shrink-0 flex-col justify-center bg-sky-600 px-3 py-2 text-white">
          <span className="font-hud text-[9px] font-bold tracking-widest opacity-80">SELECT</span>
          <span className="font-hud text-xl font-bold leading-none">{index}</span>
        </div>
        <div className="flex flex-1 flex-wrap items-center justify-between gap-2 px-4 py-2">
          <h2 className="font-hud text-sm font-bold tracking-wider text-slate-900 sm:text-base">
            {title}{sub && <span className="text-slate-500">{' // '}{sub}</span>}
          </h2>
          {action}
        </div>
      </div>
      <div className="flex-1 p-4">{children}</div>
      <div className="hud-hatch-bar flex items-center justify-between px-4 py-1.5 font-hud text-[10px] font-bold tracking-wider text-slate-600">
        {footer ?? <span>STUDYPLAN_HUD // EXAM ADAPTIVE ENGINE</span>}
      </div>
    </section>
  )
}

/** 小卡：左側色條 */
export function HudCard({ tone = 'sky', className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return <div className={cx('chamfer-card border border-l-4 border-slate-300 bg-white p-3', EDGE[tone], className)}>{children}</div>
}

/** 斜切按鈕 */
export function HudButton({ tone = 'sky', className, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: Tone }) {
  return (
    <button
      {...rest}
      className={cx('chamfer-btn px-4 py-1.5 text-xs font-bold disabled:cursor-not-allowed disabled:opacity-40', BTN[tone], className)}
    />
  )
}

/** 分段切換鈕（選中 = 藍底） */
export function Segment<T extends string | number>({ value, options, onChange }: {
  value: T | null; options: { value: T; label: string }[]; onChange: (v: T) => void
}) {
  return (
    <div className="inline-flex flex-wrap gap-1 border border-slate-300 bg-slate-100 p-1">
      {options.map(o => (
        <button
          key={String(o.value)}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx('px-3 py-1 text-xs font-bold transition', o.value === value ? 'bg-sky-600 text-white' : 'text-slate-600 hover:bg-white')}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** 進度條 */
export function Meter({ pct, tone }: { pct: number; tone?: Tone }) {
  const p = Math.max(0, Math.min(100, pct))
  return (
    <div className="h-1.5 w-full bg-slate-200">
      <div className={cx('h-full transition-[width] duration-500', BAR[tone ?? toneOf(p)])} style={{ width: `${p}%` }} />
    </div>
  )
}

/** 指令橫幅（橘色 DIRECTIVE） */
export function Directive({ label = 'DIRECTIVE', children, action }: { label?: string; children: ReactNode; action?: ReactNode }) {
  return (
    <div className="chamfer-card flex flex-wrap items-center justify-between gap-2 border border-l-4 border-orange-300 border-l-orange-600 bg-orange-50/80 px-3 py-2">
      <div className="flex items-center gap-2 text-xs">
        <span className="bg-orange-600 px-2 py-0.5 font-hud text-[10px] font-bold tracking-wider text-white">{label}</span>
        <span className="font-bold text-slate-800">{children}</span>
      </div>
      {action}
    </div>
  )
}

/** 區塊小標：英文代號 // 中文 */
export function HudLabel({ code, children, tone = 'sky' }: { code: string; children?: ReactNode; tone?: 'sky' | 'emerald' | 'violet' | 'orange' }) {
  const color = { sky: 'text-sky-700', emerald: 'text-emerald-700', violet: 'text-violet-700', orange: 'text-orange-700' }[tone]
  return <div className={cx('font-hud text-xs font-bold tracking-wider', color)}>{code}{children && <>{' // '}{children}</>}</div>
}

export const HudDivider = () => <div className="hud-divider" />
