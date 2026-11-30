import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createWorkbook } from '@/lib/workbook-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
const Body = z.object({ placementId: z.string().uuid(), delivery: z.enum(['self_print', 'mail']) })

// 從檢測結果產生專屬教材
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try { return NextResponse.json(await createWorkbook(p.data.placementId, p.data.delivery)) } catch (e) { return errorResponse(e) }
}
