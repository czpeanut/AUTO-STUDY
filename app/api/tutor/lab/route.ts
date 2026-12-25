import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { generateLabScript } from '@/lib/tutor-server'
import { AI_MODEL } from '@/lib/workbook-server'
import { errorResponse } from '@/lib/api-util'
import { allow, clientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const maxDuration = 150

const Body = z.object({
  kind: z.enum(['concept', 'solve']).optional(),
  subject: z.string().trim().max(20).optional(),
  topic: z.string().trim().max(400).optional(),
  previous: z.string().max(1000).optional(),
  image: z.object({
    data: z.string().min(10).max(6_000_000),
    mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  }).optional(),
}).refine(v => Boolean((v.topic && v.topic.length >= 2) || v.image), {
  message: '請輸入題目內容或上傳題目圖片',
})

// 回報伺服器是否已設定 GEMINI_API_KEY（不洩漏任何金鑰內容）
export async function GET() {
  return NextResponse.json({
    configured: Boolean(process.env.GEMINI_API_KEY),
    model: AI_MODEL,
  })
}

// /board-lab 實測專頁即時 AI 產生動態板書腳本（僅限伺服器已設定 GEMINI_API_KEY 時使用）
export async function POST(req: NextRequest) {
  if (!allow(`lab:${clientIp(req.headers)}`, 15, 10 * 60_000)) {
    return NextResponse.json({ error: '產生太頻繁，請稍候再試' }, { status: 429 })
  }
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '請輸入題目內容或上傳題目圖片' }, { status: 400 })
  try {
    const script = await generateLabScript(p.data)
    return NextResponse.json({ script })
  } catch (e) {
    return errorResponse(e)
  }
}
