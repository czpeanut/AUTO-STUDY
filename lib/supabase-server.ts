import 'server-only'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'

// 伺服器端 Supabase（service role）。fetch 設 no-store，否則 Next.js 會快取查詢結果。
let client: SupabaseClient | null = null
export function db(): SupabaseClient {
  if (client) return client
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) throw new Error('Supabase 未設定')
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, cache: 'no-store' }) },
  })
  return client
}
