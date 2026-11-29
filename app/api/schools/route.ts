import { NextRequest, NextResponse } from 'next/server'
import { searchSchools, type ScopeData } from '@/lib/scope'
import scopes from '@/lib/data/scopes.json'

const data = scopes as unknown as ScopeData

// 學校自動完成：?q=居仁
export async function GET(req: NextRequest) {
  const q = (req.nextUrl.searchParams.get('q') ?? '').slice(0, 20)
  return NextResponse.json({ schools: searchSchools(data, q, 8).map(({ id, city, short, name, papers }) => ({ id, city, short, name, papers })) })
}
