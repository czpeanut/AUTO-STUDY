import { describe, expect, it } from 'vitest'
import { latexToSpeech } from '@/lib/board'
import { markSegments, segmentTex, segmentText } from '@/lib/segments'

describe('線段記號', () => {
  it.each([
    ['AB = AC = AD = 6', '\\overline{AB} = \\overline{AC} = \\overline{AD} = 6'],
    ['HB=HC=HD=\\sqrt{6^2-AH^2}', '\\overline{HB}=\\overline{HC}=\\overline{HD}=\\sqrt{6^2-\\overline{AH}^2}'],
    ['\\frac{AB}{DE}=\\frac12 BC', '\\frac{\\overline{AB}}{\\overline{DE}}=\\frac12 \\overline{BC}'],
    ["2A'B'+GG'", "2\\overline{A'B'}+\\overline{GG'}"],
    ['AB\\perp CD', '\\overline{AB}\\perp \\overline{CD}'],
    ['\\overline AB', '\\overline{AB}'],
  ])('%s', (a, b) => { expect(segmentTex(a)).toBe(b); expect(segmentTex(b)).toBe(b) })

  it.each(['\\triangle ABC', '\\angle AB', 'ABCD', '\\overleftrightarrow{AB}', '\\overparen{BC}', '\\overgroup{AB}', '\\stackrel{\\frown}{AB}', '\\triangle A_{1}A_{2}A_{3}', '\\overline{P_{1}Q}',  'S_{AB}', 'AA', 'ab+xy', '\\text{HL 全等}', 'a^{AB}', '5\\text{ cm}'])('%s 不動', s => {
    expect(segmentTex(s)).toBe(s)
  })

  it('一般文字：直線、弧不動，線段要補；[[@id]] 不動', () => {
    expect(segmentText('[[@AB]]稜長 AB=6，$AC$ 也是')).toBe('[[@AB]]稜長 AB=6，$\\overline{AC}$ 也是'.replace('AB=6', '$\\overline{AB}$=6'))
    for (const s of ['直線 $AB$、$AC$ 相交', '弧 $BC$ 的長', '射線 AB', 'AA 相似', 'HL 全等', '矩形 ABCD', "四邊形 GG'CE", '6:00AM']) expect(segmentText(s)).toBe(s)
    expect(segmentText('直線 $AB$ 上，$CD=3$')).toBe('直線 $AB$ 上，$\\overline{CD}=3$')
  })

  it('整份講解：幾何才補，圖的標籤和 id 不動，重跑不變', () => {
    const s = { title: '正四面體', beats: [{ say: '稜長 $AB$', board: [{ op: 'derive', id: 'AB', steps: [{ tex: 'AB=6' }] }, { op: 'solid', segs: [{ from: 'A', to: 'B', id: 'AH' }] }, { figure: { segLabels: [{ text: 'AB' }] } }] }] }
    const out = markSegments(s)
    expect(out.beats[0].say).toBe('稜長 $\\overline{AB}$')
    expect(out.beats[0].board[0]).toEqual({ op: 'derive', id: 'AB', steps: [{ tex: '\\overline{AB}=6' }] })
    expect(out.beats[0].board.slice(1)).toEqual(s.beats[0].board.slice(1))
    expect(markSegments(out)).toEqual(out)
    expect(markSegments({ say: '$AB=0$ 則 $A=0$ 或 $B=0$' })).toEqual({ say: '$AB=0$ 則 $A=0$ 或 $B=0$' })
  })

  it('朗讀不唸橫線，分數和根號照常', () => {
    expect(latexToSpeech('\\frac{\\overline{AB}}{\\overline{DE}}')).toBe('DE分之AB')
    expect(latexToSpeech('\\sqrt{6^2-\\overline{AH}^2}')).toBe('根號6平方減AH平方')
  })
})
