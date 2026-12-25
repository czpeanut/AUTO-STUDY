import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { synthesize } from '@/lib/tts-server'
import { allow, clientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'
export const maxDuration = 60

const Body = z.object({ text: z.string().trim().min(1).max(200) })

// /board-lab 實測頁專用 Gemini TTS 端點（同源檢查＋頻率限制，免先做檢測即可實測沂彥語音）
export async function POST(req: NextRequest) {
  const site = req.headers.get('sec-fetch-site')
  if (site && site !== 'same-origin' && site !== 'same-site') {
    return NextResponse.json({ error: '禁止跨站呼叫' }, { status: 403 })
  }
  if (!allow(`lab-tts:${clientIp(req.headers)}`, 120, 10 * 60_000)) {
    return NextResponse.json({ error: '語音請求太頻繁，請稍後再試' }, { status: 429 })
  }
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  try {
    return NextResponse.json(await synthesize(p.data.text))
  } catch (e) {
    console.error('lab-tts', e)
    return NextResponse.json({ error: '語音暫時無法使用' }, { status: 502 })
  }
}
