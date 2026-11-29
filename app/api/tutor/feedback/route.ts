import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { tutorFeedback } from '@/lib/tutor-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
const Body = z.object({ sessionId: z.string().uuid(), understood: z.boolean() })

// 懂了／還是不懂：記到這位學生的教法偏好
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try { await tutorFeedback(p.data.sessionId, p.data.understood); return NextResponse.json({ ok: true }) } catch (e) { return errorResponse(e) }
}
