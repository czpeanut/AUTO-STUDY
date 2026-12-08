import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { tagMisconception } from '@/lib/placement-server'
import { MISCONCEPTION_OPTIONS } from '@/lib/diag-placement'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
type Ctx = { params: Promise<{ id: string }> }
const Body = z.object({ qid: z.string().min(1).max(120), tag: z.enum(MISCONCEPTION_OPTIONS) })

// 答錯又很確定時，學生選「你是怎麼想的」
export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try { await tagMisconception(id, p.data.qid, p.data.tag); return NextResponse.json({ ok: true }) } catch (e) { return errorResponse(e) }
}
