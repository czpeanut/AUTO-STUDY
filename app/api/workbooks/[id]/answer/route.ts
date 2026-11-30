import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { setChoice } from '@/lib/grade-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
type Ctx = { params: Promise<{ id: string }> }
const Body = z.object({ no: z.number().int().min(1), chosen: z.number().int().min(0).max(4).nullable() })

// 手動修正某題選項（劃記判讀錯，或沒拍照直接輸入）
export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try { await setChoice(id, p.data.no, p.data.chosen); return NextResponse.json({ ok: true }) } catch (e) { return errorResponse(e) }
}
