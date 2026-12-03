import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { startPlacement } from '@/lib/placement-server'
import { errorResponse } from '@/lib/api-util'
import { SUBJECTS } from '@/lib/scope'
import { allow, clientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'

const Body = z.object({
  subject: z.enum(SUBJECTS),
  grade: z.number().int().min(7).max(9),
  semester: z.union([z.literal(1), z.literal(2)]),
  seq: z.number().int().min(1).max(3),
  schoolId: z.string().max(40).optional(),
  basis: z.string().max(10).optional(),
  units: z.array(z.object({ id: z.string().max(40), share: z.number().min(0).max(1) })).min(1).max(60),
  band: z.enum(['A', 'B', 'C']).optional(),                         // 上次段考大約（起始程度）
  examDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),     // 學生填的段考日期
})

// 開始檢測
export async function POST(req: NextRequest) {
  if (!allow(`placement:${clientIp(req.headers)}`, 12, 60 * 60_000)) return NextResponse.json({ error: '檢測次數太多，請稍後再試' }, { status: 429 })
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try { return NextResponse.json(await startPlacement(p.data)) } catch (e) { return errorResponse(e) }
}
