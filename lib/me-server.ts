import 'server-only'
import { db } from '@/lib/supabase-server'
import { ownedStudentIds } from '@/lib/owner'
import { skillLabel } from '@/lib/workbook-server'
import { findSkill } from '@/lib/pool-server'
import { SUBJECTS } from '@/lib/scope'
import { examLabel } from '@/lib/exam-calendar'
import type { PlacementResult } from '@/lib/placement'
import type { Section } from '@/lib/workbook'

// 學生主頁：這個瀏覽器認領過的學生 → 檢測紀錄、教材、下一步、最弱的能力、還沒補的前置缺口
export type MeView = {
  students: {
    id: string; name: string; grade: number | null; school: string | null
    placements: { id: string; label: string; subject: string; readiness: number | null; at: string }[]
    workbooks: { id: string; label: string; subject: string; round: number; status: string; total: number; graded: number; correct: number; at: string }[]
    next: { id: string; kind: string; reason: string; target: Record<string, unknown>; workbook: string | null }[]
    weak: { skill: string; label: string; name: string; mastery: number }[]
    gaps: { skill: string; label: string; status: string }[]
  }[]
}

const subjectOf = (skill: string) => SUBJECTS.find(s => findSkill(s, skill)) ?? '數學'

export async function getMe(): Promise<MeView> {
  const ids = await ownedStudentIds()
  if (!ids.length) return { students: [] }
  const sb = db()
  const [st, pl, wb, rec, ss, gp] = await Promise.all([
    sb.from('as_students').select('id, display_name, grade, school_id').in('id', ids),
    sb.from('as_placements').select('id, student_id, subject, grade, semester, exam_seq, result, created_at').in('student_id', ids).eq('status', 'done').order('created_at', { ascending: false }).limit(20),
    sb.from('as_workbooks').select('id, student_id, subject, round, status, target, sections, created_at').in('student_id', ids).order('created_at', { ascending: false }).limit(20),
    sb.from('as_recommendations').select('id, student_id, kind, reason, target, priority').in('student_id', ids).eq('status', 'active').order('priority', { ascending: false }).limit(12),
    sb.from('as_skill_state').select('student_id, skill, mastery, attempts').in('student_id', ids).order('mastery', { ascending: true }).limit(60),
    sb.from('as_prereq_gaps').select('student_id, skill, status').in('student_id', ids).neq('status', 'resolved').limit(30),
  ])
  return {
    students: (st.data ?? []).map(s => ({
      id: s.id as string, name: (s.display_name as string) || '同學', grade: s.grade as number | null, school: (s.school_id as string | null)?.replace('|', ' ') ?? null,
      placements: (pl.data ?? []).filter(p => p.student_id === s.id).map(p => ({
        id: p.id as string, subject: p.subject as string, at: p.created_at as string,
        label: examLabel(p.grade as number, p.semester as number, p.exam_seq as number), readiness: (p.result as PlacementResult | null)?.readiness ?? null,
      })),
      workbooks: (wb.data ?? []).filter(w => w.student_id === s.id).map(w => {
        const secs = (w.sections ?? []) as Section[]
        return {
          id: w.id as string, subject: w.subject as string, round: w.round as number, status: w.status as string, at: w.created_at as string,
          label: (w.target as { label?: string })?.label ?? '', total: secs.length,
          graded: secs.filter(x => x.result).length, correct: secs.filter(x => x.result?.status === 'correct').length,
        }
      }),
      next: (rec.data ?? []).filter(r => r.student_id === s.id).slice(0, 6).map(r => {
        const w = (wb.data ?? []).find(x => x.id === (r.target as { workbookId?: string })?.workbookId)
        return {
          id: r.id as string, kind: r.kind as string, reason: r.reason as string, target: r.target as Record<string, unknown>,
          workbook: w ? `${(w.target as { label?: string })?.label ?? ''} 第 ${w.round} 份` : null,
        }
      }),
      weak: (ss.data ?? []).filter(r => r.student_id === s.id && (r.mastery as number) < 0.6).slice(0, 8).map(r => {
        const sub = subjectOf(r.skill as string)
        return { skill: r.skill as string, label: skillLabel(sub, r.skill as string) ?? '', name: findSkill(sub, r.skill as string)?.name ?? '', mastery: Math.round((r.mastery as number) * 100) }
      }),
      gaps: (gp.data ?? []).filter(g => g.student_id === s.id).map(g => ({ skill: g.skill as string, label: `${skillLabel(subjectOf(g.skill as string), g.skill as string) ?? ''}／${findSkill(subjectOf(g.skill as string), g.skill as string)?.name ?? ''}`, status: g.status as string })),
    })),
  }
}
