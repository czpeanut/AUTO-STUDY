import 'server-only'
import { maxSpeechSeconds } from '@/lib/speech-length'

// 沂彥的語音：Gemini TTS（先用這個，之後換雲端 GPT-SoVITS，見 docs/BACKLOG.md B1）。
// 聲線沿用 suit_dialogue 的預設（Charon、台灣口音、溫和沉穩的年輕男聲）；語氣是一對一家教，不是對全班上課。
export const TTS_MODEL = (process.env.AS_TTS_MODEL ?? '').trim() || 'gemini-3.8-flash-tts'
const VOICE = (process.env.AS_TTS_VOICE ?? '').trim() || 'Charon'
const STYLE = 'Speak in Taiwanese Mandarin as a calm, warm young male private tutor sitting right next to one student, talking to him personally in a relaxed, conversational one-on-one tone (not lecturing to a classroom), at a clear, unhurried pace'

const TOKENS_PER_SECOND = 25   // Gemini TTS 每秒語音的 token 數
type Speech = { audio: string; mime: string; rate: number }

/** 唸一段。模型偶爾會把同一段反覆唸好幾遍：超過合理長度就丟掉重產，最後還是不行就報錯（前端改成無聲照常上課） */
export async function synthesize(text: string): Promise<Speech> {
  const t0 = Date.now()
  for (let i = 1; ; i++) {
    const r = await once(text)
    if (r) return r
    console.warn(`tts 重複唸，第 ${i} 次丟棄（${text.length} 字）`)
    if (i >= 3 || Date.now() - t0 > 30_000) throw new Error('TTS 一直重複唸')
  }
}

/** 產生一次；被長度上限截斷（＝在重複唸）回 null */
async function once(text: string): Promise<Speech | null> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('GEMINI_API_KEY 未設定')
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(TTS_MODEL)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${STYLE}: ${text}` }] }],
      generationConfig: { responseModalities: ['AUDIO'], maxOutputTokens: Math.ceil(maxSpeechSeconds(text) * TOKENS_PER_SECOND), speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } },
    }),
    cache: 'no-store',
  })
  if (!r.ok) throw new Error(`TTS ${r.status}`)
  const d = await r.json() as { candidates?: { finishReason?: string; content?: { parts?: { inlineData?: { data: string; mimeType?: string } }[] } }[] }
  if (d.candidates?.[0]?.finishReason === 'MAX_TOKENS') return null
  const p = d.candidates?.[0]?.content?.parts?.find(x => x.inlineData?.data)
  if (!p?.inlineData) throw new Error('TTS 沒有回傳音訊')
  const m = /rate=(\d+)/.exec(p.inlineData.mimeType ?? '')
  // 有的模型回 audio/L16（裸 PCM，帶 rate），有的回 audio/wav；前端依 mime 解碼
  return { audio: p.inlineData.data, mime: p.inlineData.mimeType ?? 'audio/L16', rate: m ? Number(m[1]) : 24000 }
}
