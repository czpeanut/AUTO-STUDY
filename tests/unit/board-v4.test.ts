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

  it('支援 eq 移項動畫操作（自動補齊變號 flippedTex 與分色、排程時間 >= 2600ms）', () => {
    const s = cleanScript({
      title: '移項測試',
      beats: [
        {
          say: '[[@eq1]] 把右邊各項移到左邊並變號',
          board: [
            {
              op: 'eq',
              id: 'eq1',
              lhs: [{ tex: '2x^2' }, { tex: '+3x' }],
              rhs: [
                { tex: 'x^2', color: 'sky', moveTo: 'left' },
                { tex: '-4x', color: 'yellow', moveTo: 'left' },
                { tex: '+1', color: 'red', moveTo: 'left', flippedTex: '-1' },
              ],
              note: '移項變號',
            },
          ],
        },
        {
          say: '整理完成',
          board: [{ op: 'answer', text: 'x^2 + 7x - 1 = 0' }],
        },
      ],
    }, 'standard')

    expect(s).not.toBeNull()
    const eqOp = s!.beats[0].board[0]
    expect(eqOp.op).toBe('eq')
    if (eqOp.op === 'eq') {
      expect(eqOp.rhs[0].flippedTex).toBe('-x^2')
      expect(eqOp.rhs[1].flippedTex).toBe('+4x')
      expect(eqOp.rhs[2].flippedTex).toBe('-1')
      expect(eqOp.rhs.map(t => t.color)).toEqual(['sky', 'yellow', 'red'])
    }

    const scheduled = scheduleBeatOps(s!.beats[0], 4500)
    expect(scheduled[0].drawMs).toBeGreaterThanOrEqual(2600)
  })

  it('支援 vector wall 器壁形狀與分子飛行碰撞反彈 (toX / toY / bounce)', () => {
    const s = cleanScript({
      title: '氣體壓力',
      beats: [
        {
          say: '氣體分子撞擊器壁反彈',
          board: [
            {
              op: 'vector',
              id: 'v1',
              bodies: [
                { id: 'mol', x: 20, y: 50, shape: 'ball', toX: 70, toY: 50, bounce: true, color: 'sky' },
                { id: 'wall', x: 78, y: 50, shape: 'wall', label: '器壁', color: 'white' },
              ],
            },
          ],
        },
        {
          say: '產生壓力',
          board: [{ op: 'answer', text: 'P = F / A' }],
        },
      ],
    }, 'standard')

    expect(s).not.toBeNull()
    const vOp = s!.beats[0].board[0]
    expect(vOp.op).toBe('vector')
    if (vOp.op === 'vector') {
      expect(vOp.bodies[0].toX).toBe(70)
      expect(vOp.bodies[0].toY).toBe(50)
      expect(vOp.bodies[0].bounce).toBe(true)
      expect(vOp.bodies[1].shape).toBe('wall')
    }
  })

  it('支援 vector zoomOut 拉遠與 swarm 多粒子撞擊彙整大箭頭', () => {
    const s = cleanScript({
      title: '巨觀壓力',
      beats: [
        {
          say: '微觀撞擊',
          board: [{ op: 'line', text: '單一分子', color: 'sky' }],
        },
        {
          say: '拉遠看巨觀',
          board: [
            {
              op: 'vector',
              zoomOut: true,
              bodies: [{ id: 'w', x: 52, y: 50, shape: 'wall' }],
              swarm: { count: 12, fromX: 12, toX: 48, yRange: [20, 80], sumLabel: '總推力 ΣF' },
            },
          ],
        },
      ],
    }, 'standard')

    expect(s).not.toBeNull()
    const vOp = s!.beats[1].board[0]
    expect(vOp.op).toBe('vector')
    if (vOp.op === 'vector') {
      expect(vOp.zoomOut).toBe(true)
      expect(vOp.swarm?.count).toBe(12)
      expect(vOp.swarm?.sumLabel).toBe('總推力 ΣF')
    }
  })

  it('scheduleBeatOps 嚴格維持 board[] 順序，即使時間錨點缺漏或倒序也不會讓 3. 跑到 1. 前面', () => {
    const s = cleanScript({
      title: '條列順序測試',
      beats: [
        {
          say: '先講 [[@l3]] 第三點，再回頭講 [[@l1]] 第一點',
          board: [
            { op: 'line', id: 'l1', text: '1. 心跳加快', color: 'white' },
            { op: 'line', id: 'l2', text: '2. 血壓上升', color: 'sky' },
            { op: 'line', id: 'l3', text: '3. 血液集中至骨骼肌', color: 'emerald' },
          ],
        },
        {
          say: '總結',
          board: [{ op: 'answer', text: '完成' }],
        },
      ],
    }, 'standard')

    expect(s).not.toBeNull()
    const scheduled = scheduleBeatOps(s!.beats[0], 5000)
    const ids = scheduled.map(x => ('id' in x.op ? x.op.id : undefined))
    expect(ids).toEqual(['l1', 'l2', 'l3'])
    expect(scheduled[0].atMs).toBeLessThanOrEqual(scheduled[1].atMs)
    expect(scheduled[1].atMs).toBeLessThanOrEqual(scheduled[2].atMs)
  })

  it('支援 flow / wave / circuit / reaction 四種泛用動畫模組', () => {
    const s = cleanScript({
      title: '多模組測試',
      beats: [
        {
          say: '因果流程與波動',
          board: [
            {
              op: 'flow',
              layout: 'vertical',
              nodes: [{ label: '刺激', color: 'yellow' }, { label: '反應', color: 'sky' }],
              effects: [{ label: '心跳↑', color: 'red' }],
            },
            { op: 'wave', mode: 'transverse', wavelength: 'λ', amplitude: 'A' },
          ],
        },
        {
          say: '電路與粒子反應',
          board: [
            { op: 'clear' },
            { op: 'circuit', kind: 'parallel', voltage: '6V', parts: [{ label: 'R1', value: '3Ω' }] },
            {
              op: 'reaction',
              mode: 'recombine',
              left: [{ label: 'H₂', count: 2, color: 'sky' }],
              right: [{ label: 'H₂O', count: 2, color: 'emerald' }],
            },
          ],
        },
      ],
    }, 'standard')

    expect(s).not.toBeNull()
    expect(s!.beats[0].board.map(o => o.op)).toEqual(['flow', 'wave'])
    expect(s!.beats[1].board.map(o => o.op)).toEqual(['clear', 'circuit', 'reaction'])
  })

  it('支援 optics / balance / energy / thermo 四種延伸動畫模組', () => {
    const s = cleanScript({
      title: '延伸模組測試',
      beats: [
        {
          say: '光學成像與天平平衡',
          board: [
            { op: 'optics', kind: 'convex', objDist: 90, focal: 45, objLabel: '物體', imgLabel: '實像' },
            { op: 'balance', leftLabel: '2x + 3', rightLabel: '11', tilt: 'level' },
          ],
        },
        {
          say: '能量轉換與相變加熱曲線',
          board: [
            { op: 'clear' },
            { op: 'energy', items: [{ label: '位能 U', from: 80, to: 20, color: 'sky' }], totalLabel: '總能守恆' },
            { op: 'thermo', substance: '水', meltLabel: '0°C', boilLabel: '100°C' },
          ],
        },
      ],
    }, 'standard')

    expect(s).not.toBeNull()
    expect(s!.beats[0].board.map(o => o.op)).toEqual(['optics', 'balance'])
    expect(s!.beats[1].board.map(o => o.op)).toEqual(['clear', 'energy', 'thermo'])
  })

  it('支援 grammar / timeline / compare 三種國文英文動畫模組', () => {
    const s = cleanScript({
      title: '國英模組測試',
      beats: [
        {
          say: '語法移位與時間軸',
          board: [
            {
              op: 'grammar',
              tokens: [{ text: '何陋', role: '賓語', moveTo: 2 }, { text: '之' }, { text: '有' }],
              result: '有何陋？',
            },
            {
              op: 'timeline',
              nowPos: 70,
              span: { from: 25, to: 70, label: 'have + p.p.' },
              events: [{ label: 'Past', pos: 25 }],
            },
          ],
        },
        {
          say: '古今對照',
          board: [
            { op: 'clear' },
            { op: 'compare', leftTitle: '古義', rightTitle: '今義', pairs: [{ left: '走', right: '步行' }] },
          ],
        },
      ],
    }, 'standard')

    expect(s).not.toBeNull()
    expect(s!.beats[0].board.map(o => o.op)).toEqual(['grammar', 'timeline'])
    expect(s!.beats[1].board.map(o => o.op)).toEqual(['clear', 'compare'])
  })

  it('24 套 data/board-pool 預產腳本皆通過 cleanScript 嚴格驗證', async () => {
    const { getPoolScripts } = await import('@/lib/board-presets')
    const pool = getPoolScripts()
    expect(pool.length).toBe(24)
    for (const p of pool) {
      expect(p.script, `預產腳本 ${p.id} 驗證失敗`).toBeTruthy()
      expect(p.script.beats.length).toBeGreaterThanOrEqual(3)
    }
  })
})
