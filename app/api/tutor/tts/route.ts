import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { synthesize } from '@/lib/tts-server'
import { ownedStudentIds } from '@/lib/owner'
import { allow, clientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const maxDuration = 30
const Body = z.object({ text: z.string().trim().min(1).max(200) })

// 沂彥唸一句（只給已留資料的學生用，避免被拿去當免費 TTS）
export async function POST(req: NextRequest) {
  if (!allow(`tts:${clientIp(req.headers)}`, 120, 10 * 60_000)) return NextResponse.json({ error: '太頻繁' }, { status: 429 })
  if (!(await ownedStudentIds()).length) return NextResponse.json({ error: '請先完成檢測' }, { status: 403 })
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try { return NextResponse.json(await synthesize(p.data.text)) } catch (e) {
    console.error('tts', e)
    return NextResponse.json({ error: '語音暫時無法使用' }, { status: 502 })
  }
}
