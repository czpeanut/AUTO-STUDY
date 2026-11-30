import { NextRequest, NextResponse } from 'next/server'
import { verifyAsset } from '@/lib/bank-sign'
import { fetchAsset } from '@/lib/oleqs'

export const runtime = 'nodejs'
type Ctx = { params: Promise<{ path: string[] }> }

// 題庫附圖代理：e＝到期時間、t＝簽章（lib/bank-sign.ts assetUrl 簽發）
export async function GET(req: NextRequest, ctx: Ctx) {
  const { path } = await ctx.params
  const file = path.map(decodeURIComponent).join('/')
  const sp = req.nextUrl.searchParams
  if (!verifyAsset(file, sp.get('e'), sp.get('t'))) return NextResponse.json({ error: '附圖網址無效或已過期' }, { status: 403 })
  try {
    const r = await fetchAsset(file)
    if (!r.ok) return NextResponse.json({ error: '附圖讀取失敗' }, { status: r.status === 404 ? 404 : 502 })
    return new NextResponse(await r.arrayBuffer(), {
      headers: { 'Content-Type': r.headers.get('content-type') ?? 'image/png', 'Cache-Control': 'private, max-age=21600' },
    })
  } catch {
    return NextResponse.json({ error: '附圖讀取失敗' }, { status: 502 })
  }
}
