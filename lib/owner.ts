import 'server-only'
import { createHash, randomBytes } from 'node:crypto'
import { cookies } from 'next/headers'
import { db } from '@/lib/supabase-server'

// 免登入的擁有權：瀏覽器帶 httpOnly cookie as_anon，資料庫只存它的雜湊（as_placements.anon_token_hash）。
// 留資料後檢測綁上學生；同一個瀏覽器就能看這位學生的教材。之後加登入時再擴充。

const ANON = 'as_anon'
export const tokenHash = (s: string) => createHash('sha256').update(s).digest('hex')

/** 取得（create=true 時沒有就發一個）匿名代碼 */
export async function anonToken(create: boolean): Promise<string | null> {
  const jar = await cookies()
  const cur = jar.get(ANON)?.value
  if (cur || !create) return cur ?? null
  const t = randomBytes(24).toString('base64url')
  jar.set(ANON, t, { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 60 * 60 * 24 * 180, path: '/' })
  return t
}

/** 這個瀏覽器認領過的學生 */
export async function ownedStudentIds(): Promise<string[]> {
  const t = await anonToken(false)
  if (!t) return []
  const { data } = await db().from('as_placements').select('student_id').eq('anon_token_hash', tokenHash(t)).not('student_id', 'is', null)
  return Array.from(new Set((data ?? []).map(r => r.student_id as string)))
}
