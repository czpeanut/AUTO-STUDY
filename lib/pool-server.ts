import 'server-only'
import fs from 'node:fs'
import path from 'node:path'
import catalogJson from '@/lib/data/catalog.json'
import type { CatalogUnit, PoolQuestion } from '@/lib/placement'

// 題目池（data/pool/<科目>-<冊>.json，建置時由 scripts/build-bank.mjs 產生）
type Pool = { units: CatalogUnit[]; questions: PoolQuestion[] }
const cache = new Map<string, Pool | null>()

export function loadPool(subject: string, book: string): Pool | null {
  const key = `${subject}-${book}`
  if (!cache.has(key)) {
    const file = path.join(process.cwd(), 'data', 'pool', `${key}.json`)
    cache.set(key, fs.existsSync(file) ? (JSON.parse(fs.readFileSync(file, 'utf8')) as Pool) : null)
  }
  return cache.get(key) ?? null
}

const catalog = (catalogJson as unknown as { subjects: Record<string, Record<string, CatalogUnit[]>> }).subjects
export const catalogOf = (subject: string, book: string): CatalogUnit[] | undefined => catalog[subject]?.[book]

/** 能力 key → 單元名稱與題型名稱 */
export function describeSkill(subject: string, skill: string): { unitTitle: string; name: string; desc: string } {
  return findSkill(subject, skill) ?? { unitTitle: '', name: skill, desc: '' }
}
export function findSkill(subject: string, skill: string): { unitTitle: string; name: string; desc: string } | null {
  const book = skill.split('_')[0]
  for (const u of catalogOf(subject, book) ?? []) {
    const k = u.skills.find(s => s.key === skill)
    if (k) return { unitTitle: u.title, name: k.name, desc: k.desc }
  }
  return null
}
