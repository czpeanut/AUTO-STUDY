import { describe, expect, it } from 'vitest'
import { assetUrl, verifyAsset } from '@/lib/bank-sign'

const S = 'test-secret'
const FILE = 'doc_111_台北_新興_數學_g7s1e1/s1_8_f1.png'
const parse = (u: string) => { const x = new URL(u, 'http://x'); return { e: x.searchParams.get('e'), t: x.searchParams.get('t') } }

describe('附圖簽章網址', () => {
  it('簽發的網址驗證得過', () => {
    const { e, t } = parse(assetUrl(FILE, 0, S))
    expect(verifyAsset(FILE, e, t, 0, S)).toBe(true)
  })
  it('換檔名、過期、換金鑰都不行', () => {
    const { e, t } = parse(assetUrl(FILE, 0, S))
    expect(verifyAsset(FILE.replace('f1', 'f2'), e, t, 0, S)).toBe(false)
    expect(verifyAsset(FILE, e, t, 7 * 3600 * 1000, S)).toBe(false)
    expect(verifyAsset(FILE, e, t, 0, 'other')).toBe(false)
  })
  it('不是題庫附圖格式的路徑一律拒絕', () => {
    const bad = '../../etc/passwd'
    const { e, t } = parse(assetUrl(bad, 0, S))
    expect(verifyAsset(bad, e, t, 0, S)).toBe(false)
  })
})
