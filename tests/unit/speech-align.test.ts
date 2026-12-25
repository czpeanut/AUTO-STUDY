import { describe, expect, it } from 'vitest'
import { latexToSpeech, scheduleBeatOps, type Beat } from '@/lib/board'
import { answerAt, clauseOf, normalize, zhNumber } from '@/lib/cue-match'
import { alignSpeech, charWeights, findPauses, squeeze, timeAt } from '@/lib/speech-align'

const RATE = 8000
/** 假語音：[句子, 每字毫秒, 句後停頓]；回傳波形與每句真正的開始時間 */
function fake(parts: [string, number, number][]) {
  const seg: number[] = [], starts: number[] = []
  const push = (ms: number, loud: boolean) => { for (let i = 0; i < (ms * RATE) / 1000; i++) seg.push(loud ? Math.sin(i * 0.7) * 0.5 : Math.sin(i) * 0.001) }
  push(300, false)
  for (const [t, ms, gap] of parts) { starts.push((seg.length / RATE) * 1000); push(charWeights(t).reduce((a, b) => a + b, 0) * ms, true); push(gap, false) }
  return { pcm: Float32Array.from(seg), starts, text: parts.map(p => p[0]).join('') }
}

describe('板書對齊語音', () => {
  const v = fake([['好，', 260, 500], ['先算底面正三角形的高。', 170, 900], ['接著用畢氏定理，', 280, 300], ['斜邊的平方減掉底邊的平方，', 200, 350], ['開根號就是答案。', 230, 400]])

  it('找出停頓，去掉頭尾空白', () => {
    const p = findPauses(v.pcm, RATE)
    expect(p.from).toBeGreaterThanOrEqual(290); expect(p.from).toBeLessThanOrEqual(310)
    expect(p.pauses).toHaveLength(4)
  })

  it('語速忽快忽慢也對得到每句開頭（誤差 80 毫秒內），照字數估會差很多', () => {
    const an = alignSpeech(v.text, v.pcm, RATE), parts = ['好，', '先算底面正三角形的高。', '接著用畢氏定理，', '斜邊的平方減掉底邊的平方，', '開根號就是答案。']
    let pos = 0
    parts.forEach((t, i) => { expect(Math.abs(timeAt(v.text, an, pos) - v.starts[i]), t).toBeLessThan(80); pos += Array.from(squeeze(t)).length })
  })

  it('錨點用真正唸到的時間；推導的每一步等旁白唸到才寫，而且在語音結束前開始', () => {
    const say = '好，先算底面正三角形的高。[[@d1]]接著用畢氏定理，斜邊的平方減掉底邊的平方，開根號就是答案。'
    const beat = { say, emo: 'explain', board: [{ op: 'derive', id: 'd1', steps: [{ tex: 'c^2=a^2+b^2', why: '畢氏定理' }, { tex: 'a^2', why: '斜邊的平方減掉底邊的平方' }, { tex: 'a', why: '開根號' }] }] } as unknown as Beat
    const an = alignSpeech(v.text, v.pcm, RATE), dur = (v.pcm.length / RATE) * 1000
    const [item] = scheduleBeatOps(beat, dur, an)
    expect(Math.abs(item.atMs - v.starts[2])).toBeLessThan(80)
    const at = (item.op as { stepAt: number[] }).stepAt.map(x => x + item.atMs)
    expect(Math.abs(at[1] - v.starts[3])).toBeLessThan(80)
    expect(Math.abs(at[2] - v.starts[4])).toBeLessThan(80)
  })

  it('沒有波形時照舊估；圖不會畫到語音結束之後太久', () => {
    const beat = { say: '前面先講一大段觀念，講完以後才來看[[@p1]]圖。', emo: 'explain', board: [{ op: 'plot', id: 'p1' }] } as unknown as Beat
    const [item] = scheduleBeatOps(beat, 8000)
    expect(item.atMs).toBeGreaterThan(5000)
    expect(item.atMs + item.drawMs).toBeLessThan(8000 + 1801)
  })

  it('幾乎沒聲音或文字太短也不會壞', () => {
    expect(alignSpeech('好', new Float32Array(100), RATE)).toHaveLength(2)
    expect(Number.isFinite(timeAt('好的沒問題', alignSpeech('好的沒問題', new Float32Array(16000), RATE), 3))).toBe(true)
  })
})

describe('沒標時間點的板書', () => {
  it('數字唸法', () => {
    expect(['12.5', '144', '10', '105', '2022', '0', '120'].map(zhNumber)).toEqual(['十二點五', '一百四十四', '十', '一百零五', '二千零二十二', '零', '一百二十'])
  })

  it('找旁白講到它的那一句', () => {
    const say = '胰臟是分泌胰液的消化腺，食物不進去；大腸主要吸收水分。真正吸收養分的只有小腸，所以答案選D。', n = normalize(say)
    const at = (p: number | null) => (p == null ? null : say.slice(p, p + 4))
    expect(at(clauseOf(n, '(C) 大腸：吸收水分', 0))).toBe('大腸主要')
    expect(at(clauseOf(n, '(D) 小腸：吸收養分', 0))).toMatch(/吸收養分|小腸/)
    expect(clauseOf(n, '三角形全等', 0)).toBeNull()
    expect(at(answerAt(n))).toBe('選D。')
  })

  it('依內容排時間，不再平均分配', () => {
    const say = '我們先看題目給的條件，這裡要想很久很久很久很久很久很久很久很久很久。大腸主要吸收水分。只有小腸吸收養分，答案選D。'
    const beat = { say, emo: 'explain', board: [{ op: 'title', text: '選項比較' }, { op: 'line', id: 'a', text: '大腸：吸收水分' }, { op: 'answer', id: 'b', text: '(D)' }] } as unknown as Beat
    const [t, a, b] = scheduleBeatOps(beat, 10000)
    expect(t.atMs).toBe(0)
    expect(a.atMs).toBeGreaterThan(5000)
    expect(b.atMs).toBeGreaterThan(a.atMs + 1500)
  })

  it('箭頭不會唸成 arrow', () => {
    expect(latexToSpeech('A \\rightarrow B')).not.toMatch(/arrow/)
    expect(latexToSpeech('A \\Rightarrow B')).not.toMatch(/arrow/)
  })
})
