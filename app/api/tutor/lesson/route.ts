import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { startLesson } from '@/lib/tutor-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'
export const maxDuration = 150
const Body = z.object({ workbookId: z.string().uuid(), no: z.number().int().min(1), mode: z.enum(['section', 'prereq', 'concept']) })

// 開始一堂講解（教材某一節，或它的前置觀念、觀念課）
export async function POST(req: NextRequest) {
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try { return NextResponse.json(await startLesson(p.data.workbookId, p.data.no, p.data.mode)) } catch (e) { return errorResponse(e) }
}
