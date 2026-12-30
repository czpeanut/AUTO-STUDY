'use client'

// 測試站：沂彥新舊立繪並排比較，按同一顆按鈕兩邊一起做
import { useRef, useState } from 'react'
import { Square, Volume2 } from 'lucide-react'
import type { Emotion } from '@/lib/board'
import { HudButton, HudPanel } from './hud'
import Teacher, { type TeacherHandle } from './teacher/Teacher'

const EMOTIONS: [Emotion, string][] = [['smile', '平常'], ['explain', '講解'], ['happy', '答對了'], ['surprised', '驚訝'], ['think', '思考'], ['shy', '害羞'], ['sad', '可惜']]
const LINE = '你看這裡，兩個角加起來剛好是一百八十度，所以剩下這個角，用減的就出來了。換你試試看，先想一想要減多少？'

export default function TeacherLab() {
  const oldT = useRef<TeacherHandle>(null), newT = useRef<TeacherHandle>(null)
  const [emo, setEmo] = useState<Emotion>('smile'), [talking, setTalking] = useState(false)
  const both = (f: (t: TeacherHandle) => void) => [oldT, newT].forEach(r => r.current && f(r.current))
  const pick = (e: Emotion) => { setEmo(e); both(t => t.setEmotion(e)) }
  const talk = async () => {
    if (talking) return
    setTalking(true); pick('explain')
    await Promise.all([oldT, newT].map(r => r.current?.say(LINE, null)))
    setTalking(false)
  }
  return (
    <HudPanel index="01" title="TEACHER" sub="沂彥立繪">
      <div className="grid grid-cols-2 gap-3">
        {([['舊版', oldT, false], ['新版', newT, true]] as const).map(([label, r, live]) => (
          <div key={label} className="relative h-[300px] overflow-hidden border-2 border-sky-600/40 bg-[radial-gradient(115%_88%_at_50%_30%,#273245,#151c29_60%,#090c14)] sm:h-[560px]">
            <div className="absolute left-1/2 top-[2%] aspect-[560/670] h-[112%] -translate-x-1/2">
              <Teacher ref={r} live={live} className="h-full w-full" />
            </div>
            <span className={`absolute left-2 top-2 px-2 py-0.5 text-xs font-bold text-white ${live ? 'bg-sky-600' : 'bg-slate-600'}`}>{label}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {EMOTIONS.map(([e, label]) => (
          <HudButton key={e} type="button" tone={emo === e ? 'sky' : 'slate'} onClick={() => pick(e)} className="min-h-11 !px-4 !text-sm">{label}</HudButton>
        ))}
        <HudButton type="button" tone="orange" disabled={talking} onClick={() => void talk()} className="flex min-h-11 items-center gap-1.5 !px-4 !text-sm">
          {talking ? <Square className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}{talking ? '說話中' : '說一段話'}
        </HudButton>
      </div>
    </HudPanel>
  )
}
