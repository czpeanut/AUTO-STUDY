// 時間軸路由（純函式）：學生「什麼時候」來檢測，決定考什麼、往前追幾層、排程怎麼配。
// 依據 CODEX 入站診斷藍圖的「動態進場路由」：台灣國中三次段考節奏下，考前兩週硬逼學生回頭補舊章節是最大的流失原因，
// 所以考前只救本次範圍（不往前追），深層舊缺口排進「考後修復清單」；考後與寒暑假才做跨冊健檢。

import { examCount, typicalDate } from './exam-calendar'

export type ExamPhase = 'POST_EXAM' | 'MID_SEMESTER' | 'PRE_EXAM' | 'VACATION' | 'CAP_G9'

export type Routing = {
  phase: ExamPhase
  label: string            // 給學生看的模式名稱
  goal: string             // 這次檢測的目標
  backtrackDepth: number   // 最多往前追幾層先備（0＝不追，舊缺口排到考後）
  maxItems: number         // 題數上限
  minItems: number         // 至少幾題才可提早結束
  tracks: { urgent: number; prereq: number; spiral: number }   // 排程三軌配比
  daysToExam: number
  daysSinceExam: number | null
}

const DAY = 86400000
const dayOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** 上一次段考的推估日期（同學年；學年第一次之前的回 null） */
function previousExam(schoolYear: number, grade: number, semester: 1 | 2, seq: number): Date | null {
  if (seq > 1) return typicalDate(schoolYear, grade, semester, seq - 1)
  if (semester === 2) return typicalDate(schoolYear, grade, 1, examCount(grade, 1))
  return null
}

export function routeByCalendar(input: { today: Date; grade: number; semester: 1 | 2; seq: number; examDate?: Date }): Routing {
  const t = dayOf(input.today)
  const m = input.today.getMonth() + 1
  const schoolYear = m >= 8 ? input.today.getFullYear() : input.today.getFullYear() - 1
  const exam = input.examDate ?? typicalDate(schoolYear, input.grade, input.semester, input.seq)
  const daysToExam = Math.max(0, Math.round((dayOf(exam) - t) / DAY))
  const prev = previousExam(schoolYear, input.grade, input.semester, input.seq)
  const daysSinceExam = prev && dayOf(prev) <= t ? Math.round((t - dayOf(prev)) / DAY) : null

  // 寒暑假：7–8 月（準備上學期第 1 次），或上學期期末考後到 2 月中（準備下學期第 1 次）
  const vacation = input.seq === 1 && ((input.semester === 1 && (m === 7 || m === 8)) || (input.semester === 2 && (m === 1 || m === 2) && daysToExam > 30))
  const base = { daysToExam, daysSinceExam }

  if (vacation) {
    return { ...base, phase: 'VACATION', label: '寒暑假學期大健檢', goal: '清掉跨冊舊缺口，新學期第一章先預備', backtrackDepth: 3, maxItems: 22, minItems: 12, tracks: { urgent: 0.1, prereq: 0.65, spiral: 0.25 } }
  }
  if (input.grade === 9) {
    const near = daysToExam <= 14
    return { ...base, phase: 'CAP_G9', label: '國三段考＋會考雙軌', goal: near ? '段考前：先救本次範圍，舊冊缺口排到考後' : '本次範圍＋會考舊冊缺口一起找', backtrackDepth: near ? 0 : 2, maxItems: 20, minItems: 10, tracks: near ? { urgent: 0.7, prereq: 0, spiral: 0.3 } : { urgent: 0.35, prereq: 0.25, spiral: 0.4 } }
  }
  if (daysToExam <= 14) {
    return { ...base, phase: 'PRE_EXAM', label: '段考前 14 天衝刺', goal: '只看本次段考範圍，找出最值得救的題型；舊章節缺口排到考後', backtrackDepth: 0, maxItems: 16, minItems: 10, tracks: { urgent: 0.85, prereq: 0, spiral: 0.15 } }
  }
  if (daysSinceExam != null && daysSinceExam <= 14) {
    return { ...base, phase: 'POST_EXAM', label: '段考後健檢', goal: '趁記憶猶新找出失分根因，並預檢下次段考要用的舊觀念', backtrackDepth: 3, maxItems: 22, minItems: 12, tracks: { urgent: 0.25, prereq: 0.55, spiral: 0.2 } }
  }
  return { ...base, phase: 'MID_SEMESTER', label: '段考中間進度檢測', goal: '檢查已教的單元，只補擋住目前進度的直接先備', backtrackDepth: 1, maxItems: 20, minItems: 10, tracks: { urgent: 0.45, prereq: 0.35, spiral: 0.2 } }
}
