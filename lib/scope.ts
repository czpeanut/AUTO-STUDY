// 段考範圍推算（純函式）：學生不確定範圍時，依「學校 → 縣市 → 全台」三層統計推算。
// 資料：lib/data/scopes.json（scripts/build-bank.mjs 由 OLE-QS 各校歷屆段考卷產生）

export const SUBJECTS = ['數學', '國文', '英語', '理化', '生物', '地科', '歷史', '地理', '公民'] as const
export type Subject = (typeof SUBJECTS)[number]
/** 各版本節次對齊的科目：單元代號不分版本；其他科單元是「版本/代號」 */
export const ALIGNED: readonly string[] = ['數學', '理化', '生物', '地科']
export const PUBLISHERS = ['翰林', '康軒', '南一'] as const

export type ScopeUnit = { id: string; title: string; share: number }
export type ScopeSlot = { docs: number; years: number[]; units: ScopeUnit[] }
export type SchoolInfo = { id: string; city: string; short: string; name: string; papers: number; publishers: Record<string, string> }
export type ScopeData = { schools: SchoolInfo[]; levels: Record<string, Record<string, ScopeSlot>> }

export type ScopeQuery = {
  subject: string
  grade: number
  semester: number
  seq: number
  schoolId?: string     // 「縣市|簡稱」，例「台中|居仁」
  city?: string
  publisher?: string    // 學生填的版本；沒填就用學校過去用的版本
}

export type ScopeResult = {
  basis: 'school' | 'city' | 'all'
  docs: number
  years: number[]
  publisher: string | null
  units: ScopeUnit[]     // 這個版本的單元，依出現率
  suggested: string[]    // 預設勾選：出現率 ≥ 門檻
  reason: string
}

/** 預設勾選門檻：一半以上的考卷有考 */
export const SUGGEST_SHARE = 0.5
/** 全台某版本考卷少於這個數，改用全部版本合併 */
const MIN_ALL_DOCS = 8

export const slotKey = (q: Pick<ScopeQuery, 'subject' | 'grade' | 'semester' | 'seq'>) => `${q.subject}|${q.grade}|${q.semester}|${q.seq}`
const pubOf = (id: string) => (id.includes('/') ? id.split('/')[0] : null)

/** 依學校、縣市或簡稱找學校（給輸入框自動完成用） */
export function searchSchools(data: ScopeData, text: string, limit = 10): SchoolInfo[] {
  const t = text.replace(/\s/g, '').replace(/臺/g, '台')
  if (!t) return []
  const norm = (s: string) => s.replace(/\s/g, '').replace(/臺/g, '台')
  return data.schools
    .filter(s => norm(s.short).includes(t) || norm(s.name).includes(t) || t.includes(norm(s.short)))
    .sort((a, b) => b.papers - a.papers)
    .slice(0, limit)
}

/** 非對齊科目：只留某版本的單元；沒指定版本就挑出現權重最高的版本 */
function pickPublisher(units: ScopeUnit[], want: string | null): { pub: string | null; units: ScopeUnit[] } {
  const pubs = new Map<string, number>()
  for (const u of units) { const p = pubOf(u.id); if (p) pubs.set(p, (pubs.get(p) ?? 0) + u.share) }
  if (!pubs.size) return { pub: null, units }
  const pub = want && pubs.has(want) ? want : [...pubs.entries()].sort((a, b) => b[1] - a[1])[0][0]
  return { pub, units: units.filter(u => pubOf(u.id) === pub) }
}

export function inferScope(data: ScopeData, q: ScopeQuery): ScopeResult | null {
  const key = slotKey(q)
  const aligned = ALIGNED.includes(q.subject)
  const school = q.schoolId ? data.schools.find(s => s.id === q.schoolId) : undefined
  const city = q.city ?? school?.city
  const wantPub = aligned ? null : q.publisher ?? school?.publishers[q.subject] ?? null

  const tries: { basis: ScopeResult['basis']; level: string; min: number }[] = []
  if (school) tries.push({ basis: 'school', level: `school:${school.id}`, min: 1 })
  if (city) {
    if (wantPub) tries.push({ basis: 'city', level: `city:${city}|${wantPub}`, min: 3 })
    tries.push({ basis: 'city', level: `city:${city}|*`, min: 3 })
  }
  if (wantPub) tries.push({ basis: 'all', level: `all:${wantPub}`, min: MIN_ALL_DOCS })
  tries.push({ basis: 'all', level: 'all:*', min: 1 })

  for (const t of tries) {
    const slot = data.levels[t.level]?.[key]
    if (!slot || slot.docs < t.min) continue
    const { pub, units } = aligned ? { pub: null, units: slot.units } : pickPublisher(slot.units, wantPub)
    if (!units.length) continue
    const suggested = units.filter(u => u.share >= SUGGEST_SHARE).map(u => u.id)
    const where = t.basis === 'school' ? school!.short : t.basis === 'city' ? city : '全台'
    const yrs = slot.years.length ? `${slot.years[0]}${slot.years.length > 1 ? `–${slot.years[slot.years.length - 1]}` : ''} 學年` : ''
    return {
      basis: t.basis, docs: slot.docs, years: slot.years, publisher: pub, units, suggested,
      reason: `依${where} ${yrs ? `${yrs} ` : ""}${slot.docs} 份段考卷`,
    }
  }
  return null
}
