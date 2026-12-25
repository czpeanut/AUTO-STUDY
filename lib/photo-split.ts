// 一張照片很多題（純函式）：整理 AI 找到的題目框、裁切範圍、拖拉調整。座標一律是照片的比例（0～1）。
export type Box = { x: number; y: number; w: number; h: number }
export type PhotoQuestion = {
  /** 考卷上的題號；沒印題號是空字串 */
  no: string
  box: Box
  /** 題組共用的文章、圖（photo.shared 的索引） */
  shared: number[]
  state: 'ok' | 'cut' | 'blurry'
  brief: string
}
export type PhotoSplit = { questions: PhotoQuestion[]; shared: Box[] }

/** 一次最多講幾題 */
export const MAX_PICK = 5
const MAX_FOUND = 60
const MIN_SIDE = 0.02

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const area = (b: Box) => b.w * b.h
const overlap = (a: Box, b: Box) => Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))
export const iou = (a: Box, b: Box) => { const o = overlap(a, b); return o / (area(a) + area(b) - o || 1) }

/** AI 的 [ymin, xmin, ymax, xmax]（0～1000）→ 比例框；太小或格式不對回 null */
export function toBox(v: unknown): Box | null {
  const n = list(v).map(Number)
  if (n.length !== 4 || !n.every(Number.isFinite)) return null
  const [y1, x1, y2, x2] = n.map(a => clamp(a / 1000))
  const b = { x: Math.min(x1, x2), y: Math.min(y1, y2), w: Math.abs(x2 - x1), h: Math.abs(y2 - y1) }
  return b.w >= MIN_SIDE && b.h >= MIN_SIDE / 3 ? b : null
}

export function cleanSplit(raw: unknown): PhotoSplit {
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const shared: Box[] = []
  const at = new Map<number, number>()   // 原本的索引 → 留下來的索引
  list(o.shared).forEach((v, i) => {
    const b = toBox((v as { box_2d?: unknown } | null)?.box_2d)
    if (b) { at.set(i, shared.length); shared.push(b) }
  })
  const questions: PhotoQuestion[] = []
  for (const v of list(o.questions)) {
    const q = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
    const box = toBox(q.box_2d)
    if (!box || questions.some(p => iou(p.box, box) > 0.8)) continue
    questions.push({
      no: String(q.no ?? '').replace(/[()（）.、．\s]/g, '').slice(0, 4),
      box,
      shared: [...new Set(list(q.shared).map(i => at.get(Number(i))).filter((i): i is number => i != null))].slice(0, 3),
      state: q.state === 'cut' || q.state === 'blurry' ? q.state : 'ok',
      brief: typeof q.brief === 'string' ? q.brief.trim().slice(0, 24) : '',
    })
    if (questions.length >= MAX_FOUND) break
  }
  return { questions, shared }
}

/** 四邊多留一點，避免切到字 */
export function padBox(b: Box, px = 0.012, py = 0.012): Box {
  const x = clamp(b.x - px), y = clamp(b.y - py)
  return { x, y, w: clamp(b.x + b.w + px) - x, h: clamp(b.y + b.h + py) - y }
}

/** 這一題要裁哪幾塊：共用的文章、圖在前，題目在後；已經包在題目框裡的不重複 */
export function cropBoxes(q: Pick<PhotoQuestion, 'box' | 'shared'>, shared: Box[]): Box[] {
  return [...q.shared.map(i => shared[i]).filter(b => b && overlap(b, q.box) < area(b) * 0.8), q.box].map(b => padBox(b))
}

/** 幾塊由上往下疊成一張：回傳整張大小與每塊的位置（像素），太大就等比縮小 */
export function stackCrops(boxes: Box[], W: number, H: number, maxSide = 1800, gap = 16) {
  const src = boxes.map(b => ({ sx: Math.round(b.x * W), sy: Math.round(b.y * H), sw: Math.max(1, Math.round(b.w * W)), sh: Math.max(1, Math.round(b.h * H)) }))
  const w0 = Math.max(...src.map(s => s.sw)), h0 = src.reduce((a, s) => a + s.sh, 0)
  const k = Math.min(1, maxSide / w0, (maxSide - gap * (src.length - 1)) / h0)
  let y = 0
  const parts = src.map(s => { const p = { ...s, dx: 0, dy: y, dw: Math.max(1, Math.round(s.sw * k)), dh: Math.max(1, Math.round(s.sh * k)) }; y += p.dh + gap; return p })
  return { w: Math.max(...parts.map(p => p.dw)), h: y - gap, parts }
}

/** 拖角落：對角不動，不會小於最小邊 */
export function dragCorner(b: Box, corner: 'tr' | 'bl', to: { x: number; y: number }): Box {
  if (corner === 'tr') {
    const y = clamp(to.y, 0, b.y + b.h - MIN_SIDE)
    return { x: b.x, y, w: clamp(to.x, b.x + MIN_SIDE, 1) - b.x, h: b.y + b.h - y }
  }
  const x = clamp(to.x, 0, b.x + b.w - MIN_SIDE)
  return { x, y: b.y, w: b.x + b.w - x, h: clamp(to.y, b.y + MIN_SIDE, 1) - b.y }
}

/** 畫面要顯示照片的哪一塊：包住全部題目再留一點邊，桌面和空白不用佔位置 */
export function viewOf(boxes: Box[], pad = 0.045): Box {
  if (!boxes.length) return { x: 0, y: 0, w: 1, h: 1 }
  const x = clamp(Math.min(...boxes.map(b => b.x)) - pad), y = clamp(Math.min(...boxes.map(b => b.y)) - pad)
  return { x, y, w: clamp(Math.max(...boxes.map(b => b.x + b.w)) + pad) - x, h: clamp(Math.max(...boxes.map(b => b.y + b.h)) + pad) - y }
}

/** 自己框一題：兩個對角 → 框；太小（只是點一下）回 null */
export function drawBox(a: { x: number; y: number }, b: { x: number; y: number }): Box | null {
  const x = clamp(Math.min(a.x, b.x)), y = clamp(Math.min(a.y, b.y))
  const box = { x, y, w: clamp(Math.max(a.x, b.x)) - x, h: clamp(Math.max(a.y, b.y)) - y }
  return box.w >= MIN_SIDE * 2 && box.h >= MIN_SIDE / 2 ? box : null
}
