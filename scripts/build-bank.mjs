#!/usr/bin/env node
// 從 OLE-QS 官方匯出檔（data/export/，見 OLE-QS docs/USING_THE_BANK.md）產生：
//   data/pool/<科目>-<冊>.json     題目池＋能力目錄（不進版控，建置時產生）
//   lib/data/catalog.json          能力目錄（科目 → 冊 → 單元 → 能力，含題數；不含題目，進版控）
//   lib/data/scopes.json           段考範圍統計：學校／縣市／全台三層，各次段考各單元的出現率（只有統計，進版控）
//
// 用法：
//   node scripts/build-bank.mjs                 # 自動找匯出檔：--export → $OLEQS_EXPORT → ../OLE-QS/data/export → 從 GitHub 下載
//   node scripts/build-bank.mjs --if-missing    # 題目池已存在就跳過（npm prebuild 用）
//
// 只讀 OLE-QS，不寫回。題目收錄條件：
//   - 不是 rejected；有單元；科目是 數學／國文／英語 或 自然、社會的分科
//   - 答案可靠：原卷答案卷（answer_key_vlm、source_answer_key）或兩模型一致（ai:gemini+qwen），且不是 disputed（答案卷與模型不一致）
//   - 選擇題：2–5 個選項、單一答案且對得上選項；填充／計算題：有文字答案
//   - 題幹寫「如圖」卻沒有附圖的排除；題幹＋選項完全相同的只留一題
//
// 能力（skill）：數學用題型 `<冊>_<單元>:<題型>`；其他科 OLE-QS 還沒有題型（docs/BACKLOG.md A1），
// 先用單元 `<冊>_<單元>:U`；國文、社會各版本課次不同，單元前面再加版本 `<冊>_<版本>/<單元>:U`。
//
// 補標（data/overlay/，docs/BACKLOG.md A4／A5，scripts/import-overlay.py 產生）：
//   hold.json               答案待查的題目（人工加）：不再抽到、不產生講解
//   english-publisher.json  英語卷的版本 → 段考範圍可以分版本統計（英語單元是文法主題，各版本共用，單元不加版本）
//   chinese-units.json      國文缺單元的題目補上「版本＋課次」→ 只進題目池，不算進段考範圍統計
//                           （常是別版本課文當課外閱讀，算進去會讓範圍推算混進別的版本）

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import readline from 'node:readline'
import crypto from 'node:crypto'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const POOL_DIR = path.join(ROOT, 'data', 'pool')
const CATALOG = path.join(ROOT, 'lib', 'data', 'catalog.json')
const SCOPES = path.join(ROOT, 'lib', 'data', 'scopes.json')
const CACHE = path.join(ROOT, '.cache', 'oleqs-export')
const RAW = 'https://raw.githubusercontent.com/czpeanut/OLE-QS/main/data/export'
const FILES = ['manifest.json', 'questions.jsonl.gz', 'taxonomy/math_patterns.json']

const OVERLAY = path.join(ROOT, 'data', 'overlay')
const RELIABLE = new Set(['answer_key_vlm', 'source_answer_key', 'ai:gemini+qwen'])
const FIGURE_WORDS = /如圖|下圖|右圖|左圖|附圖|上圖|圖中|圖\s*[(（]?[一二三四五六七八九十\d]/
/** 各版本節次對齊的科目：單元不分版本 */
const ALIGNED = new Set(['數學', '理化', '生物', '地科'])
const SUBJECTS = ['數學', '國文', '英語', '理化', '生物', '地科', '歷史', '地理', '公民']

const args = process.argv.slice(2)
const argVal = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined }

/** 下載題庫檔：網路偶爾會斷，最多試 4 次（404 之類重試也沒用的直接報錯） */
async function download(f) {
  for (let n = 1; ; n++) {
    let why, retry = true
    try {
      const res = await fetch(`${RAW}/${f}`, { signal: AbortSignal.timeout(60_000) })
      if (res.ok) return new Response(await res.arrayBuffer())
      why = `HTTP ${res.status}`
      retry = res.status === 429 || res.status >= 500
    } catch (e) { why = e.cause?.code ?? e.message }
    if (!retry || n >= 4) throw new Error(`下載 ${f} 失敗：${why}`)
    console.warn(`下載 ${f} 失敗（${why}），重試 ${n}/3`)
    await new Promise(r => setTimeout(r, 2000 * n))
  }
}

async function locateExport() {
  const cand = [argVal('--export'), process.env.OLEQS_EXPORT, path.join(ROOT, '..', 'OLE-QS', 'data', 'export'), CACHE].filter(Boolean)
  for (const d of cand) if (FILES.every(f => fs.existsSync(path.join(d, f)))) return d
  console.log(`找不到 OLE-QS 匯出檔，從 GitHub 下載到 ${path.relative(ROOT, CACHE)}/ …`)
  for (const f of FILES) {
    const res = await download(f)
    fs.mkdirSync(path.dirname(path.join(CACHE, f)), { recursive: true })
    fs.writeFileSync(path.join(CACHE, f), Buffer.from(await res.arrayBuffer()))
  }
  return CACHE
}

async function* readQuestions(dir) {
  const rl = readline.createInterface({ input: fs.createReadStream(path.join(dir, 'questions.jsonl.gz')).pipe(zlib.createGunzip()), crlfDelay: Infinity })
  for await (const line of rl) if (line.trim()) yield JSON.parse(line)
}

// 國文「第十二課」等用中文數字排序
const CN = { 一: 1, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10 }
function cnNum(t) {
  if (t.includes('十')) { const [a, b] = t.split('十'); return (a ? CN[a] ?? 1 : 1) * 10 + (b ? CN[b] ?? 0 : 0) }
  return CN[t] ?? 0
}
function unitSortKey(code) {
  const m = code.match(/第([一二三四五六七八九十]+)課/)
  if (m) return [1, cnNum(m[1]), code]
  const n = code.match(/^(?:L|Lesson\s*)?(\d+)$/i)
  if (n) return [0, Number(n[1])]
  if (/^[\d-]+$/.test(code)) return [0, ...code.split('-').map(Number)]
  return [2, code]
}
const cmpUnit = (a, b) => {
  const x = unitSortKey(a), y = unitSortKey(b)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if (x[i] === y[i]) continue
    if (x[i] === undefined) return -1
    if (y[i] === undefined) return 1
    return typeof x[i] === 'number' && typeof y[i] === 'number' ? x[i] - y[i] : String(x[i]).localeCompare(String(y[i]))
  }
  return 0
}

const subjOf = q => q.sub_subject || q.subject
/** 單元識別：對齊科目只用代號；其他科有版本就加版本前綴 */
const unitIdOf = (subj, q) => (ALIGNED.has(subj) || !q.unit?.publisher ? q.unit.code : `${q.unit.publisher}/${q.unit.code}`)
const r3 = x => Math.round(x * 1000) / 1000
const inc = (m, k, n = 1) => m.set(k, (m.get(k) ?? 0) + n)

async function main() {
  if (args.includes('--if-missing') && fs.existsSync(POOL_DIR) && fs.readdirSync(POOL_DIR).some(f => f.endsWith('.json'))) {
    console.log('題目池已存在，略過（要重建請執行 npm run bank）')
    return
  }
  const dir = await locateExport()
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'))
  const patterns = JSON.parse(fs.readFileSync(path.join(dir, 'taxonomy/math_patterns.json'), 'utf8'))
  const source = `czpeanut/OLE-QS data/export @ ${manifest.exported_at}`
  const readOverlay = f => { const p = path.join(OVERLAY, f); return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : {} }
  const enPub = readOverlay('english-publisher.json').papers ?? {}
  const hold = readOverlay('hold.json')
  const zhUnit = readOverlay('chinese-units.json').questions ?? {}
  const titleOf = new Map()   // 國文 `版本|冊|課次` → 課名（從題庫裡有標的題目來）
  const pending = []          // 補標的國文題，等課名收齊再處理
  console.log(`OLE-QS 匯出檔：${manifest.exported_at}，${manifest.questions} 題`)

  const papers = new Map()     // paper_id → { subj, city, school, year, grade, sem, seq, units: Map(unitId→n), pubs: Map, total }
  const units = new Map()      // `${subj}|${book}|${unitId}` → { title, chapter, skills: Map(skill → {type,name,desc}) }
  const pool = new Map()       // `${subj}-${book}` → []
  const skillN = new Map()     // skill → 題數（進題目池的）
  const seen = new Set()
  const skipped = new Map()
  const skip = why => inc(skipped, why)

  let added = 0
  const all = async function* () { for await (const q of readQuestions(dir)) yield q; for (const q of pending) yield q }
  for await (const q of all()) {
    if (q.status === 'rejected') continue
    const subj = subjOf(q)
    if (!SUBJECTS.includes(subj)) { skip('自然／社會沒有分科'); continue }
    if (subj === '國文' && q.unit?.code && q.unit.publisher) titleOf.set(`${q.unit.publisher}|${q.grade}-${q.semester}|${q.unit.code}`, q.unit)
    if (!q.unit?.code && zhUnit[q.id] && !q._overlay) {
      const [publisher, code] = zhUnit[q.id]
      pending.push({ ...q, _overlay: true, unit: { publisher, subject: subj, code } })
      continue
    }
    if (q._overlay) {
      const u = titleOf.get(`${q.unit.publisher}|${q.grade}-${q.semester}|${q.unit.code}`)
      q.unit = { ...q.unit, title: u?.title ?? '', chapter: u?.chapter ?? '' }
      added++
    }
    if (!q.unit?.code) { skip('沒有單元'); continue }
    const book = `${q.grade}-${q.semester}`
    const unitId = unitIdOf(subj, q)

    // 段考範圍統計（所有題目都算，不管能不能進題目池；補標的國文題不算）
    let p = q._overlay ? { units: new Map(), pubs: new Map(), total: 0 } : papers.get(q.paper_id)
    if (!p) {
      p = { subj, city: q.city ?? '', school: `${q.city ?? ''}|${q.school_short ?? q.school ?? ''}`, short: q.school_short ?? '', full: q.school ?? '', year: q.year, grade: q.grade, sem: q.semester, seq: q.exam_seq, units: new Map(), pubs: new Map(), total: 0 }
      papers.set(q.paper_id, p)
    }
    inc(p.units, unitId); inc(p.pubs, q.unit.publisher ?? (subj === '英語' ? enPub[q.paper_id] : '') ?? ''); p.total++

    // 能力
    const uk = `${subj}|${book}|${unitId}`
    if (!units.has(uk)) units.set(uk, { title: q.unit.title ?? '', chapter: q.unit.chapter ?? '', skills: new Map() })
    let type = 'U', name = q.unit.title ?? unitId, desc = ''
    if (subj === '數學') {
      const cat = patterns[`${book}_${q.unit.code}`]
      const code = q.pattern?.key?.split(':')[1]
      const t = cat?.types?.find(x => x.code === code)
      if (t) { type = t.code; name = t.name; desc = t.desc ?? '' } else { type = 'OTHER'; name = '其他題型'; desc = '題型目錄歸不進去的題目' }
    }
    const skill = `${book}_${unitId}:${type}`
    if (!units.get(uk).skills.has(skill)) units.get(uk).skills.set(skill, { type, name, desc })

    // 題目池
    if (q.answer_status === 'disputed') { skip('答案有爭議（答案卷與模型不一致）'); continue }
    if (!RELIABLE.has(q.answer_source)) { skip('答案不夠可靠或沒有答案'); continue }
    const stem = (q.stem ?? '').trim()
    const images = (q.images ?? []).map(i => i.file)
    const shared = (q.shared_images ?? []).map(i => i.file)
    if (FIGURE_WORDS.test(stem) && !images.length && !shared.length) { skip('題幹要圖卻沒有附圖'); continue }
    const opts = q.options ?? []
    let kind, answer
    if (opts.length) {
      const labels = opts.map(o => String(o.label ?? '').trim())
      if (!Array.isArray(q.answer) || q.answer.length !== 1 || !labels.includes(String(q.answer[0]).trim()) || opts.length < 2 || opts.length > 5) {
        skip('答案對不上選項'); continue
      }
      kind = 'choice'; answer = labels.indexOf(String(q.answer[0]).trim())
    } else if (Array.isArray(q.answer) && q.answer.length && q.answer.every(a => String(a).trim())) {
      kind = q.format === 'apply' || q.type === 'calc' ? 'calc' : 'fill'; answer = q.answer.map(a => String(a).trim())
    } else { skip('沒有答案'); continue }
    const h = crypto.createHash('sha1').update([q.group_stem ?? '', stem, ...opts.map(o => o.text ?? '')].map(s => s.replace(/\s+/g, '')).join('\x1f')).digest('hex')
    if (seen.has(h)) { skip('重複題'); continue }
    seen.add(h)

    const key = `${subj}-${book}`
    if (!pool.has(key)) pool.set(key, [])
    const rec = {
      id: q.id, skill, unit: unitId, kind, difficulty: q.difficulty ?? null, stem,
      options: opts.map(o => String(o.text ?? '').trim()), answer,
      answerStatus: q.answer_source === 'ai:gemini+qwen' ? 'ai_generated' : 'verified',
      cite: `[${[q.city, q.school_short, q.year].filter(Boolean).join(' ')}]`,
    }
    if (images.length) rec.images = images
    if (opts.some(o => o.image)) rec.optionImages = opts.map(o => o.image ?? null)
    if (q.group_id) { rec.groupId = q.group_id; rec.groupStem = q.group_stem ?? ''; if (shared.length) rec.sharedImages = shared; if (q.shared_text) rec.sharedText = q.shared_text }
    // 答案待查：留在題目池（進行中的檢測、舊教材還查得到），但不再抽到
    if (Object.hasOwn(hold, q.id)) { rec.hold = true; pool.get(key).push(rec); skip('答案待查，暫停使用'); continue }
    pool.get(key).push(rec)
    inc(skillN, skill)
  }

  // ── 題目池＋能力目錄 ──
  fs.mkdirSync(POOL_DIR, { recursive: true })
  for (const f of fs.readdirSync(POOL_DIR)) if (f.endsWith('.json')) fs.unlinkSync(path.join(POOL_DIR, f))
  const catalog = {}
  for (const [uk, u] of units) {
    const [subj, book, unitId] = uk.split('|')
    const skills = [...u.skills.entries()].map(([key, s]) => ({ key, ...s, n: skillN.get(key) ?? 0 }))
      .sort((a, b) => (a.type === 'OTHER') - (b.type === 'OTHER') || a.type.localeCompare(b.type))
    ;((catalog[subj] ??= {})[book] ??= []).push({ id: unitId, title: u.title, chapter: u.chapter, skills })
  }
  for (const subj of Object.keys(catalog)) for (const book of Object.keys(catalog[subj])) {
    catalog[subj][book].sort((a, b) => cmpUnit(a.id.split('/').pop(), b.id.split('/').pop()) || a.id.localeCompare(b.id))
  }
  let total = 0
  for (const [key, qs] of [...pool.entries()].sort()) {
    const subj = key.slice(0, key.indexOf('-')), book = key.slice(key.indexOf('-') + 1)
    qs.sort((a, b) => cmpUnit(a.unit.split('/').pop(), b.unit.split('/').pop()) || a.skill.localeCompare(b.skill) || a.id.localeCompare(b.id))
    fs.writeFileSync(path.join(POOL_DIR, `${key}.json`), JSON.stringify({ source, subject: subj, book, units: catalog[subj]?.[book] ?? [], questions: qs }))
    total += qs.length
  }
  const bySubj = new Map()
  for (const [key, qs] of pool) inc(bySubj, key.split('-')[0], qs.length)
  console.log(`補標：英語 ${Object.keys(enPub).length} 份卷有版本；國文補單元 ${added} 題`)
  console.log(`題目池共 ${total} 題 → ${path.relative(ROOT, POOL_DIR)}/`)
  for (const s of SUBJECTS) console.log(`  ${s}：${bySubj.get(s) ?? 0} 題`)
  for (const [k, v] of [...skipped.entries()].sort((a, b) => b[1] - a[1])) console.log(`  排除 ${v} 題：${k}`)
  fs.writeFileSync(CATALOG, JSON.stringify({ source, note: '由 scripts/build-bank.mjs 產生，請勿手改。n = 進題目池的題數', subjects: catalog }))

  // ── 段考範圍：學校／縣市／全台 ──
  // 一份卷某單元只 1 題且不到 5% → 視為雜訊（歸類誤差或複習題）
  const groups = new Map()   // level → slot → { docs: [...unitSets], years: Set, pubs: Map }
  const schools = new Map()  // 縣市|簡稱 → { city, short, names: Map(全名→n), papers, subjects: Map(subj → Map(pub→n)) }
  for (const p of papers.values()) {
    if (p.total < 5 || !p.seq) continue
    const own = new Set([...p.units.entries()].filter(([, c]) => c >= 2 || c / p.total >= 0.05).map(([k]) => k))
    const pub = ALIGNED.has(p.subj) ? '*' : ([...p.pubs.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '*')
    const slot = `${p.subj}|${p.grade}|${p.sem}|${p.seq}`
    const levels = [`school:${p.school}`, `city:${p.city}|${pub}`, `all:${pub}`]
    if (pub !== '*') levels.push(`city:${p.city}|*`, 'all:*')
    for (const lv of levels) {
      if (!groups.has(lv)) groups.set(lv, new Map())
      const g = groups.get(lv)
      if (!g.has(slot)) g.set(slot, { docs: [], years: new Set(), pubs: new Map() })
      const s = g.get(slot)
      s.docs.push(own); s.years.add(p.year); inc(s.pubs, pub)
    }
    if (!schools.has(p.school)) schools.set(p.school, { city: p.city, short: p.short, names: new Map(), papers: 0, subjects: new Map() })
    const sc = schools.get(p.school)
    sc.papers++; inc(sc.names, p.full)
    if (!sc.subjects.has(p.subj)) sc.subjects.set(p.subj, new Map())
    inc(sc.subjects.get(p.subj), pub)
  }
  const title = (subj, grade, sem, unitId) => units.get(`${subj}|${grade}-${sem}|${unitId}`)?.title ?? ''
  const levelsOut = {}
  for (const [lv, slots] of groups) {
    for (const [slot, s] of slots) {
      // 學校層 1 份卷就收（同校歷屆最準）；縣市、全台至少 3 份
      if (!lv.startsWith('school:') && s.docs.length < 3) continue
      const [subj, grade, sem] = slot.split('|')
      const cnt = new Map()
      for (const d of s.docs) for (const k of d) inc(cnt, k)
      const list = [...cnt.entries()].filter(([, c]) => c / s.docs.length >= 0.1)
        .map(([id, c]) => ({ id, title: title(subj, grade, sem, id), share: r3(c / s.docs.length) }))
        .sort((a, b) => cmpUnit(a.id.split('/').pop(), b.id.split('/').pop()))
      ;(levelsOut[lv] ??= {})[slot] = { docs: s.docs.length, years: [...s.years].sort(), units: list }
    }
  }
  const schoolList = [...schools.entries()].map(([id, s]) => ({
    id, city: s.city, short: s.short, name: [...s.names.entries()].sort((a, b) => b[1] - a[1])[0][0], papers: s.papers,
    publishers: Object.fromEntries([...s.subjects.entries()].map(([subj, m]) => [subj, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]]).filter(([, p]) => p !== '*')),
  })).sort((a, b) => a.city.localeCompare(b.city) || a.short.localeCompare(b.short))
  fs.writeFileSync(SCOPES, JSON.stringify({
    source,
    note: 'share = 該段考時段的考卷中出現此單元的比例。level：school:<縣市>|<簡稱>、city:<縣市>|<版本>、all:<版本>（* = 不分版本）。slot：科目|年級|學期|第幾次。由 scripts/build-bank.mjs 產生，請勿手改；只有統計數字，不含題目。',
    schools: schoolList,
    levels: levelsOut,
  }))
  console.log(`段考範圍：${schoolList.length} 所學校、${Object.keys(levelsOut).length} 個統計層 → ${path.relative(ROOT, SCOPES)}`)
}

main().catch(e => { console.error(e); process.exit(1) })
