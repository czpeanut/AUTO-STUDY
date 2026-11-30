import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { claimPlacement } from '@/lib/placement-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
type Ctx = { params: Promise<{ id: string }> }

const Body = z.object({
  name: z.string().trim().max(20).optional(),
  phone: z.string().trim().regex(/^09\d{8}$/).optional(),
  line: z.string().trim().regex(/^[\w.@-]{3,30}$/).optional(),
  source: z.record(z.string(), z.string().max(100)).optional(),
}).refine(b => b.phone || b.line, { message: '手機或 LINE ID 至少填一個' })

// 留聯絡方式，解鎖完整報告
export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '手機（09 開頭 10 碼）或 LINE ID 至少填一個' }, { status: 400 })
  try { return NextResponse.json(await claimPlacement(id, p.data)) } catch (e) { return errorResponse(e) }
}
