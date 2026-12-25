import 'server-only'
import { boardSpecFor, cleanScript, SAY_MAX, type LessonKind, type Script, type Strategy } from '@/lib/board'
import { dropDangling, droppedOps, fillCues, keepQuizzes, reviewScript } from '@/lib/board-check'
import HOLD from '@/data/overlay/hold.json'
import CUBES from '@/lib/data/cube-figures.json'
import { VISUAL_SPEC } from '@/lib/concept'
import { generateWithRetry } from '@/lib/gemini'
import { safeJsonParse } from '@/lib/json'
import { protectLatexInJson } from '@/lib/mathify'
import { fetchAsset, oleqsConfigured } from '@/lib/oleqs'
import { markSegments } from '@/lib/segments'
import { LETTERS } from '@/lib/workbook'
import { AI_MODEL } from '@/lib/workbook-server'

// 講解腳本的產生流程：先解題（答案要跟題庫一樣）→ 依詳解寫腳本 → 程式檢查數學、章節、圖 → 有問題請 AI 改一次
// → 隨堂小考另外盲解一次，答案對不上的小考拿掉。整個流程要在 route 的 maxDuration（150 秒）內結束。

export type LessonQuestion = { qid: string; stem: string; options: string[]; answer: number; images?: string[]; optionImages?: (string | null)[] }
/** 驗證過的詳解：answer 已經跟題庫比對過 */
export type Solution = { given: string; goal: string; idea: string; steps: { do: string; why: string }[]; check: string; trap: string }
type Part = string | { inlineData: { data: string; mimeType: string } }

const BUDGET_MS = 135_000
const optText = (q: LessonQuestion) => q.options.map((o, i) => `(${LETTERS[i]})${o || (q.optionImages?.[i] ? '（見選項圖）' : '')}`).join(' ')
const parse = (raw: string) => safeJsonParse(protectLatexInJson(raw))
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

const PERSONA = `你是「沂彥」，台灣國中家教，穿深灰色三件式西裝，溫和、沉穩、講解清楚，偶爾一點幽默。用繁體中文、台灣用語。
這是一對一家教：你坐在一位學生旁邊，看著他的題目跟他說話。
- 只稱呼「你」，不要說「同學們」「大家」「各位」「很多同學」，不要有「今天這堂課」「下課前」這類團班上課的說法
- 像聊天一樣講：可以問他「你看這裡，是不是…？」，再接著講
- 針對他自己的狀況說，不要對全班喊話式的開場或總結`

async function ask(parts: Part[], deadline: number, opt: { max: number; think: number; temperature: number }): Promise<string> {
  const left = deadline - Date.now()
  return generateWithRetry(parts, {
    model: AI_MODEL, timeoutMs: Math.min(opt.max, left), totalBudgetMs: left, thinkingBudget: opt.think,
    generationConfig: { responseMimeType: 'application/json', temperature: opt.temperature },
  })
}

/** 題目附圖（最多 3 張）和選項圖給 AI 看；抓不到就不附 */
async function imageParts(q: LessonQuestion): Promise<Part[]> {
  if (!oleqsConfigured()) return []
  const files = [
    ...(q.images ?? []).slice(0, 3).map(f => ({ f, name: '題目附圖' })),
    ...(q.optionImages ?? []).flatMap((f, i) => (f ? [{ f, name: `選項 (${LETTERS[i]}) 的圖` }] : [])),
  ]
  const got = await Promise.all(files.map(async ({ f, name }): Promise<Part[]> => {
    try {
      const r = await fetchAsset(f)
      if (!r.ok) return []
      return [`${name}：`, { inlineData: { data: Buffer.from(await r.arrayBuffer()).toString('base64'), mimeType: r.headers.get('content-type')?.split(';')[0] ?? 'image/png' } }]
    } catch { return [] }
  }))
  return got.flat()
}

/** 先把題目解對：最多兩次，答案跟題庫不同就不用 */
async function solve(subject: string, q: LessonQuestion, images: Part[], deadline: number, note = ''): Promise<Solution | null> {
  const prompt = `你是台灣國中${subject}老師。請仔細解這題，每一步都驗算，最後才決定答案。

題目：${q.stem.slice(0, 1200)}
選項：${optText(q)}
${note}

數學式用 $…$。只輸出 JSON，欄位順序照下面：
{"given":"已知條件","goal":"要求什麼","idea":"用哪個觀念、為什麼想到它","steps":[{"do":"這一步做什麼（含完整算式）","why":"理由"}],"check":"怎麼驗算（代回去或換方法）","trap":"這題最容易錯在哪","answer":"選項字母"}`
  for (const think of [2048, 6144]) {
    if (deadline - Date.now() < 20_000) break
    const o = (parse(await ask([prompt, ...images], deadline, { max: 45_000, think, temperature: 0.2 })) ?? {}) as Record<string, unknown>
    const letter = str(o.answer, 8).toUpperCase().replace(/[^A-E]/g, '')
    if (letter.length !== 1 || 'ABCDE'.indexOf(letter) !== q.answer) continue
    const steps = (Array.isArray(o.steps) ? o.steps : []).slice(0, 8).map(s => ({ do: str(s?.do, 300), why: str(s?.why, 160) })).filter(s => s.do)
    if (steps.length) return { given: str(o.given, 300), goal: str(o.goal, 200), idea: str(o.idea, 300), steps, check: str(o.check, 300), trap: str(o.trap, 300) }
  }
  return null
}

const SHAPE: Record<LessonKind, string> = {
  concept: `這是「課本式觀念課」，像課本的一節：從現象帶出觀念，再用例題示範。7–9 段（beats），每段標 part，順序：
1. hook 生活引入：一個具體的生活情境或問題，讓他想知道答案（1 段）
2. concept 觀念說明：從情境推出觀念，不要直接背定義；用 card 寫出精確的定義、性質或公式，每個符號的意思都講到（2 段）
3. explore 動手觀察：用會動的圖看出規律（plot 的 param、motion 或這科最合適的動畫），旁白說「你看，它變大的時候…」，講完圖停下來 quiz（1–2 段）
4. example 例題示範：先 clear 換幕，說明怎麼想到做法，再一步一步解（1–2 段）
5. mistake 常見錯誤：錯在哪、為什麼會這樣想、怎麼避免（1 段）
6. summary 重點整理：card（kind 用 keypoint）收成 2–4 行，最後 quiz 一題確認（1 段）`,
  solve: `這是「一題的完整解題」，像課本例題加上老師的想法。6–8 段（beats），每段標 part，順序：
1. analyze 讀懂題目：把已知和要求的寫在黑板上，能畫圖就先畫圖（1 段）
2. concept 觀念說明：這題要用的定義、性質或公式用 card 寫出來，說為什麼會想到它（1 段）
3. solve 逐步解題：每一步都說「做什麼」和「為什麼可以這樣做」，算式用 derive 或 eq，不跳步（2–3 段，中間可以 quiz 問他下一步）
4. verify 驗算：代回去或換個方法確認，並用 answer 寫出答案（1 段）
5. mistake 常見錯誤：這題最容易錯的地方（1 段，可省略）
6. summary 重點整理：下次看到同類題怎麼判斷、怎麼做，用 card（keypoint）（1 段）`,
}

const RULES = (subject: string | undefined) => `規則：
- 每段 say 2–4 句、60–${SAY_MAX - 40} 字，口語但用詞精確；不用 Markdown、不條列。數學式用 $…$（會自動轉成唸法）。講到黑板上某個東西時，在那個詞前面插 [[@id]]，畫面會剛好在那時出現。黑板上每一個東西都要在旁白裡有自己的 [[@id]]，而且順序跟 board 一樣。[[@id]] 本身不會唸出來，拿掉它句子也要通順（寫「叫做[[@c1]]操縱變因」，不能寫「叫做[[@c1]]，」）
- 只用國中課本教過的觀念、公式和名詞，不要出現高中以上的公式
- 旁白要說出理由和想法，不要只唸黑板上的字
- emo 從 smile／happy／surprised／explain／think／shy／sad 擇一
- 每一段都要有板書動作；板書跟著旁白走，同一個東西不要重畫，換主題用 clear
- 幾何記號照課本：線段（長度）寫 $\\overline{AB}$，直線 $\\overleftrightarrow{AB}$，射線 $\\overrightarrow{AB}$，弧 $\\overparen{AB}$，三角形 $\\triangle ABC$，角 $\\angle ABC$；derive 的 tex 也一樣
- 每個算式都要算對；函數圖上標的點要真的在圖形上
- quiz（隨堂小考，寫在 beat 裡，整份 1–2 個）：講完這段停下來問他一題，要用剛講的觀念才答得出來，不能直接問例題的答案。格式 "quiz":{"q":"…","options":["…","…","…"],"answer":"B","why":"為什麼"}，2–4 個選項、只有一個對
- 板書規格：${boardSpecFor(subject)}
- visual 圖解格式：${VISUAL_SPEC.replace(/\n/g, ' ')}`

const JSON_SHAPE = '{"title":"…","beats":[{"part":"…","say":"…","emo":"explain","board":[{"op":"title","id":"t1","text":"…"}],"quiz":{…}}]}'

const SOLID_RE = /正方體|角柱|圓柱|柱體|角錐|圓錐|錐體|四面體|三視圖|[上前右]視圖|立體圖/

/** 積木圖 AI 常看錯：核對過的題目（lib/data/cube-figures.json）直接套用正確排法，沒核對過的附圖不畫 */
export function fixCubes(raw: Record<string, unknown>, rows: number[][] | null) {
  for (const b of Array.isArray(raw.beats) ? raw.beats : []) {
    if (!Array.isArray(b?.board)) continue
    b.board = b.board.flatMap((o: Record<string, unknown> | null) => (o?.op !== 'solid' || o.kind !== 'cubes' ? [o] : rows ? [{ ...o, rows }] : []))
  }
}

/** 寫腳本 → 檢查 → 有問題改一次；回傳問題最少的一份。clean＝數學檢查全過，可以進快取 */
async function write(prompt: string, images: Part[], opt: { kind?: LessonKind; strategy: Strategy; strict: boolean; q?: LessonQuestion; solid?: boolean; cubes?: number[][] | null; math?: boolean; deadline: number }): Promise<{ script: Script; clean: boolean } | null> {
  const expect = opt.q ? { answer: opt.q.answer, n: opt.q.options.length } : undefined
  let best: { script: Script; math: number; score: number } | null = null, math = opt.math
  let parts: Part[] = [prompt, ...images]
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt > 0 && opt.deadline - Date.now() < 40_000) break
    let text: string
    try {
      text = await ask(parts, opt.deadline, { max: 80_000, think: 3072, temperature: opt.strategy === 'standard' ? 0.4 : 0.7 })
    } catch (e) { if (best) break; throw e }
    const raw = (parse(text) ?? {}) as Record<string, unknown>
    if (opt.cubes !== undefined) fixCubes(raw, opt.cubes)
    math = opt.math ?? raw.subject === '數學'
    const kind = opt.kind ?? (raw.kind === 'concept' ? 'concept' : 'solve')
    const cleaned = cleanScript({ ...raw, kind, ...(opt.q ? { answer: LETTERS[opt.q.answer] } : {}) }, opt.strategy, expect)
    if (!cleaned) { console.error(`[lesson] 腳本格式不對（第 ${attempt + 1} 次，${text.length} 字）：${text.slice(-80).replace(/\s+/g, ' ')}`); continue }
    const script = fillCues(dropDangling(cleaned))
    const review = reviewScript(script, kind)
    const form = [...droppedOps(raw, script), ...(opt.strict ? review.form : [])]
    if (opt.solid && !script.beats.some(b => b.board.some(o => o.op === 'solid'))) form.push('這是立體圖形題，要用 solid 畫出可以轉的立體圖，尺寸照題目')
    const score = review.math.length * 10 + form.length
    if (!best || score < best.score) best = { script, math: review.math.length, score }
    if (!score) break
    parts = [`${prompt}\n\n你剛才寫的腳本：\n${text.slice(0, 14_000)}\n\n檢查後要改的地方：\n${[...review.math, ...form].map(p => `- ${p}`).join('\n')}\n請修正後重新輸出完整的 JSON，其他寫得好的部分保留。`, ...images]
  }
  return best && { script: math ? markSegments(best.script, opt.q?.stem) : best.script, clean: best.math === 0 }
}

/** 小考另外盲解一次（不給答案），答案對不上或沒空驗證的小考拿掉 */
async function verifyQuizzes(script: Script, deadline: number): Promise<Script> {
  const items = script.beats.flatMap((b, i) => (b.quiz ? [{ i, quiz: b.quiz }] : []))
  if (!items.length) return script
  if (deadline - Date.now() < 12_000) return keepQuizzes(script, [])
  const context = script.beats.map(b => b.say.replace(/\[\[@[\w-]+\]\]/g, '')).join('\n').slice(0, 2500)
  try {
    const o = parse(await ask([`國中小考題，請自己獨立解題，不要猜出題者的意思。題目有錯、沒有正確選項或超過一個正確選項，answer 填 "X"。
講解內容（題目可能會用到）：
${context}

${items.map(({ quiz }, k) => `第 ${k + 1} 題：${quiz.q}\n${quiz.options.map((x, j) => `(${LETTERS[j]})${x}`).join(' ')}`).join('\n')}

只輸出 JSON：{"items":[{"no":1,"work":"簡短計算","answer":"A"}]}`], deadline, { max: 25_000, think: 1024, temperature: 0 })) as { items?: { no?: number; answer?: string }[] } | null
    const ok = items.filter((it, k) => String(o?.items?.find(x => Number(x.no) === k + 1)?.answer ?? '').trim().toUpperCase() === LETTERS[it.quiz.answer])
    return keepQuizzes(script, ok.map(x => x.i))
  } catch { return keepQuizzes(script, []) }
}

const solutionText = (s: Solution) => `已驗證的詳解（算式與結論以這份為準，不要改）：
已知：${s.given}
要求：${s.goal}
想法：${s.idea}
${s.steps.map((x, i) => `${i + 1}. ${x.do}（${x.why}）`).join('\n')}
驗算：${s.check}
易錯：${s.trap}`

export type ScriptContext = {
  kind: LessonKind
  subject: string
  skillName: string
  skillDesc?: string
  unitTitle: string
  q: LessonQuestion
  solution?: Solution | null
  guide?: string[]
  confusion?: string
  prereqLabel?: string | null
  previous?: string
}

/** 題庫題的講解；解不出跟題庫一樣的答案就回 null（不講錯的） */
export async function lessonScript(strategy: Strategy, ctx: ScriptContext): Promise<{ script: Script; solution: Solution; clean: boolean } | null> {
  const deadline = Date.now() + BUDGET_MS
  const images = await imageParts(ctx.q)
  const figure = (CUBES as Record<string, { rows: number[][]; where?: string }>)[ctx.q.qid]
  // 題庫答案跟圖形對不上的題目：AI 會為了湊答案講錯，不講
  if (Object.hasOwn(HOLD, ctx.q.qid)) { console.error(`[lesson] 題庫答案待查：${ctx.q.qid}`); return null }
  const cubes = figure ? figure.rows : ctx.q.images?.length && /積木|正方體[^。]*(堆|組成)/.test(ctx.q.stem) ? null : undefined
  const cubeNote = cubes ? `附圖的積木（已核對，照這個算，不要自己重看圖）：每格疊幾個＝${JSON.stringify(cubes)}，由後排到前排、每排由左到右；「前」是圖上箭頭或「前面」那一側。
前視圖每行的高度由左到右是 ${JSON.stringify(cubes[0].map((_, c) => Math.max(...cubes.map(r => r[c]))))}，右視圖由左到右是 ${JSON.stringify([...cubes].reverse().map(r => Math.max(...r)))}，上視圖就是有積木的格子（上方是後排）。${figure?.where ? `\n記號的位置：${figure.where}。` : ''}\n` : ''
  const solution = ctx.solution ?? await solve(ctx.subject, ctx.q, images, deadline, cubeNote)
  if (!solution) { console.error(`[lesson] AI 解題答案跟題庫不同：${ctx.q.qid}`); return null }
  const how: Record<Strategy, string> = {
    standard: '',
    rephrase: '他剛才沒聽懂。換個說法：用更生活化的比喻、更小的步伐重講，不要重複剛才的句子。4–7 段，直接從他不懂的地方開始，part 照用。',
    visual: '他剛才沒聽懂。這次用圖解：一定要畫會動的圖帶著看，邊畫邊講。4–7 段，part 照用。',
    prereq: `他卡住的原因是以前的觀念「${ctx.prereqLabel ?? '前置觀念'}」不穩。先用 2–3 段（part: concept）把那個舊觀念講清楚、舉最簡單的例子，再接回這題。5–8 段。`,
  }
  const prompt = `${PERSONA}

你要在黑板上幫他上國中${ctx.subject}，輸出「講解腳本」：一段一段的旁白（會被唸出來）＋表情＋板書動作。內容要有課本的完整和精確，再加上動畫。
${strategy === 'standard' ? SHAPE[ctx.kind] : how[strategy]}
${ctx.confusion ? `他的問題：「${ctx.confusion.slice(0, 200)}」——第一段就直接回應這個問題。` : ''}
${ctx.previous ? `剛才講過的內容（不要照抄）：${ctx.previous.slice(0, 800)}` : ''}

${RULES(ctx.subject)}

單元：${ctx.unitTitle}｜題型：${ctx.skillName}${ctx.skillDesc ? `（${ctx.skillDesc}）` : ''}
${ctx.kind === 'concept' ? '例題（用在 example）' : '題目'}：${ctx.q.stem.slice(0, 1200)}
選項：${optText(ctx.q)}
${solutionText(solution)}
${cubes ? `${cubeNote}板書用 solid 的 cubes，rows 照上面。\n` : cubes === null ? '附圖的積木不要自己用 solid 的 cubes 畫。\n' : ''}答案是 (${LETTERS[ctx.q.answer]})，解完用 answer 動作寫在黑板上。
${ctx.guide?.length ? `教材上的分段步驟：${ctx.guide.map((g, i) => `${i + 1}.${g}`).join('、')}（解題盡量對齊這些步驟）` : ''}

只輸出 JSON：${JSON_SHAPE}`
  const out = await write(prompt, images, { kind: ctx.kind, strategy, strict: strategy === 'standard', q: ctx.q, cubes, math: ctx.subject === '數學', solid: cubes !== null && ctx.subject === '數學' && SOLID_RE.test(ctx.skillName + ctx.q.stem), deadline })
  return out && { script: await verifyQuizzes(out.script, deadline), solution, clean: out.clean }
}

/** /board-lab：自己輸入的題目或主題（沒有題庫答案可以比，先在 work 欄位算完再寫） */
export async function freeScript(input: { kind?: LessonKind; subject?: string; topic: string; previous?: string; image?: { data: string; mimeType: string } }): Promise<Script | null> {
  const deadline = Date.now() + BUDGET_MS
  const shape = input.previous
    ? '這是追問：直接回應他的問題，接著剛才的內容把不清楚的地方畫清楚，3–6 段，不要從頭照抄。part 照用。kind 填 "solve"。'
    : input.kind ? `${SHAPE[input.kind]}\nkind 填 "${input.kind}"。`
      : `先判斷他給的是「一個主題或觀念」還是「一道題目」：主題 kind 填 "concept"，題目 kind 填 "solve"，照對應的結構寫。\n\n【concept】${SHAPE.concept}\n\n【solve】${SHAPE.solve}`
  const prompt = `${PERSONA}

你要在黑板上教他，輸出「講解腳本」：一段一段的旁白（會被唸出來）＋表情＋板書動作。內容要有課本的完整和精確，再加上動畫。
${shape}

${RULES(input.subject)}

科目：${input.subject ?? '自己判斷（國文／英語／數學／理化／生物／地科／歷史／地理／公民）'}
${input.previous ? `剛才黑板上講的內容：\n${input.previous}\n` : ''}${input.image ? '他附了一張題目圖片（可能是從考卷裁下來的，有題組文章時文章在上、題目在下），先仔細讀出文字、數學式、圖形和選項。\n- 上下緣露出來的半行字是別題的，不要理它\n- 圈選、劃線、手寫的算式和答案是學生寫的，可能是錯的：不要當成題目條件，也不要當成正解\n' : ''}他的問題：${input.topic}

只輸出 JSON，先在 work 把題目完整算過並驗算，再寫腳本：{"work":"…","subject":"數學","kind":"solve","title":"…","beats":${JSON_SHAPE.slice(JSON_SHAPE.indexOf('['))}`
  const out = await write(prompt, input.image ? [{ inlineData: input.image }] : [], { kind: input.kind, strategy: 'standard', strict: !input.previous, cubes: input.image ? null : undefined, math: input.subject ? input.subject === '數學' : undefined, deadline })
  return out && verifyQuizzes(out.script, deadline)
}
