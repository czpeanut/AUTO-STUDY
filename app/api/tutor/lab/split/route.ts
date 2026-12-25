import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { splitPhoto } from '@/lib/photo-server'
import { errorResponse } from '@/lib/api-util'
import { allow, clientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const maxDuration = 60

const Body = z.object({ image: z.object({ data: z.string().min(10).max(4_200_000), mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']) }) })

// 測試站：找出照片裡有哪些題目，讓學生點選
export async function POST(req: NextRequest) {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'same-site') return NextResponse.json({ error: '禁止跨站呼叫' }, { status: 403 })
  if (!allow(`lab-split:${clientIp(req.headers)}`, 20, 10 * 60_000)) return NextResponse.json({ error: '拍太多張了，請稍候再試' }, { status: 429 })
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '圖片讀不到，請再拍一次' }, { status: 400 })
  try { return NextResponse.json(await splitPhoto(p.data.image)) } catch (e) { return errorResponse(e) }
}
