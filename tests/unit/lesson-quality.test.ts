import { firstJson } from '@/lib/mathify'
import { describe, expect, it } from 'vitest'
import { boardSpecFor, cleanScript, stripCues, SAY_MAX, type BoardOp, type Script } from '@/lib/board'
import { dropDangling, droppedOps, keepQuizzes, reviewScript, texToExpr, wrongEquality } from '@/lib/board-check'
import { bindParam, evalMathExpr, motionAt } from '@/lib/board-plot'
import { getAllLabScripts } from '@/lib/board-presets'
import { texToPlain } from '@/lib/mathify'
import { timeStretch } from '@/lib/time-stretch'

const script = (board: unknown[], extra: object = {}): Script =>
  cleanScript({ beats: [{ say: '先看這裡', board, ...extra }, { say: '再看這裡', board: [] }] }, 'standard')!

describe('數學檢查', () => {
  it('純數字等式算錯會抓到，未知數、約等於、文字不判斷', () => {
    expect(wrongEquality('3^2+4^2=25')).toBe(false)
    expect(wrongEquality('3^2+4^2=24')).toBe(true)
    expect(wrongEquality('\\frac{6}{4}=\\frac{3}{2}=1.5')).toBe(false)
    expect(wrongEquality('\\sqrt{50}=5\\sqrt{2}')).toBe(false)
    expect(wrongEquality('-3^2=9')).toBe(true)
    expect(wrongEquality('x^2=4')).toBe(false)
    expect(wrongEquality('\\sqrt{2}\\approx 1.41')).toBe(false)
    expect(wrongEquality('60\\text{gw}=60')).toBe(false)
    expect(texToExpr('\\triangle ABC')).toBeNull()
  })
  it('移項變號、圖上的點', () => {
    const eq = (flippedTex: string) => reviewScript(script([{ op: 'eq', lhs: [{ tex: '2x' }, { tex: '+3', moveTo: 'right', flippedTex }], rhs: [{ tex: '7' }] }]), 'solve').math
    expect(eq('-3')).toEqual([])
    expect(eq('+3')).toHaveLength(1)
    const plot = (y: number) => reviewScript(script([{ op: 'plot', xDomain: [-4, 4], yDomain: [-2, 10], funcs: [{ expr: 'x^2' }], marks: [{ x: 2, y }] }]), 'solve').math
    expect(plot(4)).toEqual([])
    expect(plot(5)).toHaveLength(1)
  })
  it('常見錯誤那段故意寫錯的算式不算', () => {
    expect(reviewScript(script([{ op: 'line', text: '$-3^2=9$' }], { part: 'mistake' }), 'solve').math).toEqual([])
    expect(reviewScript(script([{ op: 'line', text: '$-3^2=9$' }], { part: 'solve' }), 'solve').math).toHaveLength(1)
  })
  it('題庫腳本沒有算錯的式子', () => {
    expect(getAllLabScripts().flatMap(p => reviewScript(p.script, 'solve').math.map(m => `${p.id} ${m}`))).toEqual([])
  })
})

describe('腳本整理', () => {
  it('對不到的錨點、標註拿掉；沒畫出來的圖會回報', () => {
    const s = dropDangling(cleanScript({ beats: [{ say: '[[@a]] 甲 [[@zz]] 乙', board: [{ op: 'line', id: 'a', text: '甲' }, { op: 'mark', target: 'zz' }] }, { say: '丙' }] }, 'standard')!)
    expect(s.beats[0].say).not.toContain('zz')
    expect(s.beats[0].say).toContain('[[@a]]')
    expect(s.beats[0].board).toHaveLength(1)
    const raw = { beats: [{ say: '甲', board: [{ op: 'motion', v0: 0, a: 0, duration: 3 }] }, { say: '乙' }] }
    expect(droppedOps(raw, cleanScript(raw, 'standard')!)).toHaveLength(1)
  })
  it('隨堂小考：答案不合法就丟；沒通過盲解的拿掉', () => {
    const q = { q: '$2+3$ 是多少？', options: ['4', '5'], answer: 'B', why: '加起來是 5' }
    const s = script([], { quiz: q })
    expect(s.beats[0].quiz?.answer).toBe(1)
    expect(script([], { quiz: { ...q, answer: 'D' } }).beats[0].quiz).toBeUndefined()
    expect(keepQuizzes(s, []).beats[0].quiz).toBeUndefined()
    expect(keepQuizzes(s, [0]).beats[0].quiz).toBeDefined()
  })
  it('旁白太長停在句號', () => {
    const say = script([], { say: '這是一句話，講得很清楚。'.repeat(20) }).beats[0].say
    expect(Array.from(stripCues(say)).length).toBeLessThanOrEqual(SAY_MAX)
    expect(say.endsWith('。')).toBe(true)
  })
  it('黑板滿了答案還是要寫', () => {
    const beats = [...Array.from({ length: 5 }, () => ({ say: 'x', board: Array.from({ length: 4 }, () => ({ op: 'line', text: 'a' })) })), { say: 'y', board: [{ op: 'answer', text: '(B)' }] }]
    expect(cleanScript({ beats }, 'standard')!.beats.at(-1)!.board).toHaveLength(1)
  })
  it('各科只給用得到的模組', () => {
    expect(boardSpecFor('數學')).toContain('"op":"derive"')
    expect(boardSpecFor('數學')).not.toContain('"op":"circuit"')
    expect(boardSpecFor('英語')).toContain('"op":"grammar"')
    expect(boardSpecFor('英語')).not.toContain('"op":"plot"')
  })
})

describe('會動的圖', () => {
  it('參數代入不動到函數名', () => {
    expect(evalMathExpr(bindParam('a*x^2+k', 'a', -2), 3)).toBeNaN()
    expect(evalMathExpr(bindParam('ax^2', 'a', -2), 3)).toBe(-18)
    expect(evalMathExpr(bindParam('abs(x)+a', 'a', 1), -3)).toBe(4)
  })
  it('plot 的參數要用在式子裡才留', () => {
    const op = (expr: string) => script([{ op: 'plot', xDomain: [-4, 4], yDomain: [-8, 8], funcs: [{ expr }], param: { name: 'a', from: 1, to: -2 } }]).beats[0].board[0] as Extract<BoardOp, { op: 'plot' }>
    expect(op('a*x^2').param?.to).toBe(-2)
    expect(op('x^2').param).toBeUndefined()
  })
  it('等加速度運動', () => {
    expect(motionAt(2, 3, 4)).toEqual({ v: 14, x: 32 })
  })
  it('SVG 文字不留 LaTeX', () => {
    expect(texToPlain('$60\\text{gw}$')).toBe('60gw')
    expect(texToPlain('H_2O \\rightarrow x^2')).toBe('H₂O →x²')
  })
})

describe('語音變速', () => {
  it('長度依倍率縮短、音高不變、音量不爆', () => {
    const sr = 24000, hz = 200
    const tone = Float32Array.from({ length: sr * 2 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / sr))
    const fast = timeStretch(tone, sr, 1.5)
    expect(fast.length / tone.length).toBeCloseTo(1 / 1.5, 2)
    let cross = 0, peak = 0
    for (let i = 1; i < fast.length; i++) { if (fast[i - 1] < 0 && fast[i] >= 0) cross++; peak = Math.max(peak, Math.abs(fast[i])) }
    expect(Math.abs(cross / (fast.length / sr) - hz)).toBeLessThan(6)
    expect(peak).toBeLessThan(0.6)
    expect(timeStretch(tone, sr, 1)).toBe(tone)
  })
})

describe('AI 回傳的 JSON', () => {
  it('結尾多一個括號、外面有說明文字都讀得到；字串裡的括號不算', () => {
    const ok = '{"a":"x]}\\"","b":[1]}'
    for (const t of [ok + ']', ok + '}', ok + ']}', '```json\n' + ok + '\n```', ok]) expect(JSON.parse(firstJson(t))).toEqual({ a: 'x]}"', b: [1] })
    expect(JSON.parse(firstJson('{"b":[{"q":{"x":1}]}'))).toEqual({ b: [{ q: { x: 1 } }] })
    expect(JSON.parse(firstJson('{"b":[{"q":1}},{"q":2}]}'))).toEqual({ b: [{ q: 1 }, { q: 2 }] })
    expect(firstJson('{"a":"沒寫完')).toBe('{"a":"沒寫完')
  })
})
