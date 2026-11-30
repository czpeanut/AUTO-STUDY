import { NextRequest, NextResponse } from 'next/server'
import { adminConfigured, adminLogin } from '@/lib/admin'
import { allow, clientIp } from '@/lib/rate-limit'

export const runtime = 'nodejs'

export async function POST(req: NextRequest) {
  if (!adminConfigured()) return NextResponse.json({ error: '後台通行碼（AS_ADMIN_CODE）尚未設定' }, { status: 503 })
  if (!allow(`admin:${clientIp(req.headers)}`, 10, 15 * 60_000)) return NextResponse.json({ error: '嘗試太多次' }, { status: 429 })
  const { code } = await req.json().catch(() => ({ code: '' }))
  return (await adminLogin(String(code ?? ''))) ? NextResponse.json({ ok: true }) : NextResponse.json({ error: '通行碼錯誤' }, { status: 401 })
}
