import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { gradeScan } from '@/lib/grade-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
export const maxDuration = 60
type Ctx = { params: Promise<{ id: string }> }

const B64 = z.string().max(3_000_000)
const Body = z.object({
  page: z.number().int().min(1).max(31).optional(),
  regions: z.array(z.object({ no: z.number().int(), chosen: z.number().int().min(0).max(4).nullable(), image: B64.optional() })).max(20).optional(),
  image: B64.optional(),
}).refine(b => b.regions?.length || b.image, '沒有照片')

// 拍照批改一頁：regions＝前端校正後裁好的作答區（含劃記判讀）；image＝找不到定位符時的整頁照片
export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '照片資料錯誤' }, { status: 400 })
  try { return NextResponse.json(await gradeScan(id, p.data)) } catch (e) { return errorResponse(e) }
}
