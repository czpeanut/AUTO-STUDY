import { createHmac, timingSafeEqual } from 'node:crypto'

// 伺服器端簽章（金鑰由 SUPABASE_SERVICE_ROLE_KEY 衍生，不另設環境變數）。做法同 student-app lib/services/bank/sign.ts：
// 題庫內容不公開，<img src> 帶不了登入 header，所以附圖用短效簽章網址經本站代理。

function key(purpose: string, secret = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '') {
  if (!secret.trim()) throw new Error('SUPABASE_SERVICE_ROLE_KEY 未設定')
  return createHmac('sha256', secret.trim()).update(`auto-study:${purpose}`).digest()
}
export function sign(purpose: string, payload: string, secret?: string): string {
  return createHmac('sha256', key(purpose, secret)).update(payload).digest('base64url')
}
export function verify(purpose: string, payload: string, sig: string, secret?: string): boolean {
  const a = Buffer.from(sign(purpose, payload, secret)), b = Buffer.from(sig ?? '')
  return a.length === b.length && timingSafeEqual(a, b)
}

/** OLE-QS 附圖檔名：<原卷 id>/<檔名>.png */
export const ASSET_FILE = /^doc_[^/]+\/[\w.-]+\.(png|jpg|jpeg|webp)$/
const ASSET_TTL = 6 * 3600

/** 附圖代理網址（相對路徑） */
export function assetUrl(file: string, now = Date.now(), secret?: string): string {
  const exp = Math.floor(now / 1000) + ASSET_TTL
  const path = file.split('/').map(encodeURIComponent).join('/')
  return `/api/bank/assets/${path}?e=${exp}&t=${sign('asset', `${file}|${exp}`, secret)}`
}
export function verifyAsset(file: string, exp: string | null, t: string | null, now = Date.now(), secret?: string): boolean {
  const e = Number(exp)
  if (!ASSET_FILE.test(file) || !e || !t || e < now / 1000) return false
  return verify('asset', `${file}|${e}`, t, secret)
}
