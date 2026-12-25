'use client'

// 人體、細胞、天氣、地形模型：構造由程式畫死，AI 只選模型、模式與要標的部位（目錄在 lib/board-models.ts）。
// 點部位看說明；流動用虛線動畫，跟著黑板暫停、減少動態時停止。
import { useId, useMemo, useState } from 'react'
import { Slider, useSweep } from '@/components/teacher/AnimatedDynamics'
import type { BoardOp } from '@/lib/board'
import { contourSegments, defaultMode, modelDef, modelParts, partId, terrain, TERRAIN_SPOTS, type ModelKind } from '@/lib/board-models'

type Pt = [number, number]
/** 標籤：at＝指到的位置、to＝字的位置（省略 at 就不畫引線） */
type Label = { to: Pt; at?: Pt; end?: 'start' | 'middle' | 'end' }
type Scene = { w: number; h: number; shapes: Partial<Record<string, React.ReactNode>>; labels: Record<string, Label>; back?: React.ReactNode; front?: React.ReactNode }

const RED = '#fb7185', BLUE = '#60a5fa', SKY = '#38bdf8', YEL = '#fcd34d', GRN = '#34d399', WHT = '#f1f5f9', DIM = '#94a3b8', EARTH = '#a16207'
const r1 = (n: number) => Math.round(n * 10) / 10

/** 會流動的箭頭線 */
function Flow({ d, c, w = 3, off }: { d: string; c: string; w?: number; off?: boolean }) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  return (
    <g opacity={off ? 0.15 : 1}>
      <defs><marker id={id} viewBox="0 0 10 10" refX={7} refY={5} markerWidth={3.6} markerHeight={3.6} orient="auto"><path d="M0,0 L10,5 L0,10 Z" fill={c} /></marker></defs>
      <path d={d} fill="none" stroke={c} strokeOpacity={0.28} strokeWidth={w + 2} />
      <path d={d} fill="none" stroke={c} strokeWidth={w} strokeDasharray="8 8" className="board-flow-dash" markerEnd={`url(#${id})`} />
    </g>
  )
}
const Rain = ({ xs, y0, y1, w = 1.8 }: { xs: number[]; y0: number; y1: number; w?: number }) => (
  <>{xs.map(x => <line key={x} x1={x} y1={y0} x2={x - 5} y2={y1} stroke={BLUE} strokeWidth={w} strokeDasharray="8 8" className="board-flow-dash" />)}</>
)
const Cloud = ({ x, y, s = 1, sx = 1 }: { x: number; y: number; s?: number; sx?: number }) => (
  <path transform={`translate(${x},${y}) scale(${s * sx},${s})`} d="M-34,12 C-48,12 -48,-6 -33,-7 C-31,-21 -11,-25 -4,-14 C6,-26 28,-18 26,-5 C42,-5 43,12 29,12 Z" fill="#cbd5e1" fillOpacity={0.88} />
)
const steps = (a: number, b: number, d: number) => Array.from({ length: Math.floor((b - a) / d) + 1 }, (_, i) => a + i * d)

function cell(mode: string): Scene {
  const plant = mode === 'plant'
  const mito = (x: number, y: number, rot: number) => (
    <g key={`${x}`} transform={`translate(${x},${y}) rotate(${rot})`}>
      <ellipse rx={17} ry={8.5} fill="#f97316" fillOpacity={0.4} stroke="#fb923c" strokeWidth={1.6} />
      <path d="M-11,-3 V3 M-5,-5 V2 M1,-2 V5 M7,-5 V2" stroke="#fb923c" strokeWidth={1.4} fill="none" />
    </g>
  )
  const chl = (x: number, y: number, rot: number) => (
    <g key={`${x}`} transform={`translate(${x},${y}) rotate(${rot})`}>
      <ellipse rx={18} ry={9.5} fill="#22c55e" fillOpacity={0.5} stroke="#4ade80" strokeWidth={1.6} />
      <path d="M-9,-3 h6 M-9,0 h6 M-9,3 h6 M3,-3 h6 M3,0 h6 M3,3 h6" stroke="#bbf7d0" strokeWidth={1.3} />
    </g>
  )
  const nucleus = (x: number, y: number) => <><circle cx={x} cy={y} r={27} fill="#a78bfa" fillOpacity={0.35} stroke="#c4b5fd" strokeWidth={2} /><circle cx={x + 5} cy={y - 4} r={8} fill="#a78bfa" /></>
  return plant ? {
    w: 400, h: 280,
    shapes: {
      wall: <path fillRule="evenodd" d="M88,30 H312 V250 H88 Z M99,41 V239 H301 V41 Z" fill={GRN} fillOpacity={0.6} stroke={GRN} strokeWidth={1.4} />,
      membrane: <rect x={102} y={44} width={196} height={192} fill="none" stroke={YEL} strokeWidth={2.4} />,
      cytoplasm: <rect x={104} y={46} width={192} height={188} fill={SKY} fillOpacity={0.1} />,
      vacuole: <path d="M160,88 C200,66 272,82 278,128 C284,184 262,216 212,214 C166,214 142,190 144,148 C145,118 146,98 160,88 Z" fill={BLUE} fillOpacity={0.28} stroke={BLUE} strokeWidth={2} />,
      nucleus: nucleus(134, 78),
      mito: <>{mito(125, 205, 60)}{mito(240, 62, 5)}</>,
      chloro: <>{chl(190, 62, 0)}{chl(124, 150, 85)}{chl(186, 224, 4)}{chl(284, 196, -80)}</>,
    },
    labels: {
      wall: { to: [348, 44], at: [308, 48] }, membrane: { to: [348, 88], at: [298, 92] }, cytoplasm: { to: [348, 216], at: [276, 226] }, vacuole: { to: [212, 152], end: 'middle' },
      nucleus: { to: [70, 74], at: [112, 78], end: 'end' }, mito: { to: [70, 210], at: [116, 206], end: 'end' }, chloro: { to: [70, 150], at: [114, 150], end: 'end' },
    },
  } : {
    w: 400, h: 280,
    shapes: {
      membrane: <path d="M200,34 C268,28 316,76 312,138 C310,206 262,246 198,244 C130,244 86,200 88,138 C90,80 136,38 200,34 Z" fill="none" stroke={YEL} strokeWidth={3} />,
      cytoplasm: <path d="M200,34 C268,28 316,76 312,138 C310,206 262,246 198,244 C130,244 86,200 88,138 C90,80 136,38 200,34 Z" fill={SKY} fillOpacity={0.12} />,
      nucleus: nucleus(196, 136),
      mito: <>{mito(136, 106, -30)}{mito(258, 178, 35)}{mito(158, 206, 10)}</>,
      vacuole: <><circle cx={256} cy={92} r={12} fill={BLUE} fillOpacity={0.35} stroke={BLUE} strokeWidth={1.8} /><circle cx={128} cy={166} r={8} fill={BLUE} fillOpacity={0.35} stroke={BLUE} strokeWidth={1.8} /></>,
    },
    labels: {
      membrane: { to: [342, 64], at: [294, 76] }, vacuole: { to: [342, 104], at: [269, 94] }, mito: { to: [342, 190], at: [276, 184] },
      nucleus: { to: [60, 136], at: [168, 136], end: 'end' }, cytoplasm: { to: [60, 210], at: [118, 196], end: 'end' },
    },
  }
}

function heart(mode: string): Scene {
  const noP = mode === 'systemic', noS = mode === 'pulmonary'
  const box = (x: number, y: number, w: number, h: number, c: string, sw: number) => <rect x={x} y={y} width={w} height={h} fill={c} fillOpacity={0.28} stroke={c} strokeWidth={sw} />
  return {
    w: 400, h: 330,
    shapes: {
      lungs: <><ellipse cx={168} cy={34} rx={36} ry={22} fill="#f9a8d4" fillOpacity={0.3} stroke="#f9a8d4" strokeWidth={1.6} /><ellipse cx={246} cy={34} rx={36} ry={22} fill="#f9a8d4" fillOpacity={0.3} stroke="#f9a8d4" strokeWidth={1.6} /></>,
      body: <rect x={130} y={284} width={150} height={34} fill={WHT} fillOpacity={0.12} stroke={WHT} strokeWidth={1.4} />,
      ra: box(120, 128, 54, 42, BLUE, 2.4), rv: box(120, 176, 74, 54, BLUE, 3.4), la: box(238, 128, 54, 42, RED, 2.4), lv: box(218, 176, 74, 54, RED, 7),
      pa: <Flow d="M186,186 V74 Q186,62 178,58" c={BLUE} off={noP} />,
      pv: <Flow d="M264,58 V138" c={RED} off={noP} />,
      aorta: <Flow d="M226,186 V112 Q226,98 240,98 H322 Q336,98 336,112 V287 Q336,301 322,301 H286" c={RED} off={noS} />,
      vena: <Flow d="M126,301 H86 Q72,301 72,287 V163 Q72,149 86,149 H122" c={BLUE} off={noS} />,
    },
    labels: {
      lungs: { to: [207, 38], end: 'middle' }, body: { to: [205, 305], end: 'middle' }, ra: { to: [147, 153], end: 'middle' }, rv: { to: [154, 212], end: 'middle' }, la: { to: [262, 157], end: 'middle' }, lv: { to: [257, 212], end: 'middle' },
      pa: { to: [178, 100], end: 'end' }, pv: { to: [271, 86] }, aorta: { to: [343, 200] }, vena: { to: [65, 220], end: 'end' },
    },
    front: (
      <g fontSize={10}>
        <text x={8} y={16} fill={RED}>紅：充氧血</text><text x={8} y={31} fill={BLUE}>藍：缺氧血</text>
        <text x={392} y={16} fill={DIM} textAnchor="end">左右＝身體的左右</text>
      </g>
    ),
  }
}

/** 半身輪廓（正面） */
const Body = () => (
  <path d="M176,82 C160,74 154,52 160,32 C166,10 214,10 220,32 C226,52 220,74 204,82 L205,96 C232,102 262,106 270,128 L276,200 M256,150 C254,190 252,216 256,250 L262,322 M176,82 L175,96 C148,102 118,106 110,128 L104,200 M124,150 C126,190 128,216 124,250 L118,322" fill="none" stroke={DIM} strokeOpacity={0.7} strokeWidth={2} />
)

function digest(): Scene {
  return {
    w: 400, h: 330, back: <Body />,
    shapes: {
      mouth: <ellipse cx={190} cy={60} rx={12} ry={5} fill={RED} fillOpacity={0.5} stroke={RED} strokeWidth={1.6} />,
      esoph: <path d="M186,66 V140 M194,66 V138" stroke="#fda4af" strokeWidth={2} fill="none" />,
      liver: <path d="M134,142 C150,130 184,134 196,142 C186,160 160,164 146,178 C132,176 130,156 134,142 Z" fill="#b45309" fillOpacity={0.55} stroke="#f59e0b" strokeWidth={1.6} />,
      gall: <ellipse cx={164} cy={175} rx={5.5} ry={9} fill="#84cc16" fillOpacity={0.7} stroke="#a3e635" strokeWidth={1.4} />,
      stomach: <path d="M188,140 C198,130 208,144 222,140 C240,140 244,164 232,180 C220,196 196,194 180,190 C182,182 200,182 204,170 C206,160 192,154 188,140 Z" fill={RED} fillOpacity={0.4} stroke={RED} strokeWidth={2} />,
      pancreas: <path d="M180,202 C196,196 214,200 236,192 C240,200 220,212 200,212 C188,214 178,210 180,202 Z" fill={YEL} fillOpacity={0.55} stroke={YEL} strokeWidth={1.4} />,
      small: <path d="M178,192 C166,194 164,214 180,220 H208 C220,222 220,234 208,234 H172 C160,236 160,248 172,248 H208 C220,250 220,262 208,262 H172 C160,264 160,272 160,272 L148,274" fill="none" stroke="#fdba74" strokeWidth={9} strokeOpacity={0.75} strokeLinejoin="round" />,
      large: <path d="M142,282 V222 Q142,212 152,215 Q190,226 226,213 Q240,208 240,222 V268 Q240,284 222,284 H202 Q191,284 191,298 V304" fill="none" stroke="#c084fc" strokeWidth={11} strokeOpacity={0.6} strokeLinejoin="round" />,
      anus: <circle cx={191} cy={313} r={4.5} fill="#c084fc" />,
    },
    labels: {
      mouth: { to: [290, 58], at: [203, 60] }, esoph: { to: [290, 98], at: [196, 104] }, stomach: { to: [300, 158], at: [236, 160] }, pancreas: { to: [300, 192], at: [234, 196] }, large: { to: [300, 246], at: [245, 246] }, anus: { to: [300, 314], at: [198, 313] },
      liver: { to: [84, 152], at: [136, 152], end: 'end' }, gall: { to: [84, 182], at: [158, 176], end: 'end' }, small: { to: [84, 244], at: [168, 241], end: 'end' },
    },
    front: <path d="M190,62 V142 C196,158 216,160 214,176 C206,188 190,188 178,192 C166,194 164,214 180,220 H208 C220,222 220,234 208,234 H172 C160,236 160,248 172,248 H208 C220,250 220,262 208,262 H172 C160,264 160,272 160,272 L142,276 V222 Q142,212 152,215 Q190,226 226,213 Q240,208 240,222 V268 Q240,284 222,284 H202 Q191,284 191,298 V310" fill="none" stroke={WHT} strokeWidth={1.8} strokeDasharray="8 8" className="board-flow-dash" pointerEvents="none" />,
  }
}

function breath(t: number): Scene {
  const inhale = t >= 0.5
  const dy = 238 - 18 * (1 - t), flat = 224 + 28 * t   // 橫膈邊緣固定、中央下降
  const sx = 0.86 + 0.1 * t, sy = 1 + 0.26 * t
  const lung = (m: 1 | -1) => (
    <path transform={`translate(190,116) scale(${r1(m * sx * 100) / 100},${sy})`} d="M10,14 C16,-10 44,-8 54,22 C62,48 62,74 58,92 C44,84 26,84 12,94 C8,66 8,40 10,14 Z" fill="#f9a8d4" fillOpacity={0.4} stroke="#f9a8d4" strokeWidth={1.8} />
  )
  const rib = (y: number) => [1, -1].map(m => <path key={`${y}${m}`} d={`M${190 + m * 8},${y} Q${r1(190 + m * (48 + 6 * t))},${r1(y - 6 - 8 * t)} ${r1(190 + m * (57 + 6 * t))},${r1(y + 26 - 13 * t)}`} fill="none" stroke={WHT} strokeOpacity={0.55} strokeWidth={4} />)
  return {
    w: 400, h: 310, back: <Body />,
    shapes: {
      lung: <>{lung(1)}{lung(-1)}</>,
      rib: <>{[118, 146, 174, 200].map(rib)}</>,
      trachea: <path d="M185,72 V116 L168,136 M195,72 V116 L212,136 M185,82 h10 M185,92 h10 M185,102 h10" fill="none" stroke={SKY} strokeWidth={2.2} />,
      diaphragm: <path d={`M126,256 C138,${r1(dy)} 156,${r1(flat - 8)} 190,${r1(flat - 8)} C224,${r1(flat - 8)} 242,${r1(dy)} 254,256`} fill="none" stroke={RED} strokeWidth={5} />,
    },
    labels: {
      trachea: { to: [300, 88], at: [198, 94] }, rib: { to: [310, 128], at: [244, 136] }, lung: { to: [310, 176], at: [238, 176] }, diaphragm: { to: [310, 250], at: [226, r1(flat - 6)] },
    },
    front: (
      <>
        <Flow d={inhale ? 'M190,46 V108' : 'M190,108 V46'} c={YEL} w={2.4} />
        <text x={12} y={24} fill={YEL} fontSize={16} fontWeight={700}>{inhale ? '吸氣' : '呼氣'}</text>
        <text x={12} y={44} fill={WHT} fontSize={11}>{inhale ? '胸腔變大' : '胸腔變小'}</text>
        <text x={12} y={60} fill={WHT} fontSize={11}>{inhale ? '肺內壓力變小' : '肺內壓力變大'}</text>
        <text x={12} y={76} fill={WHT} fontSize={11}>{inhale ? '空氣進入肺' : '空氣排出去'}</text>
      </>
    ),
  }
}

function reflex(): Scene {
  return {
    w: 400, h: 270,
    back: <path d="M22,214 H70 M30,206 q5,-8 0,-15 M44,206 q5,-8 0,-15 M58,206 q5,-8 0,-15" stroke={RED} strokeWidth={2.4} fill="none" />,
    shapes: {
      receptor: <path d="M20,178 C30,166 66,164 92,168 C104,170 104,184 92,186 H28 C18,186 16,182 20,178 Z" fill="#fdba74" fillOpacity={0.6} stroke="#fdba74" strokeWidth={1.8} />,
      effector: <path d="M112,220 C132,204 172,204 192,220 C172,238 132,238 112,220 Z M124,220 H180 M130,214 H174 M130,226 H174" fill={RED} fillOpacity={0.35} stroke={RED} strokeWidth={1.8} />,
      cord: <><ellipse cx={318} cy={184} rx={48} ry={36} fill={WHT} fillOpacity={0.16} stroke={WHT} strokeWidth={2} /><path d="M296,164 Q314,178 318,180 Q322,178 340,164 Q334,184 342,204 Q326,196 318,192 Q310,196 294,204 Q302,184 296,164 Z" fill={DIM} fillOpacity={0.6} /></>,
      sensory: <Flow d="M94,176 C160,130 224,132 268,160 Q286,170 300,170" c={BLUE} />,
      motor: <Flow d="M298,198 C270,226 236,224 196,220" c={GRN} />,
      brain: <><path d="M276,58 C270,36 290,20 312,24 C332,12 360,24 358,44 C370,56 356,72 340,70 C326,80 284,78 276,58 Z" fill="#f9a8d4" fillOpacity={0.35} stroke="#f9a8d4" strokeWidth={1.8} /><path d="M318,176 V82" stroke={DIM} strokeWidth={2} strokeDasharray="4 5" fill="none" /></>,
    },
    labels: {
      receptor: { to: [58, 156], end: 'middle' }, sensory: { to: [176, 128], end: 'middle' }, cord: { to: [318, 240], end: 'middle' }, motor: { to: [250, 246], end: 'middle' }, effector: { to: [152, 256], end: 'middle' }, brain: { to: [317, 50], end: 'middle' },
    },
    front: <text x={326} y={112} fill={DIM} fontSize={10}>再傳到大腦</text>,
  }
}

function voluntary(): Scene {
  return {
    w: 400, h: 280,
    shapes: {
      receptor: <><path d="M20,64 Q56,30 92,64 Q56,98 20,64 Z" fill={WHT} fillOpacity={0.16} stroke="#fdba74" strokeWidth={2} /><circle cx={56} cy={64} r={15} fill={SKY} fillOpacity={0.5} stroke={SKY} strokeWidth={1.6} /><circle cx={56} cy={64} r={6} fill="#0e201d" /></>,
      sensory: <Flow d="M96,64 H252" c={BLUE} />,
      brain: <path d="M264,72 C258,46 280,26 306,32 C330,16 364,32 360,56 C374,70 358,92 338,88 C322,100 272,98 264,72 Z" fill="#f9a8d4" fillOpacity={0.35} stroke="#f9a8d4" strokeWidth={1.8} />,
      cord: <><rect x={303} y={100} width={22} height={128} fill={WHT} fillOpacity={0.16} stroke={WHT} strokeWidth={1.8} /><Flow d="M314,98 V196" c={GRN} /></>,
      motor: <Flow d="M314,210 H176" c={GRN} />,
      effector: <path d="M56,210 C82,188 144,188 170,210 C144,232 82,232 56,210 Z M70,210 H156 M78,203 H148 M78,217 H148" fill={RED} fillOpacity={0.35} stroke={RED} strokeWidth={1.8} />,
    },
    labels: {
      receptor: { to: [56, 112], end: 'middle' }, sensory: { to: [172, 52], end: 'middle' }, brain: { to: [312, 66], end: 'middle' },
      cord: { to: [334, 164] }, motor: { to: [242, 236], end: 'middle' }, effector: { to: [112, 250], end: 'middle' },
    },
    front: <text x={334} y={116} fill={DIM} fontSize={10}>判斷、下命令</text>,
  }
}

const Ground = ({ y, w }: { y: number; w: number }) => <rect x={0} y={y} width={w} height={22} fill={EARTH} fillOpacity={0.55} />

function front(mode: string): Scene {
  const cold = mode !== 'warm'
  return cold ? {
    w: 400, h: 250, back: <Ground y={210} w={400} />,
    shapes: {
      warm: <><path d="M222,210 C216,150 180,96 110,70 V20 H400 V210 Z" fill={RED} fillOpacity={0.12} /><Flow d="M388,192 H266 C240,186 236,150 222,118 C212,96 196,78 176,62" c={RED} /></>,
      cold: <><path d="M0,210 V70 H110 C180,96 216,150 222,210 Z" fill={BLUE} fillOpacity={0.3} /><Flow d="M24,186 H188" c={BLUE} w={4} /></>,
      surface: <path d="M222,210 C216,150 180,96 110,70" fill="none" stroke={YEL} strokeWidth={3} />,
      cloud: <><Cloud x={196} y={76} s={1.1} /><Cloud x={194} y={44} s={0.9} /></>,
      rain: <Rain xs={steps(170, 218, 9)} y0={94} y1={204} w={2.2} />,
    },
    labels: { cold: { to: [70, 140], end: 'middle' }, warm: { to: [330, 120], end: 'middle' }, surface: { to: [86, 58], at: [128, 77], end: 'end' }, cloud: { to: [292, 50], at: [226, 52] }, rain: { to: [292, 162], at: [219, 172] } },
  } : {
    w: 400, h: 250, back: <Ground y={210} w={400} />,
    shapes: {
      cold: <><path d="M110,210 C190,184 300,122 400,92 V210 Z" fill={BLUE} fillOpacity={0.3} /><Flow d="M270,192 H376" c={BLUE} /></>,
      warm: <><path d="M0,210 V20 H400 V92 C300,122 190,184 110,210 Z" fill={RED} fillOpacity={0.12} /><Flow d="M16,188 H104 C180,170 280,108 380,78" c={RED} w={4} /></>,
      surface: <path d="M110,210 C190,184 300,122 400,92" fill="none" stroke={YEL} strokeWidth={3} />,
      cloud: <><Cloud x={214} y={112} s={0.8} sx={1.7} /><Cloud x={284} y={80} s={0.75} sx={1.8} /><Cloud x={352} y={50} s={0.6} sx={1.7} /></>,
      rain: <Rain xs={steps(168, 312, 16)} y0={132} y1={204} w={1.3} />,
    },
    labels: { cold: { to: [350, 160], end: 'middle' }, warm: { to: [70, 120], end: 'middle' }, surface: { to: [128, 178], at: [150, 197], end: 'end' }, cloud: { to: [180, 64], at: [240, 74], end: 'end' }, rain: { to: [214, 226], end: 'middle' } },
  }
}

function orographic(): Scene {
  return {
    w: 400, h: 260,
    back: <><rect x={0} y={214} width={86} height={22} fill={BLUE} fillOpacity={0.5} /><path d="M86,236 V214 C140,206 168,96 208,72 C248,96 276,206 330,214 H400 V236 Z" fill={EARTH} fillOpacity={0.55} stroke="#ca8a04" strokeWidth={1.6} /></>,
    shapes: {
      windward: <path d="M100,212 C146,200 170,98 208,72" fill="none" stroke={GRN} strokeWidth={6} strokeOpacity={0.85} />,
      leeward: <path d="M208,72 C248,98 272,200 318,213" fill="none" stroke={YEL} strokeWidth={6} strokeOpacity={0.85} />,
      moist: <Flow d="M10,186 H92 C132,176 152,86 200,48" c={SKY} w={3.6} />,
      cloud: <><Cloud x={148} y={56} s={1.1} /><Rain xs={steps(124, 164, 10)} y0={72} y1={128} /></>,
      foehn: <Flow d="M216,48 C262,86 282,178 326,190 H390" c={RED} w={3.6} />,
    },
    labels: { moist: { to: [44, 172], end: 'middle' }, cloud: { to: [100, 44], end: 'end' }, windward: { to: [180, 228], end: 'middle' }, leeward: { to: [258, 228], end: 'middle' }, foehn: { to: [320, 132] } },
    front: <><text x={44} y={250} fill={DIM} fontSize={10} textAnchor="middle">海</text><text x={352} y={206} fill={RED} fontSize={11} textAnchor="middle">乾、熱</text><text x={44} y={208} fill={SKY} fontSize={11} textAnchor="middle">溼</text></>,
  }
}

function breeze(mode: string): Scene {
  const day = mode !== 'night'
  // 海在左、陸在右；白天陸地上升，夜晚海面上升
  const L = 104, R = 296, T = 66, B = 184
  const up = day ? R : L, down = day ? L : R, dir = Math.sign(up - down)
  return {
    w: 400, h: 260,
    back: <>{day ? <circle cx={200} cy={26} r={13} fill={YEL} /> : <path d="M206,12 A14,14 0 1,0 212,36 A11,11 0 1,1 206,12 Z" fill={YEL} />}</>,
    shapes: {
      sea: <path d="M0,206 q10,-6 20,0 t20,0 t20,0 t20,0 t20,0 t20,0 t20,0 t20,0 t20,0 t20,0 V246 H0 Z" fill={BLUE} fillOpacity={0.5} />,
      land: <path d="M200,206 Q220,198 240,198 H400 V246 H200 Z" fill={EARTH} fillOpacity={0.7} />,
      wind: <Flow d={`M${down},${B} H${up - dir * 14}`} c={YEL} w={4.4} />,
      rise: <Flow d={`M${up},${B - 10} V${T + 12}`} c={RED} w={3.6} />,
      sink: <><Flow d={`M${up},${T} H${down + dir * 14}`} c={DIM} w={2.4} /><Flow d={`M${down},${T + 10} V${B - 14}`} c={BLUE} w={3.6} /></>,
    },
    labels: {
      sea: { to: [90, 234], end: 'middle' }, land: { to: [310, 228], end: 'middle' }, wind: { to: [200, 172], end: 'middle' },
      rise: day ? { to: [308, 124] } : { to: [92, 124], end: 'end' }, sink: day ? { to: [92, 124], end: 'end' } : { to: [308, 124] },
    },
    front: (
      <g fontSize={11} fontWeight={700} textAnchor="middle">
        <text x={200} y={122} fill={YEL} fontSize={16}>{day ? '海風' : '陸風'}</text>
        <text x={up} y={52} fill={RED}>較熱・地面氣壓低</text><text x={down} y={52} fill={BLUE}>較冷・地面氣壓高</text>
      </g>
    ),
  }
}

/** 螺旋線；dirCw＝畫面上順時針，out＝向外 */
export function spiral(cx: number, cy: number, a0: number, cw: boolean, out: boolean): string {
  return Array.from({ length: 25 }, (_, i) => {
    const t = i / 24, r = out ? 18 + 54 * t : 72 - 54 * t, a = a0 + (cw ? 1 : -1) * t * 2.1
    return `${i ? 'L' : 'M'}${r1(cx + r * Math.cos(a))},${r1(cy + r * Math.sin(a))}`
  }).join(' ')
}
function pressure(mode: string): Scene {
  const low = mode !== 'high', c = low ? RED : BLUE, cx = 104, cy = 128
  return {
    w: 400, h: 250,
    back: <><g fill="none" stroke={DIM} strokeOpacity={0.5} strokeWidth={1.2}><circle cx={cx} cy={cy} r={32} /><circle cx={cx} cy={cy} r={56} /><circle cx={cx} cy={cy} r={80} /></g><g transform="translate(212,0)"><rect x={0} y={206} width={188} height={14} fill={EARTH} fillOpacity={0.55} /></g></>,
    shapes: {
      center: <><circle cx={cx} cy={cy} r={13} fill={c} fillOpacity={0.35} stroke={c} strokeWidth={2} /><text x={cx} y={cy + 5} fill={WHT} fontSize={14} fontWeight={700} textAnchor="middle">{low ? 'L' : 'H'}</text></>,
      spiral: <>{[0, 1, 2, 3].map(i => <Flow key={i} d={spiral(cx, cy, (i * Math.PI) / 2, !low, !low)} c={YEL} w={2.6} />)}</>,
      vertical: low
        ? <><Flow d="M226,192 H284 Q300,192 300,176 V104" c={c} /><Flow d="M386,192 H328 Q312,192 312,176 V104" c={c} /></>
        : <><Flow d="M300,84 V176 Q300,192 284,192 H230" c={c} /><Flow d="M312,84 V176 Q312,192 328,192 H382" c={c} /></>,
      sky: low ? <><Cloud x={306} y={72} s={1.3} /><Rain xs={[262, 274, 338, 350]} y0={92} y1={150} /></> : <circle cx={306} cy={54} r={16} fill={YEL} />,
    },
    labels: { center: { to: [172, 226], at: [cx + 9, cy + 11], end: 'middle' }, spiral: { to: [62, 232], end: 'middle' }, vertical: { to: [322, 174] }, sky: { to: [360, 40] } },
    front: <g fontSize={11} fill={DIM} textAnchor="middle"><text x={cx} y={20}>從上面看</text><text x={306} y={20}>從旁邊看</text><text x={cx} y={36} fill={YEL} fontWeight={700}>{low ? '逆時針吹入' : '順時針吹出'}</text></g>,
  }
}

function plate(mode: string): Scene {
  const mantle = <rect x={0} y={130} width={400} height={120} fill="#f97316" fillOpacity={0.16} />
  const seaBox = (x: number, w: number) => <rect x={x} y={84} width={w} height={26} fill={BLUE} fillOpacity={0.35} />
  if (mode === 'transform') return {
    w: 400, h: 250,
    back: <><path d="M20,60 H380 V124 H20 Z" fill={GRN} fillOpacity={0.25} stroke={GRN} strokeWidth={1.4} /><path d="M20,130 H380 V194 H20 Z" fill={YEL} fillOpacity={0.2} stroke={YEL} strokeWidth={1.4} /><Flow d="M250,92 H110" c={GRN} w={4} /><Flow d="M150,162 H290" c={YEL} w={4} /></>,
    shapes: { fault: <><path d="M20,127 H380" stroke={RED} strokeWidth={5} />{[90, 200, 310].map(x => <circle key={x} cx={x} cy={127} r={8} fill="none" stroke={RED} strokeWidth={1.8} />)}</> },
    labels: { fault: { to: [200, 224], at: [200, 137], end: 'middle' } },
    front: <text x={200} y={34} fill={DIM} fontSize={11} textAnchor="middle">從上面看：兩塊水平錯開</text>,
  }
  if (mode === 'diverge') return {
    w: 400, h: 250,
    back: <>{mantle}{seaBox(0, 400)}<path d="M0,110 H150 L188,92 L194,130 L160,140 H0 Z" fill={DIM} fillOpacity={0.65} stroke={WHT} strokeWidth={1.2} /><path d="M400,110 H250 L212,92 L206,130 L240,140 H400 Z" fill={DIM} fillOpacity={0.65} stroke={WHT} strokeWidth={1.2} /><Flow d="M140,125 H40" c={YEL} w={4} /><Flow d="M260,125 H360" c={YEL} w={4} /></>,
    shapes: { ridge: <path d="M150,110 L188,92 L200,102 L212,92 L250,110" fill="none" stroke={RED} strokeWidth={4} />, magma: <Flow d="M200,236 V112" c={RED} w={7} /> },
    labels: { ridge: { to: [200, 62], at: [200, 96], end: 'middle' }, magma: { to: [214, 204] } },
    front: <text x={8} y={78} fill={BLUE} fontSize={11}>海洋</text>,
  }
  if (mode === 'collide') return {
    w: 400, h: 250,
    back: <>{mantle}<path d="M0,96 H120 L200,78 V186 L130,160 H0 Z" fill={GRN} fillOpacity={0.35} stroke={GRN} strokeWidth={1.4} /><path d="M400,96 H280 L200,78 V186 L270,160 H400 Z" fill={YEL} fillOpacity={0.28} stroke={YEL} strokeWidth={1.4} /><Flow d="M20,130 H120" c={GRN} w={4} /><Flow d="M380,130 H280" c={YEL} w={4} /></>,
    shapes: { mountain: <><path d="M120,96 L150,66 L168,78 L198,34 L222,70 L242,58 L280,96 Z" fill={EARTH} fillOpacity={0.85} stroke={WHT} strokeWidth={1.6} /><path d="M146,86 q13,-16 27,0 t27,0 t27,0 t27,0" fill="none" stroke={YEL} strokeWidth={1.6} /></> },
    labels: { mountain: { to: [262, 42], at: [210, 50] } },
    front: <g fontSize={11} fill={DIM}><text x={10} y={88}>大陸板塊</text><text x={390} y={88} textAnchor="end">大陸板塊</text></g>,
  }
  return {
    w: 400, h: 250,
    back: <>{mantle}{seaBox(0, 196)}<path d="M400,90 H262 L196,108 L214,150 H400 Z" fill={GRN} fillOpacity={0.35} stroke={GRN} strokeWidth={1.4} /><Flow d="M20,120 H130" c={YEL} w={4} /></>,
    shapes: {
      slab: <><path d="M0,110 H172 C196,114 216,152 262,232 L240,244 C204,184 180,138 164,132 H0 Z" fill={DIM} fillOpacity={0.6} stroke={WHT} strokeWidth={1.3} /><Flow d="M176,122 C200,136 218,172 248,226" c={YEL} w={3} />{[[205, 142], [222, 170], [240, 200]].map(([x, y]) => <path key={x} d={`M${x + 10},${y - 5} l4,8 l8,-4 l-4,8 l6,6`} fill="none" stroke={RED} strokeWidth={1.8} />)}</>,
      trench: <path d="M166,110 L186,126 L198,108" fill={BLUE} fillOpacity={0.6} stroke={SKY} strokeWidth={2.4} />,
      volcano: <><path d="M282,90 L302,54 H314 L334,90 Z" fill={EARTH} stroke={RED} strokeWidth={1.8} /><Flow d="M274,206 C290,170 308,130 308,58" c={RED} w={4} /></>,
    },
    labels: { trench: { to: [150, 62], at: [184, 116], end: 'middle' }, slab: { to: [150, 212], at: [224, 200], end: 'end' }, volcano: { to: [344, 60], at: [318, 62] } },
    front: <g fontSize={11} fill={DIM}><text x={8} y={78} fill={BLUE}>海洋</text><text x={8} y={148}>海洋板塊</text><text x={392} y={142} textAnchor="end">大陸板塊</text></g>,
  }
}

const LEVELS = [100, 200, 300, 400, 500]
const LV_COLOR = ['#4ade80', '#a3e635', '#fde047', '#fdba74', '#fb7185']
function contour(t: number, lines: string[]): Scene {
  const sx = (x: number) => r1(200 + x * 60), sy = (y: number) => r1(112 - y * 38)
  // 剖面線從南拖到北
  const cut = -2 + 3.4 * t
  const base = 318, hy = (h: number) => r1(base - h * 0.15)
  const prof = steps(0, 100, 1).map(i => { const x = -3 + 0.06 * i; return `${sx(x)},${hy(terrain(x, cut))}` })
  const spot = (id: string): Pt => [sx(TERRAIN_SPOTS[id][0]), sy(TERRAIN_SPOTS[id][1])]
  const dot = (id: string, c: string) => <circle cx={spot(id)[0]} cy={spot(id)[1]} r={5} fill={c} stroke="#0e201d" strokeWidth={1.4} />
  return {
    w: 400, h: 342,
    back: <>
      <rect x={20} y={-2} width={360} height={228} fill="none" stroke={DIM} strokeOpacity={0.4} />
      {lines.map((d, i) => <path key={i} d={d} fill="none" stroke={LV_COLOR[i]} strokeWidth={i % 2 ? 1.8 : 1.3} />)}
      <line x1={20} x2={380} y1={sy(cut)} y2={sy(cut)} stroke={YEL} strokeWidth={1.8} strokeDasharray="6 4" />
      <text x={24} y={sy(cut) - 4} fill={YEL} fontSize={11} fontWeight={700}>A</text><text x={376} y={sy(cut) - 4} fill={YEL} fontSize={11} fontWeight={700} textAnchor="end">B</text>
      {LEVELS.map((h, i) => <g key={h}><line x1={20} x2={380} y1={hy(h)} y2={hy(h)} stroke={LV_COLOR[i]} strokeOpacity={0.35} /><text x={17} y={hy(h) + 3} fill={LV_COLOR[i]} fontSize={8.5} textAnchor="end">{h}</text></g>)}
      <polygon points={`20,${base} ${prof.join(' ')} 380,${base}`} fill={EARTH} fillOpacity={0.55} stroke={YEL} strokeWidth={2} />
      <text x={200} y={base + 16} fill={DIM} fontSize={10} textAnchor="middle">A–B 剖面（高度：公尺）</text>
    </>,
    shapes: {
      peak: <path d={`M${spot('peak')[0]},${spot('peak')[1] - 7} l7,12 h-14 Z`} fill={RED} />,
      saddle: dot('saddle', SKY), ridge: dot('ridge', YEL), valley: dot('valley', BLUE), steep: dot('steep', GRN),
    },
    labels: { peak: { to: [128, 74], end: 'middle' }, saddle: { to: [210, 60], at: [210, 95], end: 'middle' }, ridge: { to: [58, 196], at: [88, 162], end: 'middle' }, valley: { to: [152, 206], at: [131, 162], end: 'middle' }, steep: { to: [350, 50], at: [334, 80], end: 'middle' } },
  }
}

function river(): Scene {
  const course = 'M58,30 C70,60 84,70 98,92 C108,108 118,116 132,122 C164,132 160,188 192,188 C228,188 214,118 250,118 C286,118 270,192 306,196 C322,198 332,204 340,210'
  return {
    w: 400, h: 270,
    back: <>
      <path d="M0,130 L26,70 L44,96 L74,24 L104,78 L124,44 L160,112 L130,130 Z" fill={EARTH} fillOpacity={0.4} stroke="#ca8a04" strokeWidth={1.3} />
      <path d="M400,160 C360,170 336,196 330,226 C328,246 340,262 352,270 H400 Z" fill={BLUE} fillOpacity={0.4} />
      <path d={course} fill="none" stroke={SKY} strokeOpacity={0.45} strokeWidth={9} />
      <path d={course} fill="none" stroke={WHT} strokeWidth={2} strokeDasharray="8 8" className="board-flow-dash" />
    </>,
    shapes: {
      gorge: <path d="M44,34 L62,66 L84,48 M58,58 L78,90 L104,68" fill="none" stroke={RED} strokeWidth={3} />,
      fan: <path d="M112,110 L176,116 A62,62 0 0,1 124,176 Z" fill={YEL} fillOpacity={0.28} stroke={YEL} strokeWidth={1.4} />,
      cut: <path d="M170,190 Q192,206 214,190 M228,116 Q250,102 272,116" fill="none" stroke={RED} strokeWidth={5} />,
      bar: <path d="M180,178 Q192,186 204,176 Q192,164 180,178 Z M238,130 Q250,122 262,132 Q250,144 238,130 Z" fill={YEL} fillOpacity={0.85} />,
      oxbow: <path d="M228,222 C214,250 262,256 256,226" fill="none" stroke={SKY} strokeWidth={8} strokeOpacity={0.8} />,
      delta: <><path d="M326,200 L372,196 Q382,222 352,246 Z" fill={YEL} fillOpacity={0.5} stroke={YEL} strokeWidth={1.4} /><path d="M334,206 L370,204 M336,209 L368,226 M334,210 L352,238" stroke={SKY} strokeWidth={3} /></>,
    },
    labels: { gorge: { to: [124, 28], at: [84, 48] }, fan: { to: [104, 186], at: [132, 160], end: 'end' }, cut: { to: [270, 84], at: [258, 108] }, bar: { to: [196, 152], at: [193, 170], end: 'middle' }, oxbow: { to: [208, 250], at: [226, 238], end: 'end' }, delta: { to: [350, 184], end: 'middle' } },
    front: <g fontSize={11} fill={DIM} textAnchor="middle"><text x={28} y={152}>上游</text><text x={174} y={96}>中游</text><text x={296} y={222}>下游</text><text x={384} y={262}>海</text></g>,
  }
}

const SCENES: Record<Exclude<ModelKind, 'breath' | 'contour'>, (mode: string) => Scene> = { cell, heart, digest, reflex, voluntary, front, orographic, breeze, pressure, plate, river }

export function AnimatedModel({ op, ms }: { op: Extract<BoardOp, { op: 'model' }>; ms: number }) {
  const { kind } = op
  const def = modelDef(kind)
  const [mode, setMode] = useState(op.mode ?? defaultMode(kind) ?? '')
  const [picked, setPicked] = useState<string | null>(null)
  const [t, drag] = useSweep(600, Math.max(2600, ms * 0.7))
  const lines = useMemo(() => kind !== 'contour' ? [] : LEVELS.map(h => contourSegments(h).map(([a, b, c, d]) => `M${r1(200 + a * 60)},${r1(112 - b * 38)}L${r1(200 + c * 60)},${r1(112 - d * 38)}`).join('')), [kind])
  const s = kind === 'breath' ? breath(t) : kind === 'contour' ? contour(t, lines) : SCENES[kind](mode)
  const parts = modelParts(kind, mode)
  const lit = picked ? [picked] : (op.focus ?? []).filter(f => parts.some(p => p.id === f))
  const sel = parts.find(p => p.id === picked) ?? (lit.length === 1 ? parts.find(p => p.id === lit[0]) : undefined)
  const pick = (id: string) => (e: React.MouseEvent) => { e.stopPropagation(); setPicked(p => (p === id ? null : id)) }
  return (
    <div>
      <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-sm font-bold text-[#7dd3fc]">{def.title}</span>
        {Object.entries(def.modes ?? {}).map(([m, name]) => (
          <button
            key={m} type="button" aria-pressed={mode === m} onClick={e => { e.stopPropagation(); setMode(m); setPicked(null) }}
            className={`border px-2 py-0.5 text-xs font-bold ${mode === m ? 'border-[#fcd34d] bg-[#fcd34d] text-[#0e201d]' : 'border-white/25 text-slate-200 hover:border-white/60'}`}
          >{name}</button>
        ))}
      </div>
      <svg viewBox={`0 -4 ${s.w} ${s.h + 4}`} className="board-fade mx-auto h-auto w-full max-w-[520px] select-none" role="img" aria-label={`${def.title}${def.modes?.[mode] ? `：${def.modes[mode]}` : ''}`}>
        {s.back}
        {/* 照 shapes 的順序疊圖，被點到或要講的部位亮、其他變暗 */}
        {Object.entries(s.shapes).map(([id, node]) => (
          <g key={id} data-part={id} onClick={pick(id)} opacity={lit.length && !lit.includes(id) ? 0.35 : 1} className="cursor-pointer">{node}</g>
        ))}
        {s.front}
        {parts.map(p => {
          const l = s.labels[p.id]
          if (!l) return null
          const on = lit.includes(p.id), end = l.end ?? 'start'
          return (
            <g key={p.id} data-label={p.id} onClick={pick(p.id)} opacity={lit.length && !on ? 0.5 : 1} className="cursor-pointer">
              {l.at && <line x1={l.to[0] + (end === 'start' ? -3 : end === 'end' ? 3 : 0)} y1={l.to[1] - (end === 'middle' ? (l.at[1] > l.to[1] ? -3 : 12) : 4)} x2={l.at[0]} y2={l.at[1]} stroke={on ? YEL : WHT} strokeOpacity={0.7} strokeWidth={1.1} />}
              {/* 圈選、光筆都對準名稱：血管這類長條部位若圈整個圖形會蓋住全圖 */}
              <text data-op-id={partId(op.id ?? kind, p.id)} x={l.to[0]} y={l.to[1]} textAnchor={end} fill={on ? YEL : WHT} fontSize={12.5} fontWeight={700} stroke="#0e201d" strokeWidth={3} paintOrder="stroke">{p.name}</text>
            </g>
          )
        })}
      </svg>
      {kind === 'breath' && <Slider t={t} onDrag={drag} label="吸氣" value={`${Math.round(t * 100)}%`} />}
      {kind === 'contour' && <Slider t={t} onDrag={drag} label="剖面" value={t < 0.33 ? '南' : t < 0.67 ? '中' : '北'} />}
      <div className="mt-1.5 min-h-[2.6em] border-t border-white/10 pt-1.5 text-sm leading-snug text-slate-200" aria-live="polite">
        {sel ? <><b className="text-[#fcd34d]">{sel.name}</b>：{sel.info}</> : <span className="text-slate-400">點部位看說明</span>}
      </div>
    </div>
  )
}
