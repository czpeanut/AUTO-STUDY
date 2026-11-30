import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { inferScope, SUBJECTS, type ScopeData, type ScopeResult } from '@/lib/scope'
import { examCount, examLabel, inferExam } from '@/lib/exam-calendar'
import scopes from '@/lib/data/scopes.json'

const data = scopes as unknown as ScopeData

const Q = z.object({
  grade: z.coerce.number().int().min(7).max(9),
  semester: z.coerce.number().int().min(1).max(2).optional(),
  seq: z.coerce.number().int().min(1).max(3).optional(),
  schoolId: z.string().max(40).optional(),
})

// 推算段考範圍：沒給學期／第幾次就依今天日期推算；回傳各科範圍
export async function GET(req: NextRequest) {
  const p = Q.safeParse(Object.fromEntries(req.nextUrl.searchParams))
  if (!p.success) return NextResponse.json({ error: '參數錯誤' }, { status: 400 })
  const { grade, schoolId } = p.data
  const auto = inferExam(new Date(), grade)
  const semester = (p.data.semester ?? auto.semester) as 1 | 2
  const seq = Math.min(p.data.seq ?? auto.seq, examCount(grade, semester))
  const school = schoolId ? data.schools.find(s => s.id === schoolId) : undefined
  const results: Record<string, ScopeResult> = {}
  for (const subject of SUBJECTS) {
    const r = inferScope(data, { subject, grade, semester, seq, schoolId: school?.id })
    if (r) results[subject] = r
  }
  return NextResponse.json({
    exam: { grade, semester, seq, label: examLabel(grade, semester, seq), count: examCount(grade, semester), auto: p.data.semester == null && p.data.seq == null ? auto.reason : null },
    school: school ? { id: school.id, name: school.name } : null,
    results,
  })
}
