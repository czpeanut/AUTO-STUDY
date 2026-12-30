// 題目指紋（純函式）：題幹、選項或答案改過就不同，快取的講解與詳解要重做。
import { createHash } from 'node:crypto'

type Q = { stem: string; options: string[]; answer: number }
export const questionFp = (q: Q) => createHash('sha1').update(JSON.stringify([q.stem, q.options, q.answer])).digest('hex').slice(0, 12)

/** 指紋對得上才用快取；沒有指紋的是題庫更新前存的，不知道對不對，一律重做 */
export const freshCache = <T extends { fp?: string }>(cache: T | null | undefined, q: Q): T | null => (cache && cache.fp === questionFp(q) ? cache : null)
