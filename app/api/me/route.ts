import { NextResponse } from 'next/server'
import { getMe } from '@/lib/me-server'
import { errorResponse } from '@/lib/api-util'

export const runtime = 'nodejs'

// 學生主頁資料（這個瀏覽器認領過的學生）
export async function GET() {
  try { return NextResponse.json(await getMe()) } catch (e) { return errorResponse(e) }
}
