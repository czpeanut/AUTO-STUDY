#!/usr/bin/env node
// 零依賴動態板書預產腳本驗證與品質評分 CLI
// 用法：node tools/board-pregen/validate.mjs <file-or-dir> [--strict]
import fs from 'node:fs'
import path from 'node:path'

const CUE_RE = /\[\[@([a-zA-Z0-9_-]{1,24})\]\]/g
const ID_RE = /^[a-zA-Z0-9_-]{1,24}$/
const COLORS = new Set(['white', 'yellow', 'sky', 'red', 'emerald'])
const DIAGRAM_OPS = new Set([
  'visual', 'cross', 'plot', 'vector',
  'flow', 'wave', 'circuit', 'reaction',
  'optics', 'balance', 'energy', 'thermo', 'motion', 'model', 'solid',
  'grammar', 'timeline', 'compare',
])
const ALL_OPS = new Set([
  'title', 'line', 'note', 'answer', 'tip', 'mark', 'point', 'clear', 'eq', 'card', 'derive',
  ...DIAGRAM_OPS,
])

const opCost = op => {
  if (op.op === 'mark' || op.op === 'point' || op.op === 'clear') return 0
  if (op.op === 'eq' || op.op === 'card') return 2
  if (op.op === 'derive') return 3
  return DIAGRAM_OPS.has(op.op) ? 4 : 1
}

function stripCues(s) {
  return String(s || '').replace(CUE_RE, '').replace(/[^\S\n]{2,}/g, ' ').trim()
}

function validateScript(entry, label) {
  const raw = entry?.raw && typeof entry.raw === 'object' ? entry.raw : entry
  const errors = []
  const warnings = []
  let score = 100

  if (!raw || typeof raw !== 'object') {
    return { label, ok: false, score: 0, errors: ['腳本根節點必須為物件'], warnings }
  }
  if (!raw.title || typeof raw.title !== 'string') {
    errors.push('缺少 title')
  }
  const beats = Array.isArray(raw.beats) ? raw.beats : []
  if (beats.length < 2 || beats.length > 10) {
    errors.push(`beats 數量須為 2–10 段（目前 ${beats.length} 段）`)
  } else if (beats.length < 3) {
    warnings.push('建議至少 3 段 beats，節奏會更完整（-5 分）')
    score -= 5
  }

  let budget = 14
  const idCosts = new Map()
  let usedDiagram = false
  let hasEnding = false
  let totalCued = 0
  let totalCueable = 0

  beats.forEach((b, bi) => {
    const prefix = `Beat #${bi + 1}`
    const say = typeof b?.say === 'string' ? b.say : ''
    const plain = stripCues(say)
    if (!plain) errors.push(`${prefix}: say 不可為空`)
    if (say.length > 240) errors.push(`${prefix}: say 含錨點超過 240 字（目前 ${say.length}）`)
    if (plain.length > 160) warnings.push(`${prefix}: 純旁白超過 160 字可能被截斷（目前 ${plain.length}）`)
    if (/各位同學|同學們|大家|你們/.test(plain)) {
      warnings.push(`${prefix}: 旁白出現團班用語（請改用一對一「你」）（-5 分）`)
      score -= 5
    }

    const cuesInSay = new Set([...say.matchAll(CUE_RE)].map(m => m[1]))
    const board = Array.isArray(b?.board) ? b.board : []
    if (board.length > 8) errors.push(`${prefix}: 單段 board 超過 8 個（目前 ${board.length}）`)

    let contentCount = 0
    board.forEach((op, oi) => {
      if (!op || typeof op !== 'object' || !ALL_OPS.has(op.op)) {
        errors.push(`${prefix} op #${oi + 1}: 無效的 op (${op?.op})`)
        return
      }
      if (op.id && !ID_RE.test(op.id)) errors.push(`${prefix} op #${oi + 1}: id "${op.id}" 格式不合法`)
      if (op.color && !COLORS.has(op.color)) errors.push(`${prefix} op #${oi + 1}: 不支援的 color "${op.color}"`)

      const cost = opCost(op)
      if (op.op === 'clear') {
        const keep = new Set(Array.isArray(op.keep) ? op.keep : [])
        let kept = 0
        for (const [k, c] of [...idCosts.entries()]) {
          if (keep.has(k)) kept += c
          else idCosts.delete(k)
        }
        budget = Math.max(0, 14 - Math.min(14, kept))
        return
      }

      if (cost > 0) {
        contentCount++
        if (contentCount > 4) errors.push(`${prefix}: 單段內容型 op 超過 4 個（第 ${contentCount} 個將被丟棄）`)
        if (budget < cost) errors.push(`${prefix} (${op.op}): 畫面預算不足（剩 ${budget}，需要 ${cost}），請先加 clear 清場`)
        budget = Math.max(0, budget - cost)
        if (op.id) idCosts.set(op.id, cost)
      }

      if (DIAGRAM_OPS.has(op.op) || op.op === 'eq') usedDiagram = true
      if (op.op === 'answer' || op.op === 'tip') hasEnding = true
      if (DIAGRAM_OPS.has(op.op) && op.zone !== 'left') {
        warnings.push(`${prefix} (${op.op}): 圖表建議加 "zone":"left" 以啟用左圖右式（-5 分）`)
        score -= 5
      }
      if (op.id && cost > 0) {
        totalCueable++
        if (cuesInSay.has(op.id)) totalCued++
      }

      // 模組必要欄位檢查
      if (op.op === 'eq' && (!Array.isArray(op.lhs) || !Array.isArray(op.rhs) || !op.lhs.length || !op.rhs.length)) {
        errors.push(`${prefix} (eq): 須有非空 lhs 與 rhs`)
      }
      if (op.op === 'flow' && (!Array.isArray(op.nodes) || op.nodes.length < 2)) {
        errors.push(`${prefix} (flow): nodes 至少須 2 個`)
      }
      if (op.op === 'grammar' && (!Array.isArray(op.tokens) || !op.tokens.length)) {
        errors.push(`${prefix} (grammar): tokens 不可為空`)
      }
      if (op.op === 'timeline' && (!Array.isArray(op.events) || !op.events.length)) {
        errors.push(`${prefix} (timeline): events 不可為空`)
      }
      if (op.op === 'compare' && (!op.leftTitle || !op.rightTitle || !Array.isArray(op.pairs) || !op.pairs.length)) {
        errors.push(`${prefix} (compare): 須有 leftTitle, rightTitle, pairs`)
      }
    })
  })

  if (!usedDiagram) {
    warnings.push('未使用任何進階動畫模組（僅有純文字，建議依科目補上 eq/plot/vector/flow/grammar 等）（-20 分）')
    score -= 20
  }
  if (!hasEnding) {
    warnings.push('缺少 answer 或 tip 收尾（-5 分）')
    score -= 5
  }
  if (totalCueable > 0 && totalCued === 0) {
    warnings.push('旁白完全未使用 [[@id]] 時間錨點，音畫同步效果較弱（-15 分）')
    score -= 15
  }

  score = Math.max(0, Math.min(100, score))
  return { label, ok: errors.length === 0, score, errors, warnings }
}

function collectFiles(target) {
  const stat = fs.statSync(target)
  if (stat.isFile()) return [target]
  const out = []
  for (const name of fs.readdirSync(target)) {
    const full = path.join(target, name)
    if (fs.statSync(full).isDirectory()) out.push(...collectFiles(full))
    else if (name.endsWith('.json')) out.push(full)
  }
  return out
}

const args = process.argv.slice(2)
const strict = args.includes('--strict')
const targetArg = args.find(a => !a.startsWith('--'))

if (!targetArg) {
  console.error('用法：node tools/board-pregen/validate.mjs <file-or-dir> [--strict]')
  process.exit(2)
}

const files = collectFiles(path.resolve(targetArg))
let failed = false

for (const file of files) {
  const data = JSON.parse(fs.readFileSync(file, 'utf8'))
  const list = Array.isArray(data) ? data : [data]
  list.forEach((item, idx) => {
    const label = `${path.basename(file)}${list.length > 1 ? `[${idx}]` : ''} (${item.id || item.title || item.raw?.title || 'untitled'})`
    const res = validateScript(item, label)
    const status = res.ok ? 'PASS' : 'FAIL'
    console.log(`[${status}] ${res.label} — 品質分數: ${res.score}/100`)
    res.errors.forEach(e => console.log(`  ✖ ERROR: ${e}`))
    res.warnings.forEach(w => console.log(`  ▲ WARN:  ${w}`))
    if (!res.ok || (strict && res.score < 70)) failed = true
  })
}

process.exit(failed ? 1 : 0)
