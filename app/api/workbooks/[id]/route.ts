import { NextResponse } from 'next/server'
import { getWorkbook } from '@/lib/workbook-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
type Ctx = { params: Promise<{ id: string }> }

export async function GET(_req: Request, ctx: Ctx) {
  const { id } = await ctx.params
  try { return NextResponse.json(await getWorkbook(id)) } catch (e) { return errorResponse(e) }
}
