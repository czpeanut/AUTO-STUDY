import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { askTutor } from '@/lib/tutor-server'
import { errorResponse } from '@/lib/api-util'
import { allow, clientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const maxDuration = 150
const Body = z.object({ sessionId: z.string().uuid(), text: z.string().max(300).optional(), beat: z.number().int().min(0).max(20).optional() })

// 「我不懂」或發問 → 換教法重講
export async function POST(req: NextRequest) {
  if (!allow(`ask:${clientIp(req.headers)}`, 20, 10 * 60_000)) return NextResponse.json({ error: '問得太快了，休息一下再問' }, { status: 429 })
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try { return NextResponse.json(await askTutor(p.data.sessionId, p.data)) } catch (e) { return errorResponse(e) }
}
