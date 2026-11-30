import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { isAdmin } from '@/lib/admin'
import { db } from '@/lib/supabase-server'

export const runtime = 'nodejs'

// 館方寄送清單：選「寄紙本給我」的教材
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: '請先登入後台' }, { status: 401 })
  const { data, error } = await db().from('as_workbooks')
    .select('id, status, round, subject, target, created_at, sent_at, layout, as_students(display_name, contact_phone, contact_line, school_id, grade)')
    .eq('delivery', 'mail').order('created_at', { ascending: false }).limit(200)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({
    items: (data ?? []).map(w => ({
      id: w.id, status: w.status, round: w.round, subject: w.subject, label: (w.target as { label?: string; code?: string })?.label, code: (w.target as { code?: string })?.code,
      createdAt: w.created_at, sentAt: w.sent_at, printed: Boolean((w.layout as { pages?: unknown[] })?.pages?.length), student: w.as_students,
    })),
  })
}

const Body = z.object({ id: z.string().uuid() })
// 標記已寄出
export async function POST(req: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: '請先登入後台' }, { status: 401 })
  const p = Body.safeParse(await req.json().catch(() => null))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  const { error } = await db().from('as_workbooks').update({ status: 'sent', sent_at: new Date().toISOString() }).eq('id', p.data.id).in('status', ['draft', 'ready'])
  return error ? NextResponse.json({ error: error.message }, { status: 500 }) : NextResponse.json({ ok: true })
}
