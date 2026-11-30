import { NextResponse } from 'next/server'
import { getPlacement } from '@/lib/placement-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
type Ctx = { params: Promise<{ id: string }> }

// 目前的題目或結果（未留資料前結果只有摘要）
export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params
  try { return NextResponse.json(await getPlacement(id)) } catch (e) { return errorResponse(e) }
}
