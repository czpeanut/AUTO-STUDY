// 段考日期：依今天日期推算「接下來要考的那一次段考」（純函式）
// 移植自 Self-learning-sys lib/exam.ts（各校日期不同，這是全台國中常見時間，只用來「猜」，學生可以改）

export const BOOK_NAME: Record<string, string> = { '7-1': '七上', '7-2': '七下', '8-1': '八上', '8-2': '八下', '9-1': '九上', '9-2': '九下' }
export const GRADE_NAME: Record<number, string> = { 7: '國一', 8: '國二', 9: '國三' }
export const bookOf = (grade: number, semester: number) => `${grade}-${semester}`

// （月, 日）；國三下學期只有兩次段考（之後是 5 月的會考）
const TYPICAL: Record<string, [number, number][]> = {
  '1': [[10, 20], [12, 4], [1, 19]],
  '2': [[4, 1], [5, 15], [6, 25]],
  '9-2': [[3, 20], [4, 30]],
}
/** 段考日過後幾天內仍視為「這次」（有些學校晚幾天考） */
const GRACE_DAYS = 3
const DAY = 86400000
const md = (d: Date) => `${d.getMonth() + 1}/${d.getDate()}`

export type InferredExam = {
  grade: number
  semester: 1 | 2
  seq: number
  date: Date
  label: string    // 「七上第 1 次段考」
  reason: string   // 給學生看的推算理由
}

export function examLabel(grade: number, semester: number, seq: number) {
  return `${BOOK_NAME[bookOf(grade, semester)] ?? `${grade} 年級`}第 ${seq} 次段考`
}

const listOf = (grade: number, semester: number) => (grade === 9 && semester === 2 ? TYPICAL['9-2'] : TYPICAL[String(semester)])

/** 這個年級、學期有幾次段考 */
export const examCount = (grade: number, semester: number) => listOf(grade, semester).length

/** 某學年（上學期開學的西元年）某次段考的推估日期 */
export function typicalDate(schoolYear: number, grade: number, semester: 1 | 2, seq: number): Date {
  const [m, d] = listOf(grade, semester)[seq - 1]
  const year = semester === 1 && m >= 8 ? schoolYear : schoolYear + 1
  return new Date(year, m - 1, d)
}

/**
 * 依今天日期推算下一次段考。
 * @param grade 學生目前的年級（7–9）；暑假（學年最後一次考完後）推算下學年上學期第 1 次
 */
export function inferExam(today: Date, grade: number): InferredExam {
  const m = today.getMonth() + 1
  const schoolYear = m >= 8 ? today.getFullYear() : today.getFullYear() - 1
  const t = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime()
  const candidates: { semester: 1 | 2; seq: number; date: Date }[] = []
  for (const semester of [1, 2] as const) {
    for (let seq = 1; seq <= examCount(grade, semester); seq++) candidates.push({ semester, seq, date: typicalDate(schoolYear, grade, semester, seq) })
  }
  const next = candidates.find(c => c.date.getTime() + GRACE_DAYS * DAY >= t)
  if (!next) {
    const date = typicalDate(schoolYear + 1, grade, 1, 1)
    return { grade, semester: 1, seq: 1, date, label: examLabel(grade, 1, 1), reason: `暑假：預習${examLabel(grade, 1, 1)}（約 ${md(date)}）` }
  }
  const days = Math.round((next.date.getTime() - t) / DAY)
  return {
    grade, semester: next.semester, seq: next.seq, date: next.date,
    label: examLabel(grade, next.semester, next.seq),
    reason: `依日期推算（約 ${days === 0 ? '今天' : md(next.date)}）`,
  }
}
