import { createHash } from 'node:crypto'

// OLE-QS 題庫網站（唯讀）：只用來取附圖。題目文字在 data/pool/（建置時由匯出檔產生）。
const SITE = (process.env.OLEQS_SITE_URL ?? 'https://ole-qs.vercel.app').replace(/\/$/, '')

export const oleqsConfigured = () => Boolean(process.env.OLEQS_SITE_CODE)

/** 取一張附圖；網站用 cookie oleqs_access = sha256(通行碼) 驗證 */
export async function fetchAsset(file: string): Promise<Response> {
  const code = process.env.OLEQS_SITE_CODE
  if (!code) throw new Error('OLEQS_SITE_CODE 未設定')
  const token = createHash('sha256').update(code).digest('hex')
  return fetch(`${SITE}/api/assets/${file.split('/').map(encodeURIComponent).join('/')}`, {
    headers: { Cookie: `oleqs_access=${token}` },
    cache: 'no-store',
  })
}
