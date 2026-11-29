import { NextResponse } from 'next/server'
import { PlacementError } from '@/lib/placement-server'

export function errorResponse(e: unknown) {
  if (e instanceof PlacementError) return NextResponse.json({ error: e.message }, { status: e.status })
  console.error(e)
  return NextResponse.json({ error: '系統忙碌，請稍後再試' }, { status: 500 })
}
