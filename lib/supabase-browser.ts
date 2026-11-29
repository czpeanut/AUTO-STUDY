'use client'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// 瀏覽器端 Supabase：只用來收 Realtime 廣播（資料一律經本站 API 取，不直接查表）
let client: SupabaseClient | null = null
export function browserDb(): SupabaseClient | null {
  if (client) return client
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY
  if (!url || !key) return null
  client = createClient(url, key, { auth: { persistSession: false } })
  return client
}
