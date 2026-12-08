// 診斷圖（純函式）：把「段考範圍＋先備關係」組成診斷引擎用的節點與邊。
// 數學：用 CODEX 資產包的國中數學節點（每單元 基礎／標準／進階 3 層，lib/data/diag-math.json），題型 100% 對得上題庫。
// 其他科：還沒有節點與先備（docs/BACKLOG.md C 區），每個單元一個節點、不往前追。

import type { CatalogUnit } from './placement'
import type { DEdge, DNode, Tier } from './diagnosis'

export type MathGraph = {
  nodes: { id: string; book: string; unit: string; tier: Tier; name: string; title: string; items: string[] }[]
  edges: { from: string; to: string; strength: 'strong' | 'support'; reason: string; preExam: boolean; midSemester: boolean }[]
}

const TIER_SHARE: Record<Tier, number> = { 1: 0.3, 2: 0.4, 3: 0.3 }
const unitKey = (book: string, unit: string) => `${book}:${unit}`

/**
 * @param scope 範圍內單元與出題率
 * @param catalogOf 某冊的能力目錄（用來知道題型有沒有題目）
 * @param backtrackDepth 時間路由允許往前追幾層；圖會多帶一層先備（不出題，只用來推論「考後修復清單」）
 */
export function buildDiagGraph(input: {
  subject: string
  book: string
  scope: { id: string; share: number }[]
  catalogOf: (book: string) => CatalogUnit[] | undefined
  math?: MathGraph
  backtrackDepth: number
}): { nodes: DNode[]; edges: DEdge[] } {
  const nWith = new Map<string, number>()
  const unitTitle = new Map<string, string>()
  const touch = (book: string) => {
    for (const u of input.catalogOf(book) ?? []) {
      unitTitle.set(unitKey(book, u.id), u.title)
      for (const k of u.skills) nWith.set(k.key, k.n)
    }
  }
  touch(input.book)

  if (input.subject !== '數學' || !input.math) {
    const nodes: DNode[] = []
    for (const s of input.scope) {
      const u = input.catalogOf(input.book)?.find(x => x.id === s.id)
      const items = (u?.skills ?? []).filter(k => k.n > 0).map(k => k.key)
      if (!u || !items.length) continue
      nodes.push({ id: `U_${input.book}_${s.id}`, book: input.book, unit: s.id, unitTitle: u.title, tier: 2, name: u.title, items, weight: s.share, depth: 0 })
    }
    return { nodes, edges: [] }
  }

  const g = input.math
  const byUnit = new Map<string, MathGraph['nodes']>()
  for (const n of g.nodes) byUnit.set(unitKey(n.book, n.unit), [...(byUnit.get(unitKey(n.book, n.unit)) ?? []), n])

  // 範圍內單元＋往前的先備單元（BFS，多帶一層給「考後修復清單」）
  const depthOf = new Map<string, number>()
  const share = new Map<string, number>()
  for (const s of input.scope) { depthOf.set(unitKey(input.book, s.id), 0); share.set(unitKey(input.book, s.id), s.share) }
  const maxDepth = Math.max(1, input.backtrackDepth + (input.backtrackDepth > 0 ? 0 : 1))
  let frontier = [...depthOf.keys()]
  for (let d = 1; d <= maxDepth; d++) {
    const next: string[] = []
    for (const e of g.edges) if (frontier.includes(e.to) && !depthOf.has(e.from)) { depthOf.set(e.from, d); next.push(e.from) }
    frontier = next
  }
  for (const k of depthOf.keys()) touch(k.split(':')[0])

  const nodes: DNode[] = []
  for (const [uk, depth] of depthOf) {
    const [book, unit] = uk.split(':')
    for (const n of byUnit.get(uk) ?? []) {
      const items = n.items.filter(k => (nWith.get(k) ?? 0) > 0)
      if (!items.length) continue
      nodes.push({
        id: n.id, book, unit, unitTitle: unitTitle.get(uk) ?? n.title, tier: n.tier, name: n.name, items, depth,
        weight: depth === 0 ? (share.get(uk) ?? 0) * TIER_SHARE[n.tier] : 0,
      })
    }
  }
  const ids = new Set(nodes.map(n => n.id))
  const nodesOf = (uk: string) => nodes.filter(n => unitKey(n.book, n.unit) === uk).sort((a, b) => a.tier - b.tier)

  const edges: DEdge[] = []
  // 單元內：基礎 → 標準 → 進階
  for (const uk of depthOf.keys()) {
    const ns = nodesOf(uk)
    for (let i = 1; i < ns.length; i++) edges.push({ from: ns[i - 1].id, to: ns[i].id, w: 0.7 })
  }
  // 單元之間：先備單元的「標準」（沒有就最高層）→ 目標單元的「基礎」
  for (const e of g.edges) {
    if (!depthOf.has(e.from) || !depthOf.has(e.to)) continue
    const from = nodesOf(e.from), to = nodesOf(e.to)
    if (!from.length || !to.length) continue
    const src = from.find(n => n.tier === 2) ?? from[from.length - 1]
    if (ids.has(src.id) && ids.has(to[0].id)) edges.push({ from: src.id, to: to[0].id, w: e.strength === 'strong' ? 0.6 : 0.3, reason: e.reason || undefined })
  }
  return { nodes, edges }
}
