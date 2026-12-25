import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { maxSpeechSeconds } from '@/lib/speech-length'

vi.mock('server-only', () => ({}))
import { synthesize } from '@/lib/tts-server'

const reply = (finishReason: string, data = 'QUJD') => new Response(JSON.stringify({ candidates: [{ finishReason, content: { parts: [{ inlineData: { data, mimeType: 'audio/wav' } }] } }] }))

describe('語音重複唸', () => {
  beforeEach(() => { vi.stubEnv('GEMINI_API_KEY', 'test'); vi.spyOn(console, 'warn').mockImplementation(() => {}) })
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

  it('被長度上限截斷就重產，用正常的那一次', async () => {
    const f = vi.fn().mockResolvedValueOnce(reply('MAX_TOKENS', 'TE9PUA==')).mockResolvedValueOnce(reply('STOP'))
    vi.stubGlobal('fetch', f)
    expect((await synthesize('答案是乙。')).audio).toBe('QUJD')
    expect(f).toHaveBeenCalledTimes(2)
    expect(JSON.parse(f.mock.calls[0][1].body).generationConfig.maxOutputTokens).toBe(Math.ceil(maxSpeechSeconds('答案是乙。') * 25))
  })

  it('三次都重複就報錯，不播出去', async () => {
    const f = vi.fn().mockImplementation(async () => reply('MAX_TOKENS'))
    vi.stubGlobal('fetch', f)
    await expect(synthesize('答案是乙。')).rejects.toThrow('重複唸')
    expect(f).toHaveBeenCalledTimes(3)
  })

  it('上限放得下正常語速，擋得住唸兩遍（實測秒數）', () => {
    const rows: [string, number][] = [
      ["你問得很好！萊布尼茲法則其實就是「乘法微分的高階版本」。你一定記得兩個函數相乘的一階微分是前微後不微加前不微後微。那如果我們再微一次求二階導數呢？你看，整理出來剛好是一項 u''v、兩項 u'v'、一項 uv''！", 25.1],
      ['3.14乘12平方等於452.16', 6.5],
    ]
    for (const [t, sec] of rows) { expect(maxSpeechSeconds(t)).toBeGreaterThan(sec * 1.2); expect(maxSpeechSeconds(t)).toBeLessThan(sec * 2) }
  })
})
