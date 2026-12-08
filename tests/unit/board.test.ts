import { describe, expect, it } from 'vitest'
import { cleanScript, latexToSpeech, speakable } from '@/lib/board'

describe('板書腳本', () => {
  const raw = {
    title: '平方根', answer: 'D',
    beats: [
      { say: '我們先看 $\\sqrt{(-7)^2}$', emo: 'explain', board: [{ op: 'title', text: '平方根' }, { op: 'line', text: '$\\sqrt{(-7)^2}=7$', color: 'yellow' }] },
      { say: '所以答案是 D', emo: 'happy', board: [{ op: 'answer', text: '(D)' }, { op: 'bogus' }] },
      { say: '', emo: 'x', board: [] },
    ],
  }
  it('答案要對得上題庫，壞掉的動作丟掉', () => {
    const s = cleanScript(raw, 'standard', { answer: 3, n: 4 })!
    expect(s.beats).toHaveLength(2)
    expect(s.beats[1].board).toEqual([{ op: 'answer', text: '(D)' }])
    expect(cleanScript(raw, 'standard', { answer: 1, n: 4 })).toBeNull()
  })
  it('表情不合法用 explain；不給答案時不檢查', () => {
    const s = cleanScript({ beats: [{ say: 'a', emo: 'angry' }, { say: 'b' }] }, 'rephrase')!
    expect(s.beats.map(b => b.emo)).toEqual(['explain', 'explain'])
  })
  it('黑板行數有上限', () => {
    const beats = Array.from({ length: 8 }, () => ({ say: 'x', board: Array.from({ length: 4 }, () => ({ op: 'line', text: 'a' })) }))
    const s = cleanScript({ beats }, 'standard')!
    expect(s.beats.reduce((n, b) => n + b.board.length, 0)).toBe(14)
  })
})

describe('旁白唸法', () => {
  it('LaTeX 轉成唸得出來的中文', () => {
    expect(latexToSpeech('\\frac{1}{2}+x^2=3')).toBe('2分之1加x平方等於3')
    expect(speakable('答案是 $\\sqrt{9}=3$ **對**')).toBe('答案是 根號9等於3 對')
  })
})

describe('一對一口吻', () => {
  it('團班用語改成對單一學生說話', async () => {
    const { oneOnOne } = await import('@/lib/board')
    expect(oneOnOne('同學們，大家看這一步')).toBe('你，你看這一步')
    expect(oneOnOne('各位同學要注意，你們常常算錯')).toBe('你要注意，你常常算錯')
    expect(oneOnOne('你看這裡')).toBe('你看這裡')
  })
})
