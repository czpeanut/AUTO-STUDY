import 'server-only'
import { createHash, timingSafeEqual } from 'node:crypto'
import { cookies } from 'next/headers'

// 館方後台（暫時）：環境變數 AS_ADMIN_CODE 當通行碼，cookie 存雜湊。之後換成 Google 登入＋白名單（同 student-app）。
const COOKIE = 'as_admin'
const h = (s: string) => createHash('sha256').update(`auto-study-admin:${s}`).digest('hex')

export const adminConfigured = () => Boolean(process.env.AS_ADMIN_CODE?.trim())

export async function isAdmin(): Promise<boolean> {
  const code = process.env.AS_ADMIN_CODE?.trim()
  if (!code) return false
  const v = (await cookies()).get(COOKIE)?.value ?? ''
  const want = h(code)
  return v.length === want.length && timingSafeEqual(Buffer.from(v), Buffer.from(want))
}

export async function adminLogin(input: string): Promise<boolean> {
  const code = process.env.AS_ADMIN_CODE?.trim()
  if (!code || input.trim() !== code) return false
  ;(await cookies()).set(COOKIE, h(code), { httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', maxAge: 60 * 60 * 12, path: '/' })
  return true
}
