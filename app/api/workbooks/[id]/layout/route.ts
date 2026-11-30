import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getLayout, saveLayout } from '@/lib/workbook-server'
import { errorResponse } from '@/lib/api-util'
import type { Layout } from '@/lib/workbook'

export const runtime = 'nodejs'
type Ctx = { params: Promise<{ id: string }> }

const R = z.object({ x: z.number(), y: z.number(), w: z.number(), h: z.number() })
const Body = z.object({
  layout: z.object({
    total: z.number().int().min(1).max(31),
    pages: z.array(z.object({
      page: z.number().int(),
      regions: z.array(z.object({ no: z.number().int(), box: R, steps: z.array(R).max(6), bubbles: z.array(z.object({ x: z.number(), y: z.number() })).max(5) })).max(20),
    })).max(31),
  }),
})

// 列印頁量好的作答區位置（mm），拍照閱卷時依此裁切與判讀
export async function POST(req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '版面資料錯誤' }, { status: 400 })
  try { await saveLayout(id, p.data.layout as Layout); return NextResponse.json({ ok: true }) } catch (e) { return errorResponse(e) }
}

// 拍照批改前讀版面
export async function GET(_req: NextRequest, ctx: Ctx) {
  const { id } = await ctx.params
  try { return NextResponse.json({ layout: await getLayout(id) }) } catch (e) { return errorResponse(e) }
}
