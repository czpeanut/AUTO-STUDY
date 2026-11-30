import 'server-only'

// 沂彥的語音：Gemini TTS（先用這個，之後換雲端 GPT-SoVITS，見 docs/BACKLOG.md B1）。
// 聲線與語氣沿用 suit_dialogue 的預設（Charon、台灣口音、溫和沉穩的年輕男聲）。
export const TTS_MODEL = (process.env.AS_TTS_MODEL ?? '').trim() || 'gemini-3.8-flash-tts'
const VOICE = (process.env.AS_TTS_VOICE ?? '').trim() || 'Charon'
const STYLE = 'Speak in Taiwanese Mandarin with a calm, warm, articulate young male teacher\'s voice, at a clear teaching pace'

export async function synthesize(text: string): Promise<{ audio: string; mime: string; rate: number }> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('GEMINI_API_KEY 未設定')
  const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(TTS_MODEL)}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
    body: JSON.stringify({
      contents: [{ parts: [{ text: `${STYLE}: ${text}` }] }],
      generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICE } } } },
    }),
    cache: 'no-store',
  })
  if (!r.ok) throw new Error(`TTS ${r.status}`)
  const d = await r.json() as { candidates?: { content?: { parts?: { inlineData?: { data: string; mimeType?: string } }[] } }[] }
  const p = d.candidates?.[0]?.content?.parts?.find(x => x.inlineData?.data)
  if (!p?.inlineData) throw new Error('TTS 沒有回傳音訊')
  const m = /rate=(\d+)/.exec(p.inlineData.mimeType ?? '')
  // 有的模型回 audio/L16（裸 PCM，帶 rate），有的回 audio/wav；前端依 mime 解碼
  return { audio: p.inlineData.data, mime: p.inlineData.mimeType ?? 'audio/L16', rate: m ? Number(m[1]) : 24000 }
}
