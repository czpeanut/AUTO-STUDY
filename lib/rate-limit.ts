// 簡單的記憶體頻率限制（每個 serverless 實例各自計數，擋得住同一來源的連續濫用即可）
const hits = new Map<string, number[]>()

/** 在 windowMs 內同一個 key 最多 max 次；超過回 false */
export function allow(key: string, max: number, windowMs: number, now = Date.now()): boolean {
  const list = (hits.get(key) ?? []).filter(t => now - t < windowMs)
  if (list.length >= max) { hits.set(key, list); return false }
  list.push(now)
  hits.set(key, list)
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some(t => now - t < windowMs)) hits.delete(k)
  return true
}

/** 從請求取來源 IP（Vercel 會帶 x-forwarded-for） */
export const clientIp = (h: Headers) => (h.get('x-forwarded-for') ?? '').split(',')[0].trim() || h.get('x-real-ip') || 'local'
