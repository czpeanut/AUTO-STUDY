'use client'
import { stackCrops, type Box } from '@/lib/photo-split'

// 照片在瀏覽器裡的處理：保留高解析原圖，要講哪一題才從原圖裁。

export type Photo = { canvas: HTMLCanvasElement; url: string; w: number; h: number }
const MAX_SIDE = 4000   // 手機瀏覽器 canvas 上限約 1600 萬像素

function toCanvas(src: CanvasImageSource, w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h))
  const ctx = c.getContext('2d')
  if (!ctx) throw new Error('瀏覽器不支援')
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  ctx.drawImage(src, 0, 0, c.width, c.height)
  return c
}

/** 縮到長邊 maxSide 的 JPEG（data URL） */
function jpeg(c: HTMLCanvasElement, maxSide: number, q: number): string {
  const k = Math.min(1, maxSide / Math.max(c.width, c.height))
  return (k < 1 ? toCanvas(c, c.width * k, c.height * k) : c).toDataURL('image/jpeg', q)
}

export async function loadPhoto(file: File): Promise<Photo> {
  const src = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = src
    await img.decode()
    const w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, MAX_SIDE / Math.max(w, h), Math.sqrt(16e6 / (w * h)))
    const canvas = toCanvas(img, w * k, h * k)
    return { canvas, url: jpeg(canvas, 1600, 0.82), w: canvas.width, h: canvas.height }
  } finally { URL.revokeObjectURL(src) }
}

export const base64 = (dataUrl: string) => dataUrl.split(',')[1] ?? ''
/** 整張給 AI 看（找題目、只有一題時直接講） */
export const wholeImage = (p: Photo) => jpeg(p.canvas, 2000, 0.84)

/** 從原圖裁出幾塊，由上往下疊成一張 */
export function cropImage(p: Photo, boxes: Box[], maxSide = 1800): string {
  const s = stackCrops(boxes, p.w, p.h, maxSide)
  const c = document.createElement('canvas')
  c.width = s.w; c.height = s.h
  const ctx = c.getContext('2d')
  if (!ctx) return ''
  ctx.imageSmoothingQuality = 'high'
  ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, s.w, s.h)
  for (const t of s.parts) ctx.drawImage(p.canvas, t.sx, t.sy, t.sw, t.sh, t.dx, t.dy, t.dw, t.dh)
  return c.toDataURL('image/jpeg', 0.88)
}
