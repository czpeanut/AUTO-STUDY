// 模擬驗證：npx tsx scripts/simulate-diagnosis.ts [學生數]
// 用真實的題庫目錄、段考範圍（全台主流）與國中數學診斷圖，跑新舊檢測比較。
import catalog from '../lib/data/catalog.json'
import scopes from '../lib/data/scopes.json'
import math from '../lib/data/diag-math.json'
import { buildDiagGraph, type MathGraph } from '../lib/diag-graph'
import { simulate } from '../lib/diag-sim'
import type { CatalogUnit } from '../lib/placement'

const N = Number(process.argv[2] ?? 300)
const cat = (catalog as unknown as { subjects: Record<string, Record<string, CatalogUnit[]>> }).subjects['數學']
const levels = (scopes as unknown as { levels: Record<string, Record<string, { units: { id: string; share: number }[] }>> }).levels['all:*']
const rows: string[] = []
const totals = { newAcc: 0, oldAcc: 0, newScope: 0, oldScope: 0, newRecall: 0, oldRecall: 0, newItems: 0, oldItems: 0, n: 0 }
for (const [book, seqs] of [['7-1', [1, 2, 3]], ['7-2', [1, 2, 3]], ['8-1', [1, 2, 3]], ['8-2', [1, 2, 3]], ['9-1', [1, 2, 3]], ['9-2', [1, 2]]] as [string, number[]][]) {
  for (const seq of seqs) {
    const [g, s] = book.split('-')
    const slot = levels[`數學|${g}|${s}|${seq}`]
    if (!slot) continue
    const scope = slot.units.filter(u => u.share >= 0.5)
    for (const backtrack of [0, 1, 3]) {
      const { nodes, edges } = buildDiagGraph({ subject: '數學', book, scope, catalogOf: b => cat[b], math: math as unknown as MathGraph, backtrackDepth: backtrack })
      const r = simulate(nodes, edges, N, 7 + seq, { maxItems: backtrack === 0 ? 16 : 20, minItems: 10, backtrack })
      rows.push(`${book} 第${seq}次 回溯${backtrack} | 節點 ${r.scopeNodes}+${r.nodes - r.scopeNodes} | 新 準確 ${r.newer.accuracy} 範圍 ${r.newer.scopeAccuracy} 弱點抓到 ${r.newer.weakRecall} 題數 ${r.newer.items} | 舊 準確 ${r.older.accuracy} 範圍 ${r.older.scopeAccuracy} 弱點抓到 ${r.older.weakRecall} 題數 ${r.older.items}`)
      totals.newAcc += r.newer.accuracy; totals.oldAcc += r.older.accuracy; totals.newScope += r.newer.scopeAccuracy; totals.oldScope += r.older.scopeAccuracy
      totals.newRecall += r.newer.weakRecall; totals.oldRecall += r.older.weakRecall; totals.newItems += r.newer.items; totals.oldItems += r.older.items; totals.n++
    }
  }
}
console.log(rows.join('\n'))
const f = (x: number) => (x / totals.n).toFixed(3)
console.log(`\n平均（${totals.n} 組 × ${N} 位虛擬學生）`)
console.log(`新：全部節點準確 ${f(totals.newAcc)}｜範圍內準確 ${f(totals.newScope)}｜弱點抓到 ${f(totals.newRecall)}｜題數 ${f(totals.newItems)}`)
console.log(`舊：全部節點準確 ${f(totals.oldAcc)}｜範圍內準確 ${f(totals.oldScope)}｜弱點抓到 ${f(totals.oldRecall)}｜題數 ${f(totals.oldItems)}`)

// 拆零件：各段考、回溯 1 層，分別關掉信心度與先備推論
const ab = { full: [0, 0, 0], noConf: [0, 0, 0], noKst: [0, 0, 0], n: 0 }
for (const book of ['7-1', '7-2', '8-1', '8-2', '9-1']) for (const seq of [1, 2, 3]) {
  const [g, s] = book.split('-'); const slot = levels[`數學|${g}|${s}|${seq}`]; if (!slot) continue
  const scope = slot.units.filter(u => u.share >= 0.5)
  const { nodes, edges } = buildDiagGraph({ subject: '數學', book, scope, catalogOf: b => cat[b], math: math as unknown as MathGraph, backtrackDepth: 1 })
  for (const [k, o] of [['full', {}], ['noConf', { noConfidence: true }], ['noKst', { noKst: true }]] as const) {
    const r = simulate(nodes, edges, N, 99 + seq, { maxItems: 20, minItems: 10, backtrack: 1, ...o })
    ab[k][0] += r.newer.scopeAccuracy; ab[k][1] += r.newer.weakRecall; ab[k][2] += r.newer.items
  }
  ab.n++
}
const g2 = (k: 'full' | 'noConf' | 'noKst') => `範圍內準確 ${(ab[k][0] / ab.n).toFixed(3)}｜弱點抓到 ${(ab[k][1] / ab.n).toFixed(3)}｜題數 ${(ab[k][2] / ab.n).toFixed(1)}`
console.log(`\n拆零件（${ab.n} 組）\n完整：${g2('full')}\n關掉信心度：${g2('noConf')}\n關掉先備推論：${g2('noKst')}`)
