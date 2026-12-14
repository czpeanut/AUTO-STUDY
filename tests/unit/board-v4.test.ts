import { describe, expect, it } from 'vitest'
import { evalMathExpr, sampleFunctionPath } from '@/lib/board-plot'
import { cleanScript, extractCues, scheduleBeatOps, speakable, stripCues } from '@/lib/board'
import { BOARD_PRESETS } from '@/lib/board-presets'

describe('安全數學表達式求值與曲線取樣 (board-plot)', () => {
  it('支援四則運算、右結合次方、負號優先權與隱式乘法', () => {
    expect(evalMathExpr('x^2 + 2x - 3', 3)).toBe(12)
    expect(evalMathExpr('-x^2 + 4', 2)).toBe(0)
    expect(evalMathExpr('2^-2', 0)).toBeCloseTo(0.25)
    expect(evalMathExpr('3(x-1)', 4)).toBe(9)
    expect(evalMathExpr('(x+1)(x-2)', 5)).toBe(18)
    expect(evalMathExpr('2pi', 0)).toBeCloseTo(Math.PI * 2)
  })

  it('支援內建數學函數並安全處理定義域外與語法錯誤', () => {
    expect(evalMathExpr('sqrt(x)', 9)).toBe(3)
    expect(evalMathExpr('sqrt(x)', -1)).toBeNaN()
    expect(evalMathExpr('1 / x', 0)).toBeNaN()
    expect(evalMathExpr('sin(pi / 2)', 0)).toBeCloseTo(1)
    expect(evalMathExpr('abs(-x)', 5)).toBe(5)
    expect(evalMathExpr('process.exit(1)', 1)).toBeNaN()
  })

  it('sampleFunctionPath 正確轉換座標並於漸近線處自動分段', () => {
    const quad = sampleFunctionPath({
      expr: 'x^2',
      xDomain: [-2, 2],
      yDomain: [0, 4],
      width: 240,
      height: 240,
      pad: 20,
      samples: 40,
    })
    expect(quad.d.startsWith('M')).toBe(true)
    expect(quad.endPoint).not.toBeNull()

    const asym = sampleFunctionPath({
      expr: '1 / x',
      xDomain: [-2, 2],
      yDomain: [-5, 5],
      width: 240,
      height: 240,
      pad: 20,
      samples: 60,
    })
    // 在 x=0 附近有兩個 M 分段，不會橫跨原點連成垂直線
    expect((asym.d.match(/M/g) ?? []).length).toBeGreaterThanOrEqual(2)
  })
})

describe('語音時間錨點 [[@id]] 與排程', () => {
  it('stripCues 與 speakable 正確清除標記', () => {
    const raw = '[[@t1]] 我們先看 [[@f1]] $y = x^2$，接著看 [[@f2]] 直線。'
    expect(stripCues(raw)).toBe('我們先看 $y = x^2$，接著看 直線。')
    expect(speakable(raw)).toBe('我們先看 y 等於 x平方，接著看 直線。')
  })

  it('extractCues 依語音長度與標點停頓算比例，並排程至對應動作', () => {
    const say = '[[@a]] 第一句比較長，而且有標點停頓；[[@b]] 結尾。'
    const res = extractCues(say)
    expect(res.cues).toHaveLength(2)
    expect(res.cues[0].id).toBe('a')
    expect(res.cues[0].ratio).toBe(0)
    expect(res.cues[1].id).toBe('b')
    expect(res.cues[1].ratio).toBeGreaterThan(0.6)

    const scheduled = scheduleBeatOps({
      say,
      emo: 'explain',
      board: [
        { op: 'line', id: 'a', text: 'A', color: 'white' },
        { op: 'line', id: 'b', text: 'B', color: 'yellow' },
        { op: 'mark', target: 'b', style: 'circle', color: 'red' },
      ],
    }, 4000)

    expect(scheduled[0].atMs).toBe(0)
    expect(scheduled[1].atMs).toBeGreaterThan(2400)
    expect(scheduled[2].atMs).toBeGreaterThan(scheduled[1].atMs)
  })
})

describe('v4 板書指令驗證與預設腳本', () => {
  it('支援 mark / point / clear / plot / vector 並以 clear 釋放板書行數', () => {
    const s = cleanScript({
      title: '多幕測試',
      beats: [
        {
          say: '第一幕畫圖與十行算式',
          board: [
            { op: 'title', id: 't1', text: '標題' },
            { op: 'plot', id: 'p1', zone: 'left', xDomain: [-2, 2], yDomain: [-1, 4], funcs: [{ id: 'f1', expr: 'x^2', color: 'sky' }], marks: [{ id: 'm1', x: 1, y: 1, projectAxes: true }] },
            { op: 'vector', id: 'v1', zone: 'left', groundY: 85, bodies: [{ id: 'b1', x: 50, y: 40, shape: 'ball' }], arrows: [{ id: 'g1', body: 'b1', dx: 0, dy: 25, color: 'sky' }] },
            { op: 'line', id: 'l1', text: '式子一', color: 'white' },
            { op: 'mark', target: 'g1', style: 'cross-out', color: 'red' },
            { op: 'point', target: 'm1' },
          ],
        },
        {
          say: '第二幕清場留標題再寫三條算式',
          board: [
            { op: 'clear', keep: ['t1'] },
            { op: 'line', text: '新的一幕 A' },
            { op: 'line', text: '新的一幕 B' },
            { op: 'answer', text: '完成' },
          ],
        },
      ],
    }, 'standard')

    expect(s).not.toBeNull()
    expect(s!.beats[0].board.some(o => o.op === 'plot')).toBe(true)
    expect(s!.beats[0].board.some(o => o.op === 'vector')).toBe(true)
    expect(s!.beats[0].board.some(o => o.op === 'mark' && o.style === 'cross-out')).toBe(true)
    expect(s!.beats[1].board.some(o => o.op === 'clear')).toBe(true)
    expect(s!.beats[1].board.some(o => o.op === 'answer')).toBe(true)
  })

  it('4 套 /board-lab 預設腳本皆能通過 cleanScript 嚴格驗證', () => {
    for (const p of BOARD_PRESETS) {
      const s = cleanScript(p.raw, 'standard')
      expect(s, `預設腳本 ${p.id} 驗證失敗`).not.toBeNull()
      expect(s!.beats.length).toBeGreaterThanOrEqual(3)
    }
  })
})
