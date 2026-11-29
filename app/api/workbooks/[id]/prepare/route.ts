import { NextResponse } from 'next/server'
import { prepareWorkbook } from '@/lib/workbook-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
export const maxDuration = 60
type Ctx = { params: Promise<{ id: string }> }

// 準備一批小節的講解、例題詳解、分段步驟（前端重複呼叫到 remaining = 0）
export async function POST(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params
  try { return NextResponse.json(await prepareWorkbook(id)) } catch (e) { return errorResponse(e) }
}
