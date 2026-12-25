import 'server-only'
import { SchemaType, type ResponseSchema } from '@google/generative-ai'
import { generateWithRetry } from '@/lib/gemini'
import { safeJsonParse } from '@/lib/json'
import { cleanSplit, type PhotoSplit } from '@/lib/photo-split'
import { PlacementError } from '@/lib/placement-server'
import { AI_MODEL } from '@/lib/workbook-server'

const PROMPT = `這是台灣國中生拍的考卷、講義或課本。找出照片裡的每一道題目，只標位置，不要解題。

- 依閱讀順序列出：先左欄由上到下，再右欄
- box_2d 是 [ymin, xmin, ymax, xmax]，0～1000。要包住整題：題號、題幹、全部選項、這題自己的附圖；不要包到上下題
- 一個題號就是一題。同一題的小題（(1)(2)…）算同一題，不要拆開；選項不是題目
- no 填印在卷上的題號（只要數字），沒有印就填 ""
- 題組（幾題共用一篇文章或一張圖表）：共用的部分放在 shared，每一題用 shared 的索引（從 0 開始）指過去；題目的框不要包共用的部分
- state：整題都看得到填 "ok"；有字被照片邊緣切掉填 "cut"；糊到讀不出來填 "blurry"
- brief 填題目開頭 12 個字
- 大題標題、姓名欄、分數、頁碼、學生手寫的字都不是題目；一題都沒有就給空陣列

只輸出 JSON：{"shared":[{"box_2d":[0,0,0,0]}],"questions":[{"no":"1","box_2d":[0,0,0,0],"shared":[],"state":"ok","brief":""}]}`

const BOX = { type: SchemaType.ARRAY, items: { type: SchemaType.INTEGER } }
const STR = { type: SchemaType.STRING }
const SCHEMA = {
  type: SchemaType.OBJECT, required: ['shared', 'questions'],
  properties: {
    shared: { type: SchemaType.ARRAY, items: { type: SchemaType.OBJECT, required: ['box_2d'], properties: { box_2d: BOX } } },
    questions: {
      type: SchemaType.ARRAY,
      items: {
        type: SchemaType.OBJECT, required: ['no', 'box_2d', 'shared', 'state', 'brief'],
        properties: { no: STR, box_2d: BOX, shared: { type: SchemaType.ARRAY, items: { type: SchemaType.INTEGER } }, state: STR, brief: STR },
      },
    },
  },
} as ResponseSchema

/** 找出照片裡有哪些題目（只框位置） */
export async function splitPhoto(image: { data: string; mimeType: string }): Promise<PhotoSplit> {
  if (!process.env.GEMINI_API_KEY) throw new PlacementError('AI 尚未設定', 503)
  // AI 偶爾會在 JSON 中間多吐幾個字，整份解析不了：用固定格式約束，還是壞掉就自己重試，不叫學生重拍
  const end = Date.now() + 55_000
  let parsed: unknown = null
  for (let i = 0; i < 2 && !parsed && end - Date.now() > 12_000; i++) {
    const left = end - Date.now()
    const raw = await generateWithRetry([PROMPT, { inlineData: image }], {
      model: AI_MODEL, timeoutMs: Math.min(50_000, left), totalBudgetMs: left, thinkingBudget: 0,
      generationConfig: { responseMimeType: 'application/json', responseSchema: SCHEMA, temperature: i ? 0.3 : 0 },
    })
    parsed = safeJsonParse(raw)
  }
  if (!parsed) throw new PlacementError('系統忙碌，請再試一次', 502)
  return cleanSplit(parsed)
}
