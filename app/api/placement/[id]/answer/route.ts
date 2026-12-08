import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { answerPlacement } from '@/lib/placement-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
type Ctx = { params: Promise<{ id: string }> }
const Body = z.object({
  qid: z.string().min(1).max(120),
  choice: z.number().int().min(0).max(4).nullable(),      // null＝不會／還沒教
  confidence: z.enum(['sure', 'unsure', 'skip']),
  ms: z.number().int().min(0).max(3_600_000),
})

// 作答：回對錯、正解、需要追問的選項，以及下一題或結果
export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try { return NextResponse.json(await answerPlacement(id, p.data)) } catch (e) { return errorResponse(e) }
}
